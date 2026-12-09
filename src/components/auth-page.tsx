import { Layers3 } from "lucide-react";
import { supabaseConfig } from "@/server/db";
import { nextPath } from "@/server/auth";
import { AuthForm, type AuthMode } from "./auth-form";
import { Cover } from "./marketing";

export async function AuthPage({ mode, searchParams }: { mode: AuthMode; searchParams: Promise<{ next?: string; message?: string }> }) {
  const query = await searchParams;
  return <div className="auth-shell"><div className="auth-main"><AuthForm mode={mode} onward={nextPath(query.next)} configured={Boolean(supabaseConfig())} expired={query.message === "expired"} /></div><div className="auth-side" aria-hidden>
    <Cover title="The Client Onboarding Playbook" business="Fieldwork Studio" theme="editorial" subtitle="A first-week plan, from kickoff to handoff." />
    <div className="auth-side-text"><Layers3 size={24} /><p>Bring your expertise.<br />Leave with a campaign.</p></div>
  </div></div>;
}
