import { assets, themes, type AssetKind, type Theme } from "./catalog";
import type { AssetContent, Brand, ContentBlock } from "./schemas";

export type DocumentStyle = { theme: Theme; paper: "a4" | "letter"; brand: Brand | null; business: string; whiteLabel: boolean };
export type DocumentOptions = { sample?: boolean; coverOnly?: boolean; sources?: string[]; fontCss?: string };

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

export function styleColors(style: DocumentStyle) {
  const { brand, theme } = style;
  const defaults = themes[theme];
  return brand ? [brand.primary, brand.secondary, brand.accent] as const : defaults.colors;
}

function ink(hex: string) {
  const [red, green, blue] = (hex.match(/[a-f0-9]{2}/gi) ?? []).map((part) => parseInt(part, 16) / 255)
    .map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * red + .7152 * green + .0722 * blue > .178 ? "#161421" : "#ffffff";
}

export function blockHtml(block: ContentBlock) {
  const text = escapeHtml(block.text);
  const items = block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
  switch (block.kind) {
    case "paragraph": return `<p>${text}</p>`;
    case "list": return `<div>${text ? `<p>${text}</p>` : ""}<ul>${items}</ul></div>`;
    case "callout": return `<aside class="callout">${text}</aside>`;
    case "checklist": return `<div>${text ? `<p>${text}</p>` : ""}<ul class="checklist">${items}</ul></div>`;
    case "exercise": return `<div class="exercise"><p>${text}</p>${block.items.map((item) => `<div>${escapeHtml(item)}<span></span></div>`).join("")}</div>`;
    case "table": return `<div>${text ? `<p>${text}</p>` : ""}<table>${block.rows.map((row, index) => `<tr>${row.map((cell) => index === 0 ? `<th>${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</table></div>`;
  }
}

function coverHtml(content: AssetContent, style: DocumentStyle, kind: AssetKind, sample: boolean) {
  const company = style.brand?.name || style.business;
  const logo = style.brand?.logo ? `<img src="${escapeHtml(style.brand.logo)}" alt="" class="logo">` : "";
  return `<div class="cover"><div class="cover-art" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="cover-top">${logo}<span>${escapeHtml(company)}</span></div>
    <div class="cover-text"><div class="overline">${escapeHtml(assets[kind].name)}</div>
    <h1>${escapeHtml(content.title)}</h1><p>${escapeHtml(content.subtitle)}</p></div>
    <div class="cover-foot"><span>${sample ? "SAMPLE PREVIEW" : style.whiteLabel ? "" : "Made with BundleKit AI"}</span><span>${style.paper === "letter" ? "US Letter" : "A4"}</span></div>
  </div>`;
}

export function renderDocumentHtml(content: AssetContent, style: DocumentStyle, kind: AssetKind, options: DocumentOptions = {}) {
  const [primary, secondary, accent] = styleColors(style);
  const serif = style.brand?.font && style.brand.font !== "theme" ? style.brand.font === "serif" : themes[style.theme].font === "serif";
  const page = style.paper === "a4" ? { width: "210mm", size: "A4" } : { width: "8.5in", size: "Letter" };
  const isGuide = kind === "guide" && !options.sample;
  const toc = isGuide ? `<section class="chapter paged"><div class="overline">In this guide</div><h2>Contents</h2>
    <ol class="toc">${content.sections.map((section) => `<li>${escapeHtml(section.heading)}</li>`).join("")}</ol></section>` : "";
  const sections = content.sections.map((section, index) => `<section class="chapter ${kind === "checklist" ? "" : "paged"}">
    ${options.sample ? '<span class="watermark">SAMPLE PREVIEW</span>' : ""}
    <div class="overline">${escapeHtml(section.kicker || `Section ${index + 1}`)}</div>
    <h2>${escapeHtml(section.heading)}</h2>${section.blocks.map(blockHtml).join("")}</section>`).join("");
  const sources = options.sources?.length && isGuide ? `<aside class="sources"><h3>Source material</h3><ul>${options.sources.map((source) => `<li>${escapeHtml(source)}</li>`).join("")}</ul></aside>` : "";
  const coverHeight = style.paper === "letter" ? "calc(11in - 30mm)" : "267mm";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">
  <title>${escapeHtml(content.title)}</title><style>
    ${options.fontCss ?? ""}
    @page { size: ${page.size}; margin: 13mm 15mm 15mm; }
    *{box-sizing:border-box} html{background:#efedf5;color:#211e2b} body{margin:0;font:11pt/1.55 "Bundle Sans",Arial,sans-serif;--p:${primary};--s:${secondary};--a:${accent};--on:${ink(primary)};--tint-ink:${ink(secondary)};--heading:${serif ? '"Bundle Serif",Georgia,serif' : '"Bundle Sans",Arial,sans-serif'}}
    main{max-width:${page.width};margin:18px auto;background:white;padding:24px}
    h1,h2,h3,p,li,td,th,aside{overflow-wrap:anywhere} p{white-space:pre-line;margin:0 0 .9em} h1,h2,h3{font-family:var(--heading);font-weight:700;line-height:1.06;margin:0 0 .6em}
    .cover{min-height:${coverHeight};display:flex; flex-direction:column;justify-content:space-between;position:relative;isolation:isolate;overflow:hidden;background:var(--p);color:var(--on);padding:10% 9% 7%;break-after:page}
    .cover-top,.cover-foot,.cover-text{z-index:1}.cover-top,.cover-foot{display:flex;align-items:center;gap:12px}.cover-top{font-weight:700;letter-spacing:.06em}.cover-foot{justify-content:space-between;font-size:.72em}
    .logo{width:42px;height:42px;object-fit:contain;padding:3px;background:#ffffff;border-radius:7px}.overline{text-transform:uppercase;font-size:.74em;font-weight:700;letter-spacing:.15em}
    .cover .overline{margin-bottom:18px}.cover h1{font-size:clamp(35px,8.5vw,72px);letter-spacing:-.037em;max-width:95%;margin-bottom:.28em}.cover p{font-size:1.17em;max-width:84%;opacity:.93}
    .cover-art{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0}.cover-art i{display:block;position:absolute;width:110%;height:68%;border:1px solid currentColor;right:-50%;bottom:-9%;border-radius:50%;opacity:.32;transform:rotate(-31deg)}
    .cover-art i:nth-child(2){right:-44%;bottom:-14%}.cover-art i:nth-child(3){right:-38%;bottom:-19%}.cover-art i:nth-child(4){right:-32%;bottom:-24%}.cover-art i:nth-child(5){right:-26%;bottom:-29%}.cover-art i:nth-child(6){right:-20%;bottom:-34%}
    .minimal .cover{border-top:13px solid var(--a)}.minimal .cover-art i{border-radius:2px;transform:rotate(-35deg)}
    .executive .cover{border-left:26px solid var(--a)}.executive .cover-art i{border-radius:15%;transform:rotate(-20deg)}
    .luxury .cover:after{content:"";position:absolute;inset:5%;border:1px solid currentColor;opacity:.45;pointer-events:none}.luxury .cover-art i{opacity:.18}
    .creative .cover-art i{background:var(--a);width:90%;height:58%;border-radius:46%;opacity:.4;mix-blend-mode:screen}.creative .cover h1{text-transform:uppercase}
    .chapter{position:relative;padding:13mm 3mm 8mm;border-top:3px solid var(--a)}.chapter.paged{break-before:page}.cover + .chapter{break-before:auto}
    .chapter .overline{color:#4b465b;margin-bottom:9px}.chapter h2{font-size:30pt;letter-spacing:-.035em}
    .toc{padding-left:1.5em}.toc li{padding:.6em 0;border-bottom:1px solid #ddd9e9} ul li{padding:.15em 0}
    .callout,.exercise{margin:.8em 0;background:var(--s);color:var(--tint-ink);border-left:3px solid var(--a);padding:.75em 1em;white-space:pre-line;break-inside:avoid}
    .exercise span{display:block;border-bottom:1px solid currentColor;opacity:.4;margin:1.2em 0 .6em}.exercise p:empty{display:none}
    .checklist{list-style:none;padding:0}.checklist li{padding-left:1.7em;position:relative;min-height:1.5em}.checklist li:before{position:absolute;left:.08em;top:.45em;border:1.4px solid var(--a);width:.8em;height:.8em;content:""}
    table{width:100%;border-collapse:collapse;table-layout:fixed;margin:1em 0;font-size:.88em} th,td{padding:.5em .6em;border:1px solid #ddd9e7;text-align:left}th{background:var(--s);color:var(--tint-ink)}tr,li{break-inside:avoid}
    .sources{padding:8mm 3mm;font-size:.86em;color:#4b465b;break-inside:avoid}.sources h3{font-size:1.05em}
    .watermark{color:#5c437a;border:1px solid #d9cbec;background:#f5effc;padding:4px 8px;letter-spacing:.08em;font-size:9px;display:inline-block;margin-bottom:14px}
    .sample-banner{padding:.65em 1em;color:#5c437a;background:#f5effc;letter-spacing:.08em;font-size:.78em;text-align:center}
    .cover-only main{padding:0;margin:0;max-width:none}.cover-only .cover{min-height:100vh;height:100vh;break-after:auto}
    @media screen and (max-width:660px){main{margin:0;padding:10px}.cover{min-height:clamp(310px,118vw,660px)}.chapter{padding:24px 8px}.chapter h2{font-size:27px}}
    @media print{html,body{background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}main{max-width:none;margin:0;padding:0}.sample-banner{display:none}.cover h1{font-size:43pt} .watermark{display:block;width:max-content}h2,h3{break-after:avoid}p{orphans:3;widows:3}}
  </style></head><body class="${style.theme}${options.coverOnly ? " cover-only" : ""}"><main>
    ${options.sample ? '<div class="sample-banner">WATERMARKED SAMPLE · BUNDLEKIT AI</div>' : ""}
    ${coverHtml(content, style, kind, options.sample ?? false)}${options.coverOnly ? "" : toc + sections + sources}
  </main></body></html>`;
}

export function renderLandingHtml(content: AssetContent, style: DocumentStyle) {
  const [primary, secondary, accent] = styleColors(style);
  const [hero, ...rest] = content.sections;
  const company = style.brand?.name || style.business;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'">
  <title>${escapeHtml(content.title)}</title><style>
  *{box-sizing:border-box}body{margin:0;color:#201628;font:16px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}
  header{background:${primary};color:${ink(primary)};padding:clamp(22px,8vw,65px)}h1,h2,p{margin-top:0}
  h1{font-size:clamp(30px,7vw,61px);line-height:1.08;letter-spacing:-.05em;max-width:840px}
  .brand{font-weight:700;font-size:14px;letter-spacing:.09em;text-transform:uppercase;margin-bottom:26px}.preview{background:#f4effa;color:#33294a;padding:10px 24px;font-size:13px}
  main{max-width:930px;padding:24px;margin:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
  section{border:1px solid #e1dbe8;border-radius:14px;padding:clamp(16px,4vw,28px)}aside{background:${secondary};color:${ink(secondary)};padding:12px;border-left:3px solid ${accent}}
  h2{letter-spacing:-.035em;line-height:1.15}td,th{border:1px solid #d7ccde;padding:7px}
  @media(max-width:610px){main{grid-template-columns:1fr}}
  </style></head><body><div class="preview">Landing page copy preview · form and CTA copy are ready to take into your page builder.</div>
  <header><div class="brand">${escapeHtml(company)}</div><h1>${escapeHtml(hero?.heading ?? content.title)}</h1>
  ${hero ? hero.blocks.map(blockHtml).join("") : `<p>${escapeHtml(content.subtitle)}</p>`}</header>
  <main>${rest.map((section) => `<section><h2>${escapeHtml(section.heading)}</h2>
    ${section.kicker ? `<p>${escapeHtml(section.kicker)}</p>` : ""}${section.blocks.map(blockHtml).join("")}</section>`).join("")}</main></body></html>`;
}
