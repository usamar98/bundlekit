import { z } from "zod";
import { uuid } from "@/lib/schemas";
import { calendlyEventUri, calendlyUser, parseAssessmentBookingEvent, verifyCalendlySignature } from "@/server/assessment-calendar";
import { db, rpc, verifyData } from "@/server/db";

const webhookMetadata = z.object({
  created_by: calendlyUser.nullish(),
  payload: z.object({ scheduled_event: z.object({ event_type: calendlyEventUri.nullish() }).nullish() }),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const connection = uuid.safeParse((await params).id);
  if (!connection.success) return new Response(null, { status: 404 });
  const signature = request.headers.get("calendly-webhook-signature");
  if (!signature) return new Response(null, { status: 401 });
  if (Number(request.headers.get("content-length")) > 128_000) return new Response(null, { status: 413 });
  const signingKey = process.env.CALENDLY_OAUTH_WEBHOOK_SIGNING_KEY?.trim();
  if (!signingKey) return new Response(null, { status: 503 });

  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 128_000) return new Response(null, { status: 413 });
    if (!verifyCalendlySignature(signature, raw, signingKey)) return new Response(null, { status: 401 });

    let value: unknown;
    try { value = JSON.parse(raw); }
    catch { return new Response(null, { status: 400 }); }

    const account = verifyData(await db().from("calendly_connections").select("calendly_user, disconnected_at")
      .eq("id", connection.data).maybeSingle<{ calendly_user: string; disconnected_at: string | null }>());
    if (!account || account.disconnected_at) return new Response(null, { status: 410 });
    const booking = parseAssessmentBookingEvent(value);
    const metadata = webhookMetadata.safeParse(value);
    if (!booking || !metadata.success) return new Response(null, { status: 204 });
    const { created_by, payload } = metadata.data;
    if (created_by && created_by !== account.calendly_user) return new Response(null, { status: 401 });

    await rpc("bk_record_calendly_oauth_booking", { ...booking, p_connection: connection.data,
      p_event_type: payload.scheduled_event?.event_type ?? null });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[calendly] Booking could not be saved", error instanceof Error ? error.name : "UnknownError");
    return new Response(null, { status: 500 });
  }
}
