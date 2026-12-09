import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { exampleContent, examples } from "../src/lib/example-campaigns";
import { closeBrowser, renderPdf } from "../src/server/render";

async function main() {
  const target = join("public", "examples");
  await mkdir(target, { recursive: true });
  try {
    for (const example of examples) {
      const pdf = await renderPdf({ kind: "guide", content: exampleContent(example) }, {
        paper: "a4", theme: example.theme, brand: null, business: example.business, whiteLabel: false,
      }, { sample: true });
      await writeFile(join(target, example.id + ".pdf"), pdf);
      console.info(`Wrote ${example.id}.pdf`);
    }
  } finally { await closeBrowser(); }
}

main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
