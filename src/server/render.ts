import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageBreak, PageNumber, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, type FileChild } from "docx";
import { zipSync } from "fflate";
import { chromium, type Browser, type Page } from "playwright";
import sharp from "sharp";
import { assets, availableFormats, type Plan } from "@/lib/catalog";
import { escapeHtml, renderDocumentHtml, renderLandingHtml, styleColors, type DocumentOptions, type DocumentStyle } from "@/lib/document";
import type { AssetContent, ContentBlock, ExportRequest } from "@/lib/schemas";

import type { RenderAsset, RenderContext } from "./export-cache";
export type Rendered = { filename: string; mime: string; bytes: Buffer };

const mime = {
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain", html: "text/html", png: "image/png", jpg: "image/jpeg", zip: "application/zip",
} as const;

export function slug(value: string) {
  return value.normalize("NFKD").replace(/[^\x00-\x7F]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "bundlekit-asset";
}

let browser: Promise<Browser> | undefined;
let embeddedFonts: Promise<string> | undefined;

async function launchBrowser() {
  const configuredPath = process.env.CHROMIUM_EXECUTABLE_PATH || undefined;
  if (process.env.VERCEL === "1" && !configuredPath) {
    const { default: serverlessChromium } = await import("@sparticuz/chromium");
    return chromium.launch({ executablePath: await serverlessChromium.executablePath(), args: serverlessChromium.args });
  }
  return chromium.launch({
    executablePath: configuredPath,
    chromiumSandbox: process.env.CHROMIUM_SANDBOX === "true",
  });
}

async function withPage<T>(work: (page: Page) => Promise<T>, viewport?: { width: number; height: number }) {
  browser ??= launchBrowser().catch((error) => { browser = undefined; throw error; });
  const instance = await browser;
  if (!instance.isConnected()) { browser = undefined; throw new Error("Chromium disconnected."); }
  const ctx = await instance.newContext({ javaScriptEnabled: false, offline: true, viewport });
  try {
    await ctx.route("**/*", (route) => route.abort());
    const page = await ctx.newPage();
    page.setDefaultTimeout(22_000);
    return await work(page);
  } finally { await ctx.close(); }
}

async function fonts() {
  embeddedFonts ??= (async () => {
    const sources = [
      ["Bundle Sans", "@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2", 400],
      ["Bundle Sans", "@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2", 700],
      ["Bundle Serif", "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2", 400],
    ] as const;
    const faces = await Promise.all(sources.map(async ([name, path, weight]) => {
      const data = await readFile(join(process.cwd(), "node_modules", path));
      return `@font-face{font-family:"${name}";font-weight:${weight};src:url(data:font/woff2;base64,${data.toString("base64")}) format("woff2")}`;
    }));
    return faces.join("");
  })();
  return embeddedFonts;
}

export async function closeBrowser() {
  const current = browser;
  browser = undefined;
  if (current) await (await current).close();
}

export async function renderPdf(asset: RenderAsset, style: DocumentStyle, options: DocumentOptions = {}) {
  const html = renderDocumentHtml(asset.content, style, asset.kind, { ...options, fontCss: await fonts() });
  const footer = escapeHtml(style.brand?.name || style.business);
  return withPage(async (page) => {
    await page.setContent(html, { waitUntil: "load" });
    return page.pdf({
      preferCSSPageSize: true, printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>",
      footerTemplate: `<div style="color:#595468;font-family:Arial;font-size:8px;width:100%;padding:0 58px;display:flex;justify-content:space-between"><span>${footer}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    });
  });
}

function paragraphs(value: string, color?: string) {
  return value.split(/\n+/).filter(Boolean).map((line) => new Paragraph({
    children: [new TextRun({ text: line, color })],
    spacing: { after: 125 }, widowControl: true,
  }));
}

function docxBlock(block: ContentBlock, accent: string): FileChild[] {
  const result: FileChild[] = paragraphs(block.text, block.kind === "callout" ? accent : undefined);
  if (block.kind === "table" && block.rows.length) {
    result.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: block.rows.map((row, index) => new TableRow({
      cantSplit: true, tableHeader: index === 0, children: row.map((cell) => new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text: cell, bold: index === 0 })] })],
      })),
    })) }));
  } else {
    for (const item of block.items) {
      if (block.kind === "list") result.push(new Paragraph({ text: item, bullet: { level: 0 } }));
      else if (block.kind === "checklist") result.push(new Paragraph({ text: "☐  " + item, spacing: { after: 110 } }));
      else if (block.kind === "exercise") result.push(...paragraphs(item), new Paragraph("_______________________________________________"));
    }
  }
  return result;
}

export async function renderDocx(asset: RenderAsset, style: DocumentStyle, sources: string[] = []) {
  const [, , accent] = styleColors(style);
  const font = style.brand?.font === "serif" || (style.brand?.font !== "sans" && ["editorial", "luxury"].includes(style.theme)) ? "Georgia" : "Aptos";
  const color = accent.slice(1);
  const headerParts: (ImageRun | TextRun)[] = [];
  if (style.brand?.logo) {
    const png = Buffer.from(style.brand.logo.split(",")[1], "base64");
    const logo = await sharp(png).resize(34, 34, { fit: "contain", background: "#00000000" }).png().toBuffer();
    headerParts.push(new ImageRun({ type: "png", data: logo, transformation: { width: 34, height: 34 } }));
  }
  headerParts.push(new TextRun({ text: (headerParts.length ? "  " : "") + (style.brand?.name || style.business), bold: true, color }));
  const page = style.paper === "letter" ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 };
  const body: FileChild[] = [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: asset.content.title, color, bold: true, font })] }), ...paragraphs(asset.content.subtitle)];
  if (assets[asset.kind].document) {
    body.push(new Paragraph({ children: [new PageBreak()] }));
    if (asset.kind === "guide") {
      body.push(new Paragraph({ text: "Contents", heading: HeadingLevel.HEADING_1 }));
      body.push(...asset.content.sections.map((section) => new Paragraph({ text: section.heading, bullet: { level: 0 } })));
      body.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }
  for (const [index, section] of asset.content.sections.entries()) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true,
      pageBreakBefore: index > 0 && assets[asset.kind].document && asset.kind !== "checklist",
      children: [new TextRun({ text: section.heading, color, font })] }));
    if (section.kicker) body.push(...paragraphs(section.kicker));
    for (const block of section.blocks) body.push(...docxBlock(block, color));
  }
  if (asset.kind === "guide" && sources.length) {
    body.push(new Paragraph({ text: "Source material", heading: HeadingLevel.HEADING_2 }), ...sources.flatMap((source) => paragraphs(source)));
  }
  const document = new Document({
    title: asset.content.title, creator: style.brand?.name || style.business, description: asset.content.subtitle,
    styles: { default: { document: { run: { font: "Aptos", size: 22, color: "221E2D" } } } },
    sections: [{
      properties: { page: { size: page, margin: { top: 1000, right: 1080, bottom: 1000, left: 1080 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: headerParts })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ children: [style.whiteLabel ? "Page " : "BundleKit AI  ·  ", PageNumber.CURRENT] })] })] }) },
      children: body,
    }],
  });
  return Packer.toBuffer(document);
}

export function renderText(content: AssetContent) {
  return [content.title, content.subtitle, ...content.sections.flatMap((section) => [
    "", section.heading, section.kicker, ...section.blocks.flatMap((block) => [
      block.text, ...block.items.map((item) => (block.kind === "checklist" ? "[ ] " : "• ") + item), ...block.rows.map((row) => row.join(" | ")),
    ]),
  ])].filter((line) => line !== undefined).join("\n").trim() + "\n";
}

const dimensions = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] } as const;

function lines(text: string, limit: number, count: number) {
  const result: string[] = [];
  for (const chunk of text.replace(/\s+/g, " ").trim().split(" ")) {
    const word = chunk.slice(0, limit + 1);
    const previous = result.at(-1);
    if (previous && previous.length + word.length < limit) result[result.length - 1] = previous + " " + word;
    else if (result.length < count) result.push(word);
    else { result[result.length - 1] = result.at(-1)!.slice(0, limit - 2) + "…"; break; }
  }
  return result;
}

export function makeRenderer(context: RenderContext) {
  const { style } = context;
  let cover: Promise<Buffer> | undefined;

  async function visual(request: ExportRequest, copy: AssetContent) {
    const guide = context.assets.find((entry) => entry.kind === "guide");
    if (!guide) throw new Error("The mockup needs a generated guide cover.");
    cover ??= withPage(async (page) => {
      await page.setContent(renderDocumentHtml(guide.content, style, "guide", { coverOnly: true, fontCss: await fonts() }), { waitUntil: "load" });
      return page.screenshot({ type: "png", animations: "disabled" });
    }, { width: 540, height: 720 });
    const [width, height] = dimensions[request.ratio];
    const [primary, secondary, accent] = styleColors(style);
    const variant = request.image;
    const light = variant === 2 || variant === 3;
    const background = light ? secondary : primary;
    const titleInk = (light ? secondary : primary).match(/[a-f0-9]{2}/gi)!.map((value) => Number.parseInt(value, 16))
      .reduce((sum, color, i) => sum + color * [.299, .587, .114][i], 0) > 142 ? "#20162d" : "#ffffff";
    const promote = variant > 2;
    const size = promote ? 320 : variant === 1 ? 590 : 500;
    const document = await sharp(await cover).resize({ width: size }).extend({
      top: 5, bottom: 5, left: 5, right: 5, background: "#ffffff",
    }).rotate(variant === 1 || variant === 4 ? -10 : 9, { background: "#00000000" }).png().toBuffer({ resolveWithObject: true });
    const left = promote ? width - document.info.width - 57 : Math.round((width - document.info.width) / 2);
    const top = promote ? Math.round(height * .40) : Math.round((height - document.info.height) / 2);
    const headline = promote ? copy.title : "";
    const elements = lines(headline, 20, 4).map((line, index) => `<tspan x="74" dy="${index ? 78 : 0}">${escapeHtml(line)}</tspan>`).join("");
    const company = escapeHtml((style.brand?.name || style.business).slice(0, 55));
    const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <rect width="100%" height="100%" fill="${background}"/>
      <circle cx="880" cy="${Math.round(height * .69)}" r="630" fill="${accent}" opacity=".20"/>
      <circle cx="920" cy="${Math.round(height * .71)}" r="514" fill="none" stroke="${titleInk}" opacity=".21"/>
      <circle cx="920" cy="${Math.round(height * .71)}" r="555" fill="none" stroke="${titleInk}" opacity=".17"/>
      <ellipse cx="${left + document.info.width / 2}" cy="${Math.min(height - 55, top + document.info.height - 17)}" rx="${size * .51}" ry="36" fill="#140d26" opacity=".2"/>
      <text x="74" y="104" fill="${titleInk}" font-family="Arial,sans-serif" font-size="27" font-weight="700">${company}</text>
      ${headline ? `<text x="74" y="${Math.round(height * .26)}" fill="${titleInk}" font-family="Arial,sans-serif" font-size="72" font-weight="700">${elements}</text>` : ""}
      <text x="74" y="${height - 74}" fill="${titleInk}" font-family="Arial,sans-serif" font-size="24">${promote ? "CAMPAIGN RESOURCE" : "DIGITAL GUIDE"}</text></svg>`);
    const image = sharp(bg).composite([{ input: document.data, left, top }]);
    return request.format === "jpg" ? image.jpeg({ quality: 90 }).toBuffer() : image.png().toBuffer();
  }

  async function one(request: ExportRequest): Promise<Rendered> {
    const asset = context.assets.find((entry) => entry.kind === request.asset);
    if (!asset) throw new Error("The requested asset is unavailable.");
    const { format } = request;
    const file = format === "pdf" ? await renderPdf(asset, style, { sources: context.sources })
      : format === "docx" ? await renderDocx(asset, style, context.sources)
      : format === "txt" ? Buffer.from(renderText(asset.content), "utf8")
      : format === "html" ? Buffer.from(renderLandingHtml(asset.content, style), "utf8")
      : await visual(request, asset.content);
    const filename = asset.kind === "visual" ? `${request.image < 3 ? "mockup" : "promotional-graphic"}-${request.image < 3 ? request.image : request.image - 2}-${request.ratio}.${format}` : `${slug(asset.content.title)}.${format}`;
    return { filename, mime: mime[format], bytes: file };
  }

  return {
    async render(request: ExportRequest, plan: Plan): Promise<Rendered> {
      if (request.asset === "all") {
        if (plan === "starter" || request.format !== "zip") throw new Error("This package does not include complete ZIP downloads.");
        const parts: Record<string, Uint8Array> = {};
        let bytes = 0;
        for (const asset of context.assets) {
          if (asset.kind === "promotion") {
            const groups = ["social-media-posts", "advertising-copy", "video-scripts", "headlines", "cta-variations"];
            for (const [index, section] of asset.content.sections.entries()) {
              const name = groups[index] ?? `marketing-copy-${index + 1}`;
              const content = { ...asset.content, title: section.heading, sections: [section] };
              parts[`${assets.promotion.directory}/${name}.docx`] = await renderDocx({ ...asset, content }, style);
              parts[`${assets.promotion.directory}/${name}.txt`] = Buffer.from(renderText(content));
            }
            continue;
          }
          for (const format of availableFormats(asset.kind, plan)) {
            for (let image = 1; image <= (asset.kind === "visual" ? 4 : 1); image++) {
              const file = await one({ asset: asset.kind, format, ratio: request.ratio, image });
              bytes += file.bytes.byteLength;
              if (bytes > 46_000_000) throw new Error("This export is too large. Download individual assets instead.");
              parts[`${assets[asset.kind].directory}/${file.filename}`] = file.bytes;
            }
          }
        }
        if (!Object.keys(parts).length) throw new Error("There are no assets to package.");
        return { filename: `${slug(style.business)}-campaign.zip`, mime: mime.zip, bytes: Buffer.from(zipSync(parts, { level: 3 })) };
      }
      if (!(availableFormats(request.asset, plan) as readonly string[]).includes(request.format)) throw new Error("This format is unavailable for the selected package.");
      return one(request);
    },
  };
}
