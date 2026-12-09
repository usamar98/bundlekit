"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import type { Result } from "@/server/action-result";
import { Button } from "./ui/button";

export function useStudioAction() {
  const [pending, transition] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const router = useRouter();

  function run<T>(action: () => Promise<Result<T>>, onSuccess?: (value: T) => void, message = "") {
    setError("");
    setNotice("");
    transition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.error);
        else {
          onSuccess?.(result.value);
          if (message) setNotice(message);
          router.refresh();
        }
      } catch {
        setError("The request could not reach the studio. Try again.");
      }
    });
  }
  return { run, pending, error, notice, router };
}

export function ActionMessage({ error, notice }: { error: string; notice?: string }) {
  return <>{error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="notice success" role="status">{notice}</p>}</>;
}

export function ActionButton({ task, children, variant = "primary", disabled, onSuccess }: { task: () => Promise<Result<unknown>>; children: React.ReactNode;
  variant?: "primary" | "outline" | "danger" | "ghost"; disabled?: boolean; onSuccess?: (value: unknown) => void }) {
  const state = useStudioAction();
  return <div className="action-control"><Button type="button" variant={variant} size="small" disabled={disabled || state.pending} onClick={() => state.run(task, onSuccess)}>
    {state.pending ? <LoaderCircle size={15} className="spin" /> : null}{children}</Button><ActionMessage {...state} /></div>;
}
