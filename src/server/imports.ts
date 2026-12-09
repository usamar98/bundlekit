import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import ipaddr from "ipaddr.js";
import { fromBuffer } from "yauzl";
import { extractRawText } from "mammoth";
import { UserError } from "./db";
import type { Source } from "@/lib/schemas";

const maxUpload = 2 * 1024 * 1024;
const maxResponse = 1_500_000;
const skipped = new Set(["script", "style", "noscript", "nav", "footer", "header", "template", "form", "svg", "iframe"]);
const breaks = new Set(["h1", "h2", "h3", "h4", "p", "li", "br", "section", "article", "blockquote", "tr"]);

export function cleanText(raw: string) {
  return raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 40_000);
}

export function findArticle(html: string) {
  const parsed = parse(html);
  const nodes = (node: DefaultTreeAdapterMap["node"]): DefaultTreeAdapterMap["node"][] => "childNodes" in node ? node.childNodes : [];
  const pick = (root: DefaultTreeAdapterMap["node"], tags: string[]): DefaultTreeAdapterMap["node"] | undefined => {
    const walk = [root];
    while (walk.length) {
      const node = walk.pop()!;
      if ("tagName" in node && tags.includes(node.tagName)) return node;
      for (const child of nodes(node).toReversed()) walk.push(child);
    }
  };
  const start = pick(parsed, ["main", "article"]) ?? pick(parsed, ["body"]) ?? parsed;
  const queue: (DefaultTreeAdapterMap["node"] | string)[] = [start];
  const text: string[] = [];
  let length = 0;
  while (queue.length && length < 60_000) {
    const node = queue.pop()!;
    if (typeof node === "string" || "value" in node) {
      const content = typeof node === "string" ? node : node.value;
      text.push(content);
      length += content.length;
      continue;
    }
    const tag = "tagName" in node ? node.tagName : "";
    if (skipped.has(tag)) continue;
    if (breaks.has(tag)) queue.push("\n");
    for (const child of nodes(node).toReversed()) queue.push(child);
    if (breaks.has(tag)) text.push("\n");
  }
  return cleanText(text.join(""));
}

export function isPublicAddress(value: string) {
  if (!isIP(value) || value.includes("%")) return false;
  const parsed = ipaddr.process(value);
  return parsed.range() === "unicast" && (parsed.kind() === "ipv4" || /^[23]/.test(parsed.toString()));
}

export function websiteTarget(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new UserError("Enter a complete public website URL."); }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!["https:", "http:"].includes(url.protocol) || url.port || url.username || url.password || raw.length > 1300 ||
    (isIP(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(localhost|local|internal|lan|home)$/i.test(host))) {
    throw new UserError("Use a public HTTP or HTTPS website.");
  }
  url.hash = "";
  return { url, host };
}

async function fetchPublic(raw: string, signal: AbortSignal) {
  let nextUrl = raw;
  for (let hop = 0; hop < 4; hop++) {
    const { url, host } = websiteTarget(nextUrl);
    const addresses = isIP(host) ? [{ address: host }] : await Promise.race([
      lookup(host, { all: true }),
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
    ]);
    signal.throwIfAborted();
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) throw new UserError("That website resolves to a restricted destination.");
    const response = await new Promise<{ redirect?: string; text?: string }>((resolve, reject) => {
      const secure = url.protocol === "https:";
      const req = (secure ? httpsRequest : httpRequest)({
        hostname: addresses[0].address, port: secure ? 443 : 80, path: url.pathname + url.search,
        servername: isIP(host) ? undefined : host,
        checkServerIdentity: (_hostname, certificate) => checkServerIdentity(host, certificate),
        headers: { Host: url.host, "User-Agent": "BundleKit-Content-Import/1.0", Accept: "text/html, text/plain", "Accept-Encoding": "identity" },
        agent: false, signal, maxHeaderSize: 16_384,
      }, (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          req.destroy();
          try { resolve({ redirect: new URL(res.headers.location, url).toString() }); }
          catch { reject(new UserError("The website returned an invalid redirect.")); }
          return;
        }
        const type = res.headers["content-type"] ?? "";
        if (status !== 200 || !/^text\/(html|plain)(?:;|$)/i.test(type) || Number(res.headers["content-length"]) > maxResponse ||
          (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity")) {
          req.destroy();
          reject(new UserError("The website did not return readable text. Paste the content to continue."));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > maxResponse) req.destroy(new UserError("That page is too large. Paste the relevant text instead."));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          resolve({ text: /html/i.test(type) ? findArticle(body) : cleanText(body) });
        });
      });
      req.on("error", reject);
      req.end();
    });
    if (!response.redirect) {
      if (!response.text || response.text.length < 35) throw new UserError("Too little readable text was found. Paste the content to continue.");
      return { kind: "website", label: url.hostname + url.pathname.slice(0, 180), text: response.text } satisfies Source;
    }
    nextUrl = response.redirect;
  }
  throw new UserError("The website redirected too many times. Paste the content to continue.");
}

