"use client";

import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { Send } from "lucide-react";
import { sendLeadEmail } from "@/app/studio/leads/email-actions";
import { ActionMessage, useStudioAction } from "./studio-action";
import { Button } from "./ui/button";

export function LeadEmailComposer({ lead, to, from, replyTo }: { lead: string; to: string; from: string; replyTo: string }) {
  const state = useStudioAction();
  const priorAttempt = useRef<{ id: string; subject: string; body: string } | null>(null);

  return <section id="send-email" className="studio-panel form-stack">
    <div className="studio-panel-header"><h2>Follow-up email</h2>
      <p>To {to}</p><p>From {from} · Replies go to {replyTo}</p>
    </div>
    <form className="form-stack" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const subject = String(data.get("subject") ?? "").trim();
      const body = String(data.get("body") ?? "").trim();
      const previous = priorAttempt.current;
      const attempt = previous?.subject === subject && previous.body === body ? previous : { id: crypto.randomUUID(), subject, body };
      priorAttempt.current = attempt;
      state.run(() => sendLeadEmail(lead, attempt.id, data), () => { priorAttempt.current = null; form.reset(); }, "Email added to lead history.");
    }}>
      <label>Subject<input name="subject" maxLength={200} required disabled={state.pending} /></label>
      <label>Message<textarea name="body" rows={6} maxLength={8000} required disabled={state.pending} /></label>
      <div><Button type="submit" disabled={state.pending}>
        <Send size={16} aria-hidden />{state.pending ? "Sending…" : "Send email"}
      </Button></div>
      <ActionMessage {...state} />
    </form>
  </section>;
}

export function RefreshLeadHistory() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Button type="button" size="small" variant="outline" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Refreshing…" : "Refresh history"}
  </Button>;
}
