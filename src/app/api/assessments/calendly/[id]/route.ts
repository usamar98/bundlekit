import { uuid } from "@/lib/schemas";
import { parseAssessmentBookingEvent, verifyCalendlySignature } from "@/server/assessment-calendar";
import { db, rpc, verifyData } from "@/server/db";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const assessment = uuid.safeParse((await params).id);
  if (!assessment.success) return new Response(null, { status: 404 });
  const signature = request.headers.get("calendly-webhook-signature");
  if (!signature) return new Response(null, { status: 401 });
  if (Number(request.headers.get("content-length")) > 128_000) return new Response(null, { status: 413 });

  try {
    const calendar = verifyData(await db().from("lead_assessment_calendars").select("signing_key")
      .eq("assessment_id", assessment.data).maybeSingle<{ signing_key: string }>());
    if (!calendar) return new Response(null, { status: 404 });

    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > 128_000) return new Response(null, { status: 413 });
    if (!verifyCalendlySignature(signature, raw, calendar.signing_key)) return new Response(null, { status: 401 });

    let value: unknown;
    try { value = JSON.parse(raw); }
    catch { return new Response(null, { status: 400 }); }
    const booking = parseAssessmentBookingEvent(value);
    if (booking) await rpc("bk_record_assessment_booking", { p_assessment: assessment.data, ...booking });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[assessment] Calendly booking could not be saved", error instanceof Error ? error.name : "UnknownError");
    return new Response(null, { status: 500 });
  }
}
