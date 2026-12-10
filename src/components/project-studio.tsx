"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Download, LockKeyhole, Save, Sparkles, Trash2 } from "lucide-react";
import { approveBrief, cancelGeneration, configureProject, deleteAsset, deleteProject, editAsset, prepareExport,
  queueGeneration, regenerate } from "@/app/actions";
import { assets, availableFormats, bundleAssets, campaignAssets, plans, ratios, themeIds, themes, type AssetKind, type Plan, type Ratio } from "@/lib/catalog";
import { renderDocumentHtml, renderLandingHtml, type DocumentStyle } from "@/lib/document";
import type { AssetContent, Brief, ContentBlock, Design, ExportRequest } from "@/lib/schemas";
import type { AssetRow, ExportRow, JobView } from "@/server/db";
import { ActionButton, ActionMessage, useStudioAction } from "./studio-action";
import { Button } from "./ui/button";

export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = window.setInterval(refresh, 2300);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, router]);
  return null;
}

export function JobStatus({ project, job }: { project: string; job: JobView | null }) {
  const active = job?.status === "queued" || job?.status === "processing";
  if (!job) return null;
  if (active) return <div className="job-status" role="status"><AutoRefresh active /><span><Sparkles size={19} />{job.progress === "Waiting for a worker" ? "Queued" : job.progress}</span><ActionButton task={() => cancelGeneration(project, job.id)} variant="outline">Cancel job</ActionButton></div>;
  if (job.status === "failed") return <p className="form-error" role="alert">{job.error ?? "This job could not finish. Try again from this project."}</p>;
  if (job.status === "cancelled") return <p className="notice">Job cancelled. Any reserved project credit was restored.</p>;
  return null;
}

type BriefTextKey = Exclude<keyof Brief, "outline" | "claims" | "painPoints">;
const fields: { key: BriefTextKey; label: string; long?: boolean }[] = [
  { key: "title", label: "Campaign title" }, { key: "subtitle", label: "Subtitle" },
  { key: "audience", label: "Audience" }, { key: "objective", label: "Objective" },
  { key: "voice", label: "Brand voice" }, { key: "cta", label: "Call to action" },
  { key: "promise", label: "Value of the lead magnet", long: true }, { key: "offer", label: "Commercial offer", long: true },
];

export function BriefEditor({ project, content, approved, active }: { project: string; content: Brief; approved: boolean; active: boolean }) {
  const state = useStudioAction();
  function submit(data: FormData) {
    const lines = (name: string) => String(data.get(name) ?? "").split("\n").map((entry) => entry.trim()).filter(Boolean);
    const input = { ...Object.fromEntries(data), outline: lines("outline"), claims: lines("claims"), painPoints: lines("painPoints") };
    state.run(() => approveBrief(project, input), undefined, "Brief approved.");
  }
  return <form onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }} className="form-stack">
    <div className="field-grid">{fields.map(({ key, label, long }) => <label key={key}>{label}
      {long ? <textarea name={key} required maxLength={2400} defaultValue={content[key]} /> : <input name={key} required maxLength={180} defaultValue={content[key]} />}</label>)}</div>
    <label>Audience pain points, one per line<textarea name="painPoints" defaultValue={content.painPoints.join("\n")} required /></label>
    <label>Campaign outline, one topic per line<textarea name="outline" rows={5} defaultValue={content.outline.join("\n")} required /></label>
    <label>Approved factual claims, one per line<textarea name="claims" defaultValue={content.claims.join("\n")} /></label>
    <ActionMessage {...state} />
    <div><Button type="submit" disabled={active || state.pending}><Check size={17} />{approved ? "Save approved brief" : "Approve campaign brief"}</Button></div>
  </form>;
}

export function DesignEditor({ project, style, selected, brandOptions, mode, plan, active }: { project: string; style: Design;
  selected: AssetKind[]; brandOptions: { id: string; name: string }[]; mode: "campaign" | "bundle"; plan: Plan | null; active: boolean }) {
  const state = useStudioAction();
  const choices = mode === "bundle" ? bundleAssets : campaignAssets;
  function submit(data: FormData) {
    state.run(() => configureProject(project, {
      theme: data.get("theme"), paper: data.get("paper"), brandId: data.get("brand") || null, whiteLabel: data.get("whiteLabel") === "on",
    }, plan ? selected : data.getAll("assets")), undefined, "Design saved.");
  }
  return <form onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }} className="form-stack">
    {!plan && <fieldset className="form-stack"><legend className="field">Included assets</legend><div className="asset-options">
      {choices.map((kind) => <label className="inline-check" key={kind}><input type="checkbox" name="assets" value={kind} defaultChecked={selected.includes(kind)} />{assets[kind].name}</label>)}
    </div><p className="field-hint">Mockups include a guide so the graphics can use its cover.</p></fieldset>}
    <div className="field-grid"><label>Document theme<select name="theme" defaultValue={style.theme}>{themeIds.map((id) =>
      <option key={id} value={id} disabled={Boolean(plan && themes[id].minRank > plans[plan].rank)}>{themes[id].name}{themes[id].minRank > 1 ? " · Professional or Agency" : ""}</option>)}</select></label>
      <label>Paper size<select name="paper" defaultValue={style.paper}><option value="a4">A4</option><option value="letter">US Letter</option></select></label>
      <label>Brand kit<select name="brand" defaultValue={style.brandId ?? ""}><option value="">Theme defaults</option>{brandOptions.map((brand) => <option value={brand.id} key={brand.id}>{brand.name}</option>)}</select></label></div>
    {(plan === "agency" || !plan) && <label className="inline-check"><input type="checkbox" name="whiteLabel" defaultChecked={style.whiteLabel} /> White-label exports (Agency)</label>}
    <ActionMessage {...state} /><div className="panel-actions"><Button type="submit" variant="outline" disabled={active || state.pending}><Save size={16} /> Save design</Button><Link href="/studio/brands">Manage brand kits <ArrowRight size={15} /></Link></div>
  </form>;
}

