"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { disconnectAssessmentCrmWebhook, saveAssessmentCrmWebhook, testAssessmentCrmWebhook } from "@/app/studio/assessments/crm-actions";
import type { AssessmentCrmStatus } from "@/server/assessment-crm";
import { ActionMessage, useStudioAction } from "./studio-action";
import { Button } from "./ui/button";

const deliveryLabels = { pending: "Waiting to deliver", processing: "Sending", delivered: "Delivered", failed: "Delivery failed" };

export function AssessmentCrmSetup({ id, ready, connection }: { id: string; ready: boolean; connection: AssessmentCrmStatus | null }) {
  const state = useStudioAction();
  const [editing, setEditing] = useState(false);
  const delivery = connection?.latest;
  return <section className="studio-panel form-stack">
    <div className="studio-panel-header"><h2>CRM handoff</h2><p>Send qualified leads who agree to follow-up to Make or Zapier.</p></div>
    {!ready ? <p className="notice">Apply the CRM handoff and campaign report migration in Supabase to enable webhooks.</p> : <>
      {connection && <div>
        <strong>{connection.provider === "make" ? "Make" : "Zapier"} webhook saved</strong>
        <p className="assessment-help">{delivery ? `Latest lead delivery · ${delivery.status === "pending" && delivery.attempts ? "Retry queued" : deliveryLabels[delivery.status]}`
          : "Waiting for a qualified lead who agrees to follow-up."}</p>
        {delivery?.last_error && <p className="assessment-help">{delivery.last_error}</p>}
      </div>}
      {(!connection || editing) && <form className="form-stack" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        state.run(() => saveAssessmentCrmWebhook(id, data), () => { form.reset(); setEditing(false); }, "Webhook saved.");
      }}>
        <label>Webhook URL<input name="url" type="url" required maxLength={800} autoComplete="off" placeholder="https://hooks.zapier.com/hooks/catch/…" /></label>
        <label>Make API key (optional)<input name="makeApiKey" type="password" maxLength={256} autoComplete="off" /></label>
        <div className="assessment-controls">
          <Button type="submit" disabled={state.pending}>{state.pending && <LoaderCircle size={15} className="spin" />}Save webhook</Button>
          {editing && <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={state.pending}>Cancel</Button>}
        </div>
      </form>}
      {connection && !editing && <div className="assessment-controls">
        <Button variant="outline" size="small" type="button" disabled={state.pending} onClick={() => {
          state.run(() => testAssessmentCrmWebhook(id), undefined, "Sample accepted. Look for Example Prospect in your webhook trigger.");
        }}>{state.pending && <LoaderCircle size={15} className="spin" />}Send test lead</Button>
        <Button variant="ghost" size="small" type="button" disabled={state.pending} onClick={() => setEditing(true)}>Replace webhook</Button>
        <Button variant="ghost" size="small" type="button" disabled={state.pending} onClick={() => {
          if (window.confirm("Disconnect this webhook and clear its pending deliveries?")) {
            state.run(() => disconnectAssessmentCrmWebhook(id), undefined, "Webhook disconnected.");
          }
        }}>Disconnect webhook</Button>
      </div>}
      <ActionMessage {...state} />
    </>}
  </section>;
}
