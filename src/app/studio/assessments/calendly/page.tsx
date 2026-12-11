import Link from "next/link";
import { ArrowLeft, CalendarDays } from "lucide-react";
import { CalendlyAccountActions } from "@/components/assessment-studio";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { requireAccount } from "@/server/auth";
import { getCalendlyAccounts } from "@/server/calendly-connections";
import { calendlyOAuthConfig } from "@/server/calendly-oauth";

const messages: Record<string, string> = {
  connected: "Calendly is connected. Choose one of its events when you edit an assessment.",
  denied: "Calendly access was declined. You can connect again whenever you're ready.",
  retry: "Calendly couldn't complete the connection. Try again, or use Finish setup if the account is listed below.",
  "booking-access": "Calendly denied access to booking events. Check the account plan and that you approved the scheduled event and webhook permissions.",
  setup: "Calendly OAuth setup is required before an account can connect.",
  disconnected: "Calendly was disconnected and booking tracking for that account is paused.",
  removed: "Booking tracking for this account is paused. Open Calendly's integrations to remove BundleKit's access there.",
};

export default async function CalendlyConnectionsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ user }, { status }] = await Promise.all([requireAccount(), searchParams]);
  const { accounts, migrationReady } = await getCalendlyAccounts(user.id);
  const configured = Boolean(calendlyOAuthConfig());
  const message = typeof status === "string" && Object.hasOwn(messages, status) ? messages[status] : null;

  return <div className="studio-content">
    <Link className="back-link" href="/studio/assessments"><ArrowLeft size={16} />All assessments</Link>
    <StudioHeading title="Calendly connections" description="Connect a Calendly account once and use its events in any assessment." />
    {message && <p className="notice" role="status">{message}</p>}
    {migrationReady && configured ? <form method="post" action="/api/calendly/oauth/start">
      <Button type="submit"><CalendarDays size={18} />{accounts.length ? "Connect a Calendly account" : "Connect Calendly"}</Button>
    </form> : <p className="notice">{migrationReady ? "The BundleKit administrator must configure Calendly OAuth before you can connect."
      : "Apply the Calendly OAuth migration in Supabase to enable account connections."}</p>}
    {accounts.map((account) => <section key={account.id} className="studio-panel form-stack">
      <div className="studio-panel-header"><h2>{account.name}</h2><p>{account.tracking ? "Booking tracking is active." : "Finish setup to track bookings."}</p></div>
      {account.events.length ? <p className="assessment-help">{account.events.length} available {account.events.length === 1 ? "event type" : "event types"}</p>
        : account.tracking && <p className="assessment-help">Create an active event in Calendly, then refresh events.</p>}
      <CalendlyAccountActions id={account.id} tracking={account.tracking} configured={configured} />
    </section>)}
    {accounts.length > 0 && <p className="assessment-help">Disconnecting an account pauses booking tracking for assessments using it.</p>}
  </div>;
}
