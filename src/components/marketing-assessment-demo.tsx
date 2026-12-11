"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { assessmentAnswersSchema, assessmentQuestions, scoreAssessment, type AssessmentAnswers } from "@/lib/qualification";
import { Button } from "./ui/button";
import styles from "./marketing-home.module.css";

const exampleAnswers: AssessmentAnswers = {
  response: "day", followUp: "occasional", owner: "shared", tracking: "contact", volume: "from25", urgency: "month",
};

const previewQuestions = ["response", "volume", "urgency"] as const;
const fullQuestions = Object.keys(assessmentQuestions) as (keyof AssessmentAnswers)[];
const previewLabels: Partial<Record<keyof AssessmentAnswers, string>> = {
  response: "Typical response time", volume: "Monthly enquiries", urgency: "Improvement timing",
};

export function MarketingAssessmentDemo({ compact = false }: { compact?: boolean }) {
  const [result, setResult] = useState(() => scoreAssessment(exampleAnswers, 10));
  const [checked, setChecked] = useState(compact);
  const questions = compact ? previewQuestions : fullQuestions;

  return <div className={`${styles.assessmentDemo} ${compact ? styles.assessmentCompact : ""}`}>
    <header className={styles.demoHeading}>
      <span className={styles.demoIcon}><ClipboardCheck aria-hidden size={22} /></span>
      <div><h2>Lead Follow-Up Assessment</h2><p>{compact ? "Interactive example" : "Example qualification threshold · 10 monthly enquiries"}</p></div>
    </header>
    <form className={`form-stack ${styles.demoForm}`} onSubmit={(event) => {
      event.preventDefault();
      const inputs = assessmentAnswersSchema.parse({ ...exampleAnswers, ...Object.fromEntries(new FormData(event.currentTarget)) });
      setResult(scoreAssessment(inputs, 10));
      setChecked(true);
    }}>
      <div className={styles.demoFields}>
        {questions.map((key) => <label key={key} className={compact && key === "response" ? styles.wideDemoField : undefined}>
          {(compact ? previewLabels[key] : undefined) ?? assessmentQuestions[key].label}
          <select name={key} defaultValue={exampleAnswers[key]}>
            {Object.entries(assessmentQuestions[key].options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>)}
      </div>
      <div className={styles.demoActions}>
        <Button type="submit" size={compact ? "small" : "default"}>Check {compact ? "score" : "my results"} <ArrowRight size={16} aria-hidden /></Button>
        {compact && <Link className={styles.textLink} href="/demo">Try all six questions</Link>}
      </div>
    </form>
    <div aria-live="polite" aria-atomic="true">
      {checked && <div className={styles.demoResult}>
        <div className={styles.demoScore}><span>Follow-up score</span><strong>{result.score}<small>/100</small></strong></div>
        <div className={styles.demoOutcome}>
          <span className={styles.demoResultTag} data-qualified={result.qualified}>{result.qualified ? "Qualifies for a call" : "Ready for nurture"}</span>
          {compact ? <p>{result.recommendations[0]}</p> : <ul>{result.recommendations.map((item) => <li key={item}>{item}</li>)}</ul>}
        </div>
        {!compact && <p className={styles.demoOutcomeHint}>
          {result.qualified ? "On a published assessment with Calendly connected, this lead can book a call from their results." : "This outcome gives the visitor an action plan and marks the lead for nurture in BundleKit."}
        </p>}
      </div>}
    </div>
  </div>;
}
