import assert from "node:assert/strict";
import { after, test } from "node:test";
import { unzipSync, strFromU8 } from "fflate";
import sharp from "sharp";
import { importDocument } from "../src/server/imports";
import { examples, exampleContent } from "../src/lib/example-campaigns";
import { closeBrowser, makeRenderer, renderPdf } from "../src/server/render";
import type { RenderContext } from "../src/server/export-cache";

after(closeBrowser);

const sample = exampleContent(examples[0]);
const guide = { kind: "guide" as const, content: { ...sample, sections: Array.from({ length: 8 }, (_, i) => ({ ...sample.sections[i % 2], heading: "Step " + (i + 1) + ": " + sample.sections[i % 2].heading })) } };
const ctx: RenderContext = {
  style: { theme: "editorial", paper: "a4", whiteLabel: false, brand: null, business: "Fieldwork Studio" },
  assets: [guide, { kind: "visual", content: { ...sample, title: "Make client handoffs easier" } }], sources: ["Fictional onboarding notes"],
};

test("renders readable PDF and editable DOCX and re-imports both", { timeout: 120_000 }, async () => {
  const renderer = makeRenderer(ctx);
  const pdf = await renderer.render({ asset: "guide", format: "pdf", ratio: "square", image: 1 }, "professional");
  assert.equal(pdf.bytes.subarray(0, 5).toString(), "%PDF-");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdfTask = getDocument({ data: new Uint8Array(pdf.bytes), useSystemFonts: false, disableFontFace: true });
  const parsed = await pdfTask.promise;
  assert.equal(parsed.numPages, 10);
  await pdfTask.destroy();
  const extracted = await importDocument(new File([new Uint8Array(pdf.bytes)], "guide.pdf"));
  assert.match(extracted.text, /Client Onboarding Playbook|Client Onboarding\s+Playbook/);
  assert.match(extracted.text, /Fictional onboarding notes/);

  const docx = await renderer.render({ asset: "guide", format: "docx", ratio: "square", image: 1 }, "professional");
  const parts = unzipSync(docx.bytes);
  assert.match(strFromU8(parts["word/document.xml"]), /Contents|Client Onboarding Playbook/);
  const doc = await importDocument(new File([new Uint8Array(docx.bytes)], "guide.docx"));
  assert.match(doc.text, /Make your plan actionable/);
  await assert.rejects(() => importDocument(new File(["not a PDF"], "damaged.pdf")), /could not be read/);
  await assert.rejects(() => renderer.render({ asset: "guide", format: "docx", ratio: "square", image: 1 }, "starter"), /unavailable/);

  const letter = await renderPdf(guide, { ...ctx.style, paper: "letter", theme: "executive" });
  const letterTask = getDocument({ data: new Uint8Array(letter) });
  const letterInfo = await letterTask.promise;
  const page = await letterInfo.getPage(1);
  assert.deepEqual(page.view, [0, 0, 612, 792]);
  await letterTask.destroy();
});

test("renders four visual slots, alternative sizes, and a valid campaign ZIP", { timeout: 120_000 }, async () => {
  const renderer = makeRenderer(ctx);
  const mock = await renderer.render({ asset: "visual", format: "png", ratio: "portrait", image: 1 }, "professional");
  const png = await sharp(mock.bytes).metadata();
  assert.equal(png.width, 1080);
  assert.equal(png.height, 1350);
  const promo = await renderer.render({ asset: "visual", format: "jpg", ratio: "story", image: 4 }, "agency");
  assert.equal((await sharp(promo.bytes).metadata()).height, 1920);
  const zip = await renderer.render({ asset: "all", format: "zip", ratio: "square", image: 1 }, "professional");
  const inner = unzipSync(zip.bytes);
  assert.ok(Object.keys(inner).some((name) => name.startsWith("01-Lead-Magnet/") && name.endsWith(".docx")));
  assert.equal(Object.keys(inner).filter((name) => name.startsWith("07-Visual-Assets/")).length, 4);
});
