import { recordResendEvent, resendSigningKey, verifyResendWebhook } from "@/server/lead-email";

const maxPayloadBytes = 64_000;

export async function POST(request: Request) {
  if (!request.headers.get("svix-signature")) return new Response(null, { status: 401 });
  if (Number(request.headers.get("content-length")) > maxPayloadBytes) return new Response(null, { status: 413 });
  const key = resendSigningKey();
  if (!key) return new Response(null, { status: 503 });

  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > maxPayloadBytes) return new Response(null, { status: 413 });
    if (!verifyResendWebhook(body, request.headers, key)) return new Response(null, { status: 401 });

    let event: unknown;
    try { event = JSON.parse(body); }
    catch { return new Response(null, { status: 400 }); }

    await recordResendEvent(event);
    return new Response(null, { status: 200 });
  } catch (error) {
    console.error("[lead-email] Delivery event could not be saved", error instanceof Error ? error.name : "UnknownError");
    return new Response(null, { status: 500 });
  }
}
