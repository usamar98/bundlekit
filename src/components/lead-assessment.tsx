"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { submitLeadAssessment } from "@/app/assessment/actions";
import { assessmentQuestions, type AssessmentAttribution, type AssessmentResult } from "@/lib/qualification";
import type { Result } from "@/server/action-result";
import { Button } from "./ui/button";

export function LeadAssessmentForm({ id, revision, attempt, source, business }: {
  id: string; revision: string; attempt: string; source: AssessmentAttribution; business: string;
}) {
  const [state, setState] = useState<Result<AssessmentResult> | null>(null);
  const [pending, submit] = useTransition();

  if (state?.ok) return <section className="assessment-result" aria-label="Assessment results" tabIndex={-1} ref={(section) => { section?.focus(); }}>
    <div className="assessment-score"><span>Your follow-up score</span><strong>{state.value.score}<small> / 100</small></strong></div>
    <h2>Your next steps</h2>
    <ul className="assessment-recommendations">{state.value.recommendations.map((step) => <li key={step}><Check size={17} aria-hidden />{step}</li>)}</ul>
    {state.value.bookingUrl && <Button asChild><a href={state.value.bookingUrl} rel="noreferrer">Book a call <ArrowRight size={17} /></a></Button>}
  </section>;

  return <form className="form-stack assessment-form" onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setState(null);
    submit(async () => {
      try { setState(await submitLeadAssessment(id, revision, attempt, source, data)); }
      catch { setState({ ok: false, error: "The assessment could not be submitted. Please try again." }); }
    });
  }}>
    {Object.entries(assessmentQuestions).map(([name, question]) => <fieldset className="assessment-question" key={name} disabled={pending}>
      <legend>{question.label}</legend>
      <div className="assessment-options">{Object.entries(question.options).map(([value, label]) => <label key={value}>
        <input type="radio" name={name} value={value} required />{label}
      </label>)}</div>
    </fieldset>)}
    <section className="assessment-contact">
      <h2>Get your results</h2>
      <div className="field-grid">
        <label>Your name<input name="name" autoComplete="name" maxLength={100} required /></label>
        <label>Company<input name="company" autoComplete="organization" maxLength={120} required /></label>
      </div>
      <label>Work email<input type="email" name="email" autoComplete="email" maxLength={254} required /></label>
      <label className="inline-check"><input name="consent" type="checkbox" />{business} can contact me about my assessment.</label>
      <div className="assessment-trap" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {state && !state.ok && <p className="form-error" role="alert">{state.error}</p>}
      <div><Button type="submit" disabled={pending}>{pending && <LoaderCircle size={16} className="spin" />}Show my results <ArrowRight size={16} /></Button></div>
    </section>
  </form>;
}