export function Unlock({ project, preview, credits, active, administrator }: { project: string; preview: boolean; credits: number; active: boolean; administrator: boolean }) {
  const canGenerate = administrator || credits > 0;
  return <div className="studio-panel unlock-panel"><span className="feature-icon"><LockKeyhole size={22} /></span><div><h2>{administrator ? "Generate a test campaign" : "Unlock the full campaign"}</h2>
    <p>{administrator ? "Admin testing includes all Agency themes, branding, and export formats." : "Generate the selected assets, edit them, and download files in the formats included with your credit."}</p></div>
    {canGenerate && preview ? <ActionButton task={() => queueGeneration(project, "campaign")} disabled={active}><Sparkles size={16} /> {administrator ? "Generate free test campaign" : "Generate with 1 credit"}</ActionButton>
      : canGenerate ? <p>Generate your free preview to continue.</p> : <Button asChild><Link href="/studio/billing">Buy project credits <ArrowRight size={17} /></Link></Button>}
  </div>;
}

export function DocumentPreview({ content, kind, style, sample = false }: { content: AssetContent; kind: AssetKind; style: DocumentStyle; sample?: boolean }) {
  const html = kind === "landing" ? renderLandingHtml(content, style) : renderDocumentHtml(content, style, kind, { sample });
  return <iframe title={`${assets[kind].name} preview`} sandbox="" srcDoc={html} className="document-frame" loading="lazy" />;
}

const blockKinds = [["paragraph", "Paragraph"], ["list", "List"], ["checklist", "Checklist"], ["callout", "Callout / CTA"], ["exercise", "Exercise"], ["table", "Table"]] as const;

export function EditAsset({ project, row, style, active, limit }: { project: string; row: AssetRow; style: DocumentStyle; active: boolean; limit?: number }) {
  const [input, setInput] = useState(row.content);
  const [preview, setPreview] = useState(false);
  const [remove, setRemove] = useState(false);
  const state = useStudioAction();
  const deferred = useDeferredValue(input);
  const dirty = input !== row.content;
  const changeSection = (index: number, callback: (section: AssetContent["sections"][number]) => AssetContent["sections"][number]) => {
    setInput((current) => ({ ...current, sections: current.sections.map((section, i) => i === index ? callback(section) : section) }));
  };
  const changeBlock = (sectionIndex: number, blockIndex: number, update: Partial<ContentBlock>) => {
    changeSection(sectionIndex, (section) => ({ ...section, blocks: section.blocks.map((block, i) => i === blockIndex ? { ...block, ...update } : block) }));
  };

  return <div className="form-stack">
    <div className="panel-actions"><Button type="button" size="small" variant={preview ? "primary" : "outline"} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? "Hide live preview" : "Show live preview"}</Button>
      <Button type="button" size="small" disabled={!dirty || active || state.pending}
        onClick={() => state.run(() => editAsset(project, row.kind, row.revision, input), undefined, "Changes saved.")}><Save size={16} /> Save changes</Button></div>
    <ActionMessage {...state} />
    <div className={preview ? "editor-split" : ""}><div className="form-stack">
      <label>Asset title<input value={input.title} maxLength={180} onChange={(e) => setInput({ ...input, title: e.target.value })} /></label>
      <label>Subtitle<input value={input.subtitle} maxLength={240} onChange={(e) => setInput({ ...input, subtitle: e.target.value })} /></label>
      {input.sections.map((section, index) => <details className="editor-section" key={index} open={index === 0 || undefined}>
        <summary>{section.heading || `Section ${index + 1}`}</summary>
        <div className="form-stack">
          <label>{row.kind === "email" ? "Subject line" : "Section heading"}<input value={section.heading} maxLength={180} onChange={(e) => changeSection(index, (s) => ({ ...s, heading: e.target.value }))} /></label>
          <label>{row.kind === "email" ? "Preview text" : "Section label"}<input value={section.kicker} maxLength={230} onChange={(e) => changeSection(index, (s) => ({ ...s, kicker: e.target.value }))} /></label>
          {section.blocks.map((block, blockIndex) => <div className="editor-block" key={blockIndex}>
            <label>Block type<select value={block.kind} onChange={(e) => changeBlock(index, blockIndex, { kind: e.target.value as ContentBlock["kind"] })}>{blockKinds.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
            <label>{row.kind === "email" && block.kind === "callout" ? "CTA" : "Text"}<textarea rows={3} maxLength={1650} value={block.text} onChange={(e) => changeBlock(index, blockIndex, { text: e.target.value })} /></label>
            {["list", "checklist", "exercise"].includes(block.kind) && <label>Items, one per line<textarea value={block.items.join("\n")} onChange={(e) => changeBlock(index, blockIndex, { items: e.target.value.split("\n") })} /></label>}
            {block.kind === "table" && <label>Table rows, use | between columns<textarea value={block.rows.map((r) => r.join("|")).join("\n")} onChange={(e) => changeBlock(index, blockIndex, { rows: e.target.value.split("\n").map((line) => line.split("|")) })} /></label>}
          </div>)}
          <ActionButton task={() => regenerate(project, row.kind, index, row.revision)} disabled={dirty || active || state.pending} variant="outline"><Sparkles size={15} /> Rewrite this section</ActionButton>
        </div>
      </details>)}
      <p className="field-hint">{limit && `Up to ${limit} AI section rewrites per project. `}Save your edits before requesting a rewrite.</p>
    </div>{preview && <DocumentPreview content={deferred} kind={row.kind} style={style} />}</div>
    <div className="panel-actions">
      {remove ? <><ActionButton task={() => deleteAsset(project, row.kind)} disabled={active} variant="danger" onSuccess={() => state.router.push(`/studio/projects/${project}`)}>Confirm asset deletion</ActionButton>
        <Button size="small" variant="ghost" onClick={() => setRemove(false)}>Cancel</Button></>
        : <Button type="button" size="small" variant="ghost" onClick={() => setRemove(true)}><Trash2 size={15} /> Delete asset</Button>}
    </div>
  </div>;
}