export async function importWebsite(url: string) {
  try { return await fetchPublic(url, AbortSignal.timeout(8500)); }
  catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError("The website could not be reached. Paste the content to continue.");
  }
}

function validateDocx(buffer: Buffer) {
  return new Promise<void>((resolve, reject) => {
    fromBuffer(buffer, { lazyEntries: true, strictFileNames: true }, (error, zip) => {
      if (error || !zip) { reject(error ?? new Error("Invalid archive")); return; }
      let volume = 0;
      let actualBytes = 0;
      let hasDocument = false;
      zip.on("error", reject);
      zip.on("entry", (entry) => {
        volume += entry.uncompressedSize;
        if (zip.entryCount > 250 || volume > 16 * 1024 * 1024 || /vbaProject|embeddings\//i.test(entry.fileName)) {
          zip.close();
          reject(new Error("Unsafe or oversized DOCX archive"));
          return;
        }
        if (entry.fileName === "word/document.xml") hasDocument = true;
        // Verify actual decompressed sizes before passing the archive to the document parser.
        if (entry.fileName.endsWith("/")) { zip.readEntry(); return; }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) { zip.close(); reject(streamError ?? new Error("Invalid DOCX entry")); return; }
          stream.on("data", (chunk: Buffer) => {
            actualBytes += chunk.length;
            if (actualBytes > 16 * 1024 * 1024) stream.destroy(new Error("Oversized DOCX archive"));
          });
          stream.once("error", (failure) => { zip.close(); reject(failure); });
          stream.once("end", () => zip.readEntry());
        });
      });
      zip.on("end", () => hasDocument ? resolve() : reject(new Error("Missing Word document")));
      zip.readEntry();
    });
  });
}

export async function importDocument(file: File): Promise<Source> {
  if (!/\.(pdf|docx)$/i.test(file.name) || file.size === 0 || file.size > maxUpload) {
    throw new UserError("Upload a PDF or DOCX up to 2 MB.");
  }
  const data = Buffer.from(await file.arrayBuffer());
  const kind = file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "docx";
  let text: string;
  try {
    if (kind === "docx" && data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
      await validateDocx(data);
      text = (await extractRawText({ buffer: data })).value;
    } else if (kind === "pdf" && data.subarray(0, 5).toString("ascii") === "%PDF-") {
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const task = getDocument({ data: new Uint8Array(data), stopAtErrors: true, useSystemFonts: false, disableFontFace: true, maxImageSize: 2_000_000, isOffscreenCanvasSupported: false });
      const timer = setTimeout(() => void task.destroy().catch(() => {}), 8500);
      try {
        const doc = await task.promise;
        if (doc.numPages > 60) throw new UserError("Upload a PDF with at most 60 pages or paste a shorter excerpt.");
        const sections: string[] = [];
        let length = 0;
        for (let index = 1; index <= doc.numPages && length < 42_000; index++) {
          const page = await doc.getPage(index);
          const pageText = (await page.getTextContent()).items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
          sections.push(pageText);
          length += pageText.length;
          page.cleanup();
        }
        text = sections.join("\n\n");
      } finally {
        clearTimeout(timer);
        await task.destroy();
      }
    } else throw new Error("Incorrect file signature");
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError("This file could not be read. Use an unlocked, text-based PDF or DOCX, or paste the text.");
  }
  const normalized = cleanText(text);
  if (normalized.length < 20) throw new UserError("No selectable text was found. Paste the text from the document to continue.");
  return { kind, label: file.name.replace(/[\\/\x00-\x1F]/g, "").slice(0, 180), text: normalized };
}
