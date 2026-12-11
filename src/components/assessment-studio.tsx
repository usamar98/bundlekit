"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowUpRight, CalendarDays, Copy, LoaderCircle, Plus } from "lucide-react";
import { connectCalendly, createLeadAssessment, disconnectCalendly, refreshCalendlyEvents,
  saveLeadAssessment, setAssessmentPublished } from "@/app/studio/assessments/actions";
import type { LeadAssessment } from "@/server/assessments";
import type { CalendlyAccount } from "@/server/calendly-connections";
import { ActionButton, ActionMessage, useStudioAction } from "./studio-action";
import { Button } from "./ui/button";

const calendlySettings = "/studio/assessments/calendly";

export function CalendlySettingsLink({ label = "Calendly connections" }: { label?: string }) {
  return <Button asChild variant="outline" size="small"><Link href={calendlySettings}><CalendarDays size={16} />{label}</Link></Button>;
}

export function AssessmentEditor({ assessment, accounts }: { assessment?: LeadAssessment; accounts: CalendlyAccount[] }) {
  const state = useStudioAction();
  const draft = assessment?.draft;
  const savedEvent = assessment?.draft_calendar_connection_id && assessment.draft_calendar_event_uri
    ? `${assessment.draft_calendar_connection_id}|${assessment.draft_calendar_event_uri}` : "";
  const [selection, setSelection] = useState(savedEvent);
  const sources = accounts.filter((account) => account.tracking && account.events.length);
  const savedEventAvailable = sources.some((account) => account.events.some((event) => `${account.id}|${event.uri}` === savedEvent));

  return <form className="form-stack" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (assessment) state.run(() => saveLeadAssessment(assessment.id, form), undefined, "Draft saved.");
    else state.run(() => createLeadAssessment(form), (id) => state.router.push(`/studio/assessments/${id}`));
  }}>
    <div className="field-grid">
      <label>Assessment title<input name="title" defaultValue={draft?.title ?? "Lead Follow-Up Assessment"} maxLength={120} required /></label>
      <label>Business name<input name="business" defaultValue={draft?.business} maxLength={100} required /></label>
    </div>
    <label>Introduction<textarea name="intro" defaultValue={draft?.intro ?? "Answer six questions to see where your follow-up process can improve."} maxLength={520} required /></label>
    <div className="field-grid">
      <label>Minimum monthly enquiries for a qualified lead<select name="minLeadVolume" defaultValue={draft?.minLeadVolume ?? 10}>
        <option value={0}>Any lead volume</option><option value={10}>10 or more</option>
        <option value={25}>25 or more</option><option value={50}>50 or more</option>
      </select></label>
      {(sources.length > 0 || savedEvent) && <label>Calendly event<select name="calendlyEvent" value={selection} onChange={(event) => setSelection(event.target.value)}>
        <option value="">Use a Calendly link or leave blank</option>
        {savedEvent && !savedEventAvailable && <option value={savedEvent}>Previously selected event</option>}
        {sources.map((account) => <optgroup key={account.id} label={account.name}>
          {account.events.map((event) => <option key={event.uri} value={`${account.id}|${event.uri}`}>{event.name}</option>)}
        </optgroup>)}
      </select></label>}
      {!selection && <label>Calendly event link<input name="bookingUrl" type="url" defaultValue={savedEvent ? "" : draft?.bookingUrl}
        placeholder="https://calendly.com/your-team/intro" maxLength={800} /></label>}
    </div>
    <p className="assessment-help">A qualified lead meets the enquiry volume and wants to improve within 90 days.</p>
    <ActionMessage {...state} />
    <div><Button type="submit" disabled={state.pending}>
      {state.pending ? <LoaderCircle size={16} className="spin" /> : !assessment ? <Plus size={16} /> : null}
      {assessment ? "Save draft" : "Create assessment"}
    </Button></div>
  </form>;
}

export function AssessmentPublishing({ assessment, publicUrl }: { assessment: LeadAssessment; publicUrl: string }) {
  const [copyStatus, setCopyStatus] = useState("");

  return <section className="studio-panel">
    <div className="studio-panel-header"><h2>Public assessment</h2><p>Publishing makes the saved draft available at your share link.</p></div>
    <div className="assessment-controls">
      <ActionButton task={() => setAssessmentPublished(assessment.id, true)}>{assessment.published ? "Publish latest draft" : "Publish assessment"}</ActionButton>
      {assessment.published && <>
        <Button asChild variant="outline" size="small"><a href={publicUrl} target="_blank" rel="noreferrer">Open assessment <ArrowUpRight size={15} /></a></Button>
        <Button type="button" variant="outline" size="small" onClick={async () => {
          try { await navigator.clipboard.writeText(publicUrl); setCopyStatus("Link copied."); }
          catch { setCopyStatus("Open the assessment and copy its address."); }
        }}><Copy size={15} />Copy link</Button>
        <ActionButton variant="ghost" task={() => setAssessmentPublished(assessment.id, false)}>Unpublish</ActionButton>
      </>}
    </div>
    {copyStatus && <p className="assessment-help" role="status">{copyStatus}</p>}
  </section>;
}

export function AssessmentCalendarSetup({ id, connected, hasBookingLink, showConnections, sharedStatus }:
  { id: string; connected: boolean; hasBookingLink: boolean; showConnections: boolean; sharedStatus: string | null }) {
  const state = useStudioAction();
  if (showConnections || sharedStatus) return <section className="studio-panel">
    <div className="studio-panel-header"><h2>Calendly booking tracking</h2><p>{sharedStatus ?? (connected
      ? "Booking tracking is connected. To use a shared account, choose a Calendly event in the draft and publish it."
      : "Connect Calendly, choose one of its events in the draft, and publish the assessment to track bookings.")}</p></div>
    <CalendlySettingsLink />
  </section>;

  return <section className="studio-panel">
    <div className="studio-panel-header"><h2>Calendly booking tracking</h2><p>{connected
      ? "Connected. Book an appointment from your published assessment to test confirmation."
      : "Connect the Calendly account that owns the event link to receive booking and cancellation events."}</p></div>
    {!connected && (hasBookingLink ? <form className="form-stack" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      state.run(() => connectCalendly(id, data), () => form.reset(), "Calendly connected.");
    }}>
      <label>Calendly personal access token<input name="token" type="password" autoComplete="off" maxLength={1200} required /></label>
      <p className="assessment-help">Use a token with user read, scheduled event read, and webhook read and write access. BundleKit uses the token to register the webhook and then discards it.</p>
      <ActionMessage {...state} />
      <div><Button type="submit" variant="outline" disabled={state.pending}>{state.pending && <LoaderCircle size={16} className="spin" />}Connect Calendly</Button></div>
    </form> : <p className="notice">Save a Calendly event link in the draft to connect booking tracking.</p>)}
  </section>;
}

export function CalendlyAccountActions({ id, tracking, configured }: { id: string; tracking: boolean; configured: boolean }) {
  const router = useRouter();
  return <div className="assessment-controls">
    <ActionButton task={() => refreshCalendlyEvents(id)} variant="outline" disabled={!configured}>
      {tracking ? "Refresh events" : "Finish setup"}
    </ActionButton>
    <ActionButton task={() => disconnectCalendly(id)} variant="ghost" onSuccess={(revoked) => {
      router.replace(`${calendlySettings}?status=${revoked ? "disconnected" : "removed"}`);
    }}>Disconnect</ActionButton>
  </div>;
}
