"use client";

import Image from "next/image";
import { useState } from "react";
import { Download, LockKeyhole, LogOut, Trash2 } from "lucide-react";
import { deleteAccount, deleteBrand, deleteExport, saveBrand, setPassword, signOut, startCheckout } from "@/app/actions";
import { planIds, plans, type Plan } from "@/lib/catalog";
import type { BrandRow, ExportRow } from "@/server/db";
import { Button } from "./ui/button";
import { ActionButton, ActionMessage, useStudioAction } from "./studio-action";

export function BillingPackages({ selected }: { selected?: Plan }) {
  const state = useStudioAction();
  return <div className="form-stack"><ActionMessage {...state} /><div className="pricing-grid">{planIds.map((id) => {
    const plan = plans[id];
    return <article className={`price-card ${(selected ?? "professional") === id ? "price-featured" : ""}`} key={id}>
      <h3>{plan.name}</h3><p>{plan.description}</p><div className="price"><strong>${"$"}{plan.cents / 100}</strong><span>USD · one time</span></div>
      <Button disabled={state.pending} variant={(selected ?? "professional") === id ? "primary" : "outline"} onClick={() =>
        state.run(() => startCheckout(id), (url) => window.location.assign(url))}><LockKeyhole size={16} />{state.pending ? "Opening Stripe…" : `Buy ${plan.name}`}</Button>
      <ul>{plan.features.map((feature) => <li key={feature}>{feature}</li>)}</ul>
    </article>;
  })}</div></div>;
}

export function BrandForm({ existing }: { existing?: BrandRow }) {
  const state = useStudioAction();
  const [deleting, setDeleting] = useState(false);
  const brand = existing?.data;

  return <section className="studio-panel"><div className="studio-panel-header"><h2>{brand?.name ?? "Create a brand kit"}</h2></div>
    <form onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      state.run(() => saveBrand(existing?.id ?? null, data), undefined, "Brand kit saved.");
    }} className="form-stack">
      <div className="field-grid"><label>Brand name<input name="name" defaultValue={brand?.name} maxLength={90} required /></label>
        <label>Typography<select name="font" defaultValue={brand?.font ?? "theme"}><option value="theme">Use theme font</option><option value="sans">Clean sans serif</option><option value="serif">Editorial serif</option></select></label></div>
      <div className="color-fields">
        {([["primary", "Primary", "#312260"], ["secondary", "Secondary", "#e9e5fa"], ["accent", "Accent", "#6151b1"]] as const).map(([key, label, fallback]) =>
          <label key={key}>{label}<input name={key} type="color" defaultValue={brand?.[key] ?? fallback} /></label>)}
      </div>
      <div className="field-grid"><label>Brand voice<input name="voice" defaultValue={brand?.voice} maxLength={180} /></label>
        <label>Website<input name="website" type="url" defaultValue={brand?.website} maxLength={250} /></label>
        <label>Contact information<input name="contact" defaultValue={brand?.contact} maxLength={180} /></label>
        <label>Commercial CTA<input name="cta" defaultValue={brand?.cta} maxLength={180} /></label></div>
      {brand?.logo && <div className="brand-logo-sample"><Image src={brand.logo} width={64} height={64} alt="Saved brand logo" unoptimized /><label className="inline-check"><input type="checkbox" name="removeLogo" /> Remove current logo</label></div>}
      <label>Logo (PNG, JPG, or WebP up to 1.5 MB)<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></label>
      <ActionMessage {...state} /><div className="panel-actions"><Button type="submit" disabled={state.pending}>Save brand kit</Button>
        {existing && !deleting && <Button type="button" variant="ghost" onClick={() => setDeleting(true)}><Trash2 size={16} /> Delete kit</Button>}</div>
    </form>
    {existing && deleting && <div className="panel-actions padding-top"><ActionButton task={() => deleteBrand(existing.id)} variant="danger">Confirm kit deletion</ActionButton>
      <Button type="button" variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button></div>}
  </section>;
}

export function DownloadsList({ downloads }: { downloads: ExportRow[] }) {
  return <div className="record-list">{downloads.map((file) => <div className="record-row" key={file.id}>
    <span className="feature-icon"><Download size={18} /></span>
    <span className="record-main"><strong>{file.filename}</strong><small>{new Date(file.created_at).toLocaleDateString("en-US", { timeZone: "UTC" })}</small></span>
    <Button asChild size="small" variant="outline"><a href={`/api/downloads/${file.id}`}>Download</a></Button>
    <ActionButton task={() => deleteExport(file.id)} variant="ghost"><Trash2 size={15} /> Delete</ActionButton>
  </div>)}</div>;
}

export function AccountControls({ email }: { email: string }) {
  const state = useStudioAction();
  const remove = useStudioAction();
  const [confirm, setConfirm] = useState("");
  return <>
    <section className="studio-panel row-panel"><div><h2>Account email</h2><p>{email}</p></div>
      <ActionButton task={signOut} variant="outline" onSuccess={() => state.router.replace("/login")}><LogOut size={16} /> Sign out</ActionButton></section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Change password</h2></div>
      <form onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        state.run(() => setPassword(data), () => form.reset(), "Password updated.");
      }} className="form-stack"><label>New password<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label><ActionMessage {...state} /><div><Button type="submit" disabled={state.pending}>Update password</Button></div></form>
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Delete account</h2><p>This removes your projects, account access, and remaining credits. Type DELETE to confirm.</p></div>
      <div className="form-stack"><label>Confirmation<input value={confirm} onChange={(event) => setConfirm(event.target.value)} /></label><ActionMessage {...remove} />
        <div><Button variant="danger" disabled={confirm !== "DELETE" || remove.pending} onClick={() => remove.run(() => deleteAccount(confirm), () => remove.router.replace("/"))}>Permanently delete account</Button></div></div>
    </section>
  </>;
}