export function ExportTools({ project, kind, plan, active }: { project: string; kind: AssetKind | "all"; plan: Plan; active: boolean }) {
  const [ratio, setRatio] = useState<Ratio>("square");
  const [image, setImage] = useState(1);
  const state = useStudioAction();
  const formats = kind === "all" ? ["zip"] as const : availableFormats(kind, plan);
  return <div className="form-stack">
    {kind === "visual" && <div className="field-grid">
      <label className="field">Graphic<select value={image} onChange={(e) => setImage(Number(e.target.value))}><option value="1">Document mockup 1</option><option value="2">Document mockup 2</option><option value="3">Promotional graphic 1</option><option value="4">Promotional graphic 2</option></select></label>
      <label className="field">Dimensions<select value={ratio} onChange={(e) => setRatio(e.target.value as Ratio)}>{ratios.map((id, i) => <option value={id} key={id}>{["1080 × 1080", "1080 × 1350", "1080 × 1920"][i]}</option>)}</select></label>
    </div>}
    <div className="panel-actions">{formats.map((format: ExportRequest["format"]) => <Button size="small" type="button" variant="outline" disabled={active || state.pending} key={format}
      onClick={() => state.run(() => prepareExport(project, { asset: kind, format, ratio, image }), (download) => {
        if (download) window.location.assign(download);
      })}><Download size={16} /> {kind === "all" ? "Complete ZIP" : format.toUpperCase()}</Button>)}</div>
    <ActionMessage {...state} />
  </div>;
}

export function VisualPreview({ files }: { files: ExportRow[] }) {
  const images = Array.from(new Set(files.filter(({ selector }) => selector.startsWith("visual:png:square:")).map((row) => row.selector)))
    .map((selector) => files.find((file) => file.selector === selector)!);
  if (!images.length) return <p className="notice">Prepare a PNG download to see your branded graphics.</p>;
  return <div className="visual-gallery">{images.map((file) => <Image key={file.id} src={`/api/downloads/${file.id}?inline=1`} width={350} height={350}
    unoptimized alt={file.filename.replaceAll("-", " ").replace(".png", "")} />)}</div>;
}

export function DeleteProjectButton({ project, active }: { project: string; active: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const state = useStudioAction();
  return <div className="panel-actions">{confirm ? <>
    <ActionButton task={() => deleteProject(project)} onSuccess={(value) => { if (typeof value === "string") state.router.push(value); }} variant="danger" disabled={active}>Confirm project deletion</ActionButton>
    <Button variant="ghost" size="small" onClick={() => setConfirm(false)}>Cancel</Button>
  </> : <Button variant="ghost" size="small" onClick={() => setConfirm(true)}><Trash2 size={15} /> Delete project</Button>}</div>;
}
