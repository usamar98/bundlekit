"use client";

import { useRef } from "react";
import { addLeadNote, completeLeadFollowUp, saveLeadWorkflow } from "@/app/studio/leads/actions";
import { leadStageLabels, leadStages, type LeadStage } from "@/lib/lead-crm";
import { ActionMessage, useStudioAction } from "./studio-action";
import { Button } from "./ui/button";

export function LeadWorkflowEditor({ id, stage, followUp }: { id: string; stage: LeadStage; followUp: string | null }) {
  const state = useStudioAction();
  return <form className="form-stack" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    state.run(() => saveLeadWorkflow(id, data), undefined, "Lead updated.");
  }}>
    <div className="field-grid">
      <label>Stage<select key={stage} name="stage" defaultValue={stage} disabled={state.pending}>
        {leadStages.map((value) => <option key={value} value={value}>{leadStageLabels[value]}</option>)}
      </select></label>
      <label>Next follow-up date<input key={followUp ?? "unscheduled"} name="followUp" type="date" defaultValue={followUp ?? ""} disabled={state.pending} /></label>
    </div>
    <div className="assessment-controls">
      <Button type="submit" disabled={state.pending}>{state.pending ? "Saving…" : "Save lead"}</Button>
      {followUp && <Button type="button" variant="outline" disabled={state.pending} onClick={() => {
        state.run(() => completeLeadFollowUp(id, followUp), undefined, "Follow-up marked done.");
      }}>Mark follow-up done</Button>}
    </div>
    <ActionMessage {...state} />
  </form>;
}

export function LeadNoteEditor({ id }: { id: string }) {
  const state = useStudioAction();
  const priorAttempt = useRef<{ id: string; body: string } | null>(null);

  return <form className="form-stack" onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = String(new FormData(form).get("note") ?? "").trim();
    const attempt = priorAttempt.current?.body === body ? priorAttempt.current : { id: crypto.randomUUID(), body };
    priorAttempt.current = attempt;
    state.run(() => addLeadNote(id, attempt.id, body), () => { priorAttempt.current = null; form.reset(); }, "Note added.");
  }}>
    <label>New note<textarea name="note" rows={3} maxLength={2000} required disabled={state.pending} /></label>
    <div><Button type="submit" variant="outline" disabled={state.pending}>{state.pending ? "Adding…" : "Add note"}</Button></div>
    <ActionMessage {...state} />
  </form>;
}
