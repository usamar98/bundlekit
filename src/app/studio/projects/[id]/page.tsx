import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Download, Sparkles } from "lucide-react";
import { queueGeneration } from "@/app/actions";
import { ActionButton } from "@/components/studio-action";
import { DeleteProjectButton, DesignEditor, DocumentPreview, EditAsset, ExportTools, JobStatus, Unlock, VisualPreview } from "@/components/project-studio";
import { BriefPanel } from "@/components/brief-panel";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { assets } from "@/lib/catalog";
import { settings } from "@/lib/config";
import { uuid } from "@/lib/schemas";
import { isAdministrator } from "@/server/admin";
import { requireAccount } from "@/server/auth";
import { jobFields, verifyData, type ExportRow, type JobView } from "@/server/db";
import { getInputs, getProject } from "@/server/project-data";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ asset?: string; preview?: string }> }) {
  const [{ id }, query, { user, client }] = await Promise.all([params, searchParams, requireAccount()]);
  if (!uuid.safeParse(id).success) notFound();
  const project = await getProject(client, id, user.id);
  if (!project) notFound();
  const [inputs, recentJob, credit, brandRows, exportsData, administrator] = await Promise.all([
    getInputs(client, project),
    client.from("generation_jobs").select(jobFields).eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle<JobView>(),
    client.from("profiles").select("credits").eq("user_id", user.id).maybeSingle<{ credits: number }>(),
    client.from("brands").select("id, name:data->>name").eq("user_id", user.id).order("created_at").returns<{ id: string; name: string }[]>(),
    client.from("exports").select("id, project_id, asset_kind, filename, revision, selector, created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(60).returns<ExportRow[]>(),
    isAdministrator(user.id),
  ]);
  const { rows, brief, style, sources } = inputs;
  const job = verifyData(recentJob);
  const active = job?.status === "queued" || job?.status === "processing";
  const downloads = verifyData(exportsData) ?? [];
  const current = rows.find((asset) => asset.kind === query.asset) ?? rows[0];
  const design = <DesignEditor key={project.updated_at} project={project.id} style={{ theme: project.theme, paper: project.paper, brandId: project.brand_id, whiteLabel: project.white_label }}
    selected={project.selected} brandOptions={verifyData(brandRows) ?? []} mode={project.input.mode} plan={project.plan} active={active} />;

  return <div className="studio-content">
    <p className="breadcrumb"><Link href="/studio/projects"><ArrowLeft size={15} /> All projects</Link></p>
    <StudioHeading title={brief?.content.title ?? project.input.topic} description={`${project.input.business} · ${project.input.mode === "bundle" ? "Digital product bundle" : "Lead magnet campaign"}`} />
    <JobStatus project={id} job={job} />
    {!project.plan ? <>
      <div className="workflow-steps" aria-label="Creation progress"><span className="done"><Check size={15} /> Source</span><span className={brief?.approved_at ? "done" : "current"}>Brief</span><span className={project.preview ? "done" : brief?.approved_at ? "current" : ""}>Preview</span><span>Unlock</span></div>
      {sources.length > 0 && <details className="studio-panel source-details"><summary>Saved source material</summary>{sources.map((source) => <div key={source.label}><strong>{source.label}</strong><p>{source.text}</p></div>)}</details>}
      <section className="studio-panel">
        <div className="studio-panel-header"><h2>Campaign brief</h2><p>Review the audience, proposed outline, and facts that every asset will use.</p></div>
        {brief ? <BriefPanel project={id} content={brief.content} approved={Boolean(brief.approved_at)} active={active} /> :
          <ActionButton task={queueGeneration.bind(null, id, "brief")} disabled={active}><Sparkles size={16} /> Generate campaign brief</ActionButton>}
      </section>
      {brief?.approved_at && <>
        <section className="studio-panel"><div className="studio-panel-header"><h2>Assets and design</h2><p>Choose the files, theme, paper size, and branding for this campaign.</p></div>{design}</section>
        <section className="studio-panel"><div className="studio-panel-header"><h2>Free preview</h2><p>Review a watermarked cover and two sample pages before unlocking generation.</p></div>
          {project.preview ? <><div className="preview-outline"><h3>Approved outline</h3><ol>{brief.content.outline.map((entry, i) => <li key={i}>{entry}</li>)}</ol><h3>Selected assets</h3><p>{project.selected.map((kind) => assets[kind].name).join(" · ")}</p></div><DocumentPreview content={project.preview} kind="guide" style={style} sample /></> :
            <ActionButton task={queueGeneration.bind(null, id, "preview")} disabled={active}><Sparkles size={16} /> Generate free preview</ActionButton>}
        </section>
        <Unlock project={id} preview={Boolean(project.preview)} credits={verifyData(credit)?.credits ?? 0} active={active} administrator={administrator} />
      </>}
    </> : <>
      <div className="studio-panel row-panel"><div><h2>Campaign unlocked</h2><p>Edit content and re-export this project with your {project.plan} package.</p></div>
        {project.plan !== "starter" && rows.length > 0 && <ExportTools project={id} kind="all" plan={project.plan} active={active} />}</div>
      <details className="studio-panel source-details"><summary>Branding and document design</summary><div>{design}</div></details>
      {current ? <section className="studio-panel">
        <nav className="asset-tabs" aria-label="Campaign assets">{rows.map(({ kind }) => <Link key={kind} href={`?asset=${kind}`} aria-current={current.kind === kind ? "page" : undefined}>{assets[kind].short}</Link>)}</nav>
        <div className="studio-section-heading"><h2>{assets[current.kind].name}</h2>
          <Button asChild variant="ghost" size="small"><Link href={query.preview ? `?asset=${current.kind}` : `?asset=${current.kind}&preview=1`}>{query.preview ? "Edit asset" : "Open preview"} <ArrowRight size={16} /></Link></Button></div>
        {query.preview ? current.kind === "visual" ? <VisualPreview files={downloads} /> : <DocumentPreview content={current.content} kind={current.kind} style={style} /> :
          <EditAsset key={`${current.id}:${current.revision}`} project={id} row={current} style={style} active={active} limit={administrator ? undefined : settings.regenProject} />}
        <div className="export-tools"><h3>Export current version</h3><ExportTools project={id} kind={current.kind} plan={project.plan} active={active} /></div>
      </section> : <div className="studio-panel"><p>All assets in this project were deleted.</p></div>}
      {downloads.length > 0 && <details className="studio-panel source-details"><summary>Previous exports</summary><div className="download-items">{downloads.map((file) => <a href={`/api/downloads/${file.id}`} key={file.id}><Download size={16} />{file.filename}<span>{new Date(file.created_at).toLocaleDateString("en-US", { timeZone: "UTC" })}</span></a>)}</div></details>}
    </>}
    <DeleteProjectButton project={id} active={active} />
  </div>;
}
