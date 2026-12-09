"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Boxes, FileUp, Link2, Megaphone, TextCursorInput } from "lucide-react";
import { createProject, extractSource } from "@/app/actions";
import { assets, type AssetKind } from "@/lib/catalog";
import type { Mode, Source } from "@/lib/schemas";
import { Button } from "./ui/button";
import { ActionMessage, useStudioAction } from "./studio-action";

const choices = [
  ["text", TextCursorInput, "Paste text"], ["website", Link2, "Website"], ["file", FileUp, "Upload document"],
] as const;

export function NewProjectForm({ asset, initialMode, bundleEnabled }: { asset: AssetKind | null; initialMode: Mode; bundleEnabled: boolean }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [tab, setTab] = useState<(typeof choices)[number][0]>("text");
  const [source, setSource] = useState<Source | null>(null);
  const [text, setText] = useState("");
  const transfer = useStudioAction();
  const draft = useStudioAction();

  function extract(data: FormData) {
    transfer.run(() => extractSource(data), (result) => {
      setSource(result);
      setText(result.text);
    }, "Review and edit the extracted text below.");
  }
  function submit(data: FormData) {
    const input = Object.fromEntries(data);
    const confirmed = text.trim() ? { kind: source?.kind ?? "text", label: source?.label ?? "Pasted source", text } : null;
    draft.run(() => createProject({ input: { ...input, mode }, source: confirmed, asset,
      authorized: data.get("authorized") === "on" }), (id) => draft.router.push(`/studio/projects/${id}`));
  }

  return <div className="studio-flow">
    <div className="studio-panel form-stack">
      {bundleEnabled && !asset && <fieldset className="form-stack"><legend className="field">Creation mode</legend><div className="mode-choices">
        <label className="mode-choice"><input type="radio" name="mode" checked={mode === "campaign"} onChange={() => setMode("campaign")} /><Megaphone size={18} /><span>Lead magnet campaign</span></label>
        <label className="mode-choice"><input type="radio" name="mode" checked={mode === "bundle"} onChange={() => setMode("bundle")} /><Boxes size={18} /><span>Digital product bundle</span></label>
      </div></fieldset>}
      <div className="studio-panel-header"><h2>{asset ? assets[asset].name : "Source material"}</h2><p>Use content you own or have permission to use. You can also start from your business description.</p></div>
      <div className="mode-choices" aria-label="Import options">{choices.map(([key, Icon, label]) =>
        <Button type="button" size="small" variant={tab === key ? "primary" : "outline"} aria-pressed={tab === key} key={key}
          onClick={() => setTab(key)}><Icon size={16} />{label}</Button>)}</div>
      {tab !== "text" && <form onSubmit={(event) => { event.preventDefault(); extract(new FormData(event.currentTarget)); }} className="form-stack" key={tab}>
        {tab === "website" ? <label>Public website URL<input name="url" type="url" placeholder="https://your-business.com/article" required /></label>
          : <label>PDF or DOCX, up to 2 MB<input name="file" type="file" accept=".pdf,.docx" required /></label>}
        <div><Button type="submit" variant="outline" size="small" disabled={transfer.pending}>{transfer.pending ? "Extracting…" : "Extract text"}</Button></div>
      </form>}
      <ActionMessage {...transfer} />
      {source && <p className="source-label">Extracted from {source.label}</p>}
      <label className="field">Confirmed source text <span className="field-hint">Optional</span><textarea rows={5} maxLength={40000} value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste an article, transcript, notes, or an excerpt here…" /></label>
      {source && <div><Button variant="ghost" size="small" onClick={() => { setText(""); setSource(null); }}>Remove imported source</Button></div>}
    </div>
    <section className="studio-panel">
      <div className="studio-panel-header"><h2>Business and audience</h2><p>These details give the strategist a starting point.</p></div>
      <form onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }} className="form-stack">
        <div className="field-grid"><label>Business name<input name="business" placeholder="Fieldwork Studio" required maxLength={180} /></label>
          <label>Lead magnet topic<input name="topic" placeholder="Client onboarding" required maxLength={180} /></label></div>
        <label>Business description<textarea name="description" rows={3} minLength={12} maxLength={2400} placeholder="What do you do and what makes your approach useful?" required /></label>
        <div className="field-grid"><label>Target audience<input name="audience" placeholder="Small agency owners" maxLength={180} required /></label>
          <label>Campaign objective<input name="objective" placeholder="Invite qualified prospects to book a call" maxLength={180} required /></label></div>
        <label>Audience pain points<textarea name="painPoints" rows={2} maxLength={1200} placeholder="What challenges bring them to you?" /></label>
        <label>Commercial offer<textarea name="offer" rows={2} maxLength={1200} placeholder="Describe the product, service, or next step, if you have one." /></label>
        <div className="field-grid"><label>Brand voice<input name="voice" maxLength={180} defaultValue="Clear, practical, and direct" required /></label>
          <label>Desired call to action<input name="cta" maxLength={240} placeholder="Book a discovery call" /></label></div>
        <label className="inline-check"><input name="authorized" type="checkbox" required />I have permission to use any source content and branding I provide.</label>
        <ActionMessage {...draft} />
        <div className="panel-actions"><Button type="submit" disabled={draft.pending || transfer.pending}>{draft.pending ? "Saving…" : "Save project and continue"} <ArrowRight size={17} /></Button><Button asChild variant="ghost"><Link href="/studio"><ArrowLeft size={16} /> Back to workspace</Link></Button></div>
      </form>
    </section>
  </div>;
}
