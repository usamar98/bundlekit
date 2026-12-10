"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowRight, CheckCircle2, LoaderCircle } from "lucide-react";
import { register, requestPasswordReset, signIn } from "@/app/actions";
import { Button } from "./ui/button";

export type AuthMode = "login" | "register" | "reset";

export function AuthForm({ mode, onward, configurationError, expired }: { mode: AuthMode; onward: string; configurationError?: string; expired: boolean }) {
  const router = useRouter();
  const [pending, transition] = useTransition();
  const [error, setError] = useState(expired ? "This email link expired. Sign in or request a fresh link." : "");
  const [notice, setNotice] = useState("");
  const signup = mode === "register";
  const reset = mode === "reset";

  function submit(data: FormData) {
    setError("");
    setNotice("");
    data.set("next", onward);
    transition(async () => {
      if (reset) {
        const result = await requestPasswordReset(data);
        if (!result.ok) setError(result.error);
        else setNotice("If this address has an account, check your email for a password reset link.");
      } else if (signup) {
        const result = await register(data);
        if (!result.ok) setError(result.error);
        else if (result.value.onward) router.push(result.value.onward);
        else setNotice("Check your inbox for the link to confirm your email.");
      } else {
        const result = await signIn(data);
        if (!result.ok) setError(result.error);
        else router.push(result.value);
      }
    });
  }

  return <div className="auth-card">
    <h1>{signup ? "Create your account" : reset ? "Reset your password" : "Welcome back"}</h1>
    <p>{signup ? "Start with a free preview of your first campaign." : reset ? "We’ll send a reset link to your email." : "Sign in to open your campaign workspace."}</p>
    {configurationError && <p className="notice" role="status">{configurationError}</p>}
    <form onSubmit={(event) => { event.preventDefault(); submit(new FormData(event.currentTarget)); }} className="form-stack">
      <label>Email address<input type="email" name="email" placeholder="you@company.com" autoComplete="email" required /></label>
      {!reset && <label>Password<input type="password" name="password" placeholder={signup ? "At least 10 characters" : "Enter your password"} minLength={signup ? 10 : 1} maxLength={128} autoComplete={signup ? "new-password" : "current-password"} required /></label>}
      {signup && <label className="inline-check"><input type="checkbox" name="terms" required /><span>I agree to the <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>.</span></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="notice success" role="status"><CheckCircle2 size={17} />{notice}</p>}
      <Button type="submit" disabled={pending}>{pending ? <LoaderCircle className="spin" size={17} /> : null}{signup ? "Create account" : reset ? "Send reset link" : "Sign in"}<ArrowRight size={17} /></Button>
    </form>
    <div className="auth-links">
      {reset ? <Link href="/login">Return to sign in</Link> : signup ? <span>Already have an account? <Link href={`/login?next=${encodeURIComponent(onward)}`}>Sign in</Link></span> : <>
        <Link href="/reset-password">Forgot your password?</Link><span>New to BundleKit? <Link href={`/register?next=${encodeURIComponent(onward)}`}>Create an account</Link></span>
      </>}
    </div>
  </div>;
}
