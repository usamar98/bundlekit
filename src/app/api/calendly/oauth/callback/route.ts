import { NextResponse, type NextRequest } from "next/server";
import { currentAccount } from "@/server/auth";
import { CalendlyBookingAccessError } from "@/server/assessment-calendar";
import { authorizeCalendlyAccount } from "@/server/calendly-connections";
import { calendlyOAuthConfig, calendlyOAuthCookie, calendlyOAuthCookiePath, calendlyOAuthVerifier,
  calendlySettingsPath, exchangeCalendlyCode } from "@/server/calendly-oauth";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const config = calendlyOAuthConfig();
  const params = request.nextUrl.searchParams;
  function finish(status: "setup" | "retry" | "denied" | "connected" | "booking-access") {
    const settings = new URL(calendlySettingsPath, origin);
    settings.searchParams.set("status", status);
    const response = NextResponse.redirect(settings, 303);
    response.cookies.set(calendlyOAuthCookie, "", { path: calendlyOAuthCookiePath, httpOnly: true,
      secure: request.nextUrl.protocol === "https:", sameSite: "lax", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  if (!config || config.origin !== origin) return finish("setup");
  try {
    const account = await currentAccount();
    if (!account) return finish("retry");
    const verifier = calendlyOAuthVerifier(request.cookies.get(calendlyOAuthCookie)?.value, params.get("state"), account.user.id, config);
    if (!verifier) return finish("retry");
    if (params.has("error")) return finish(params.get("error") === "access_denied" ? "denied" : "retry");
    const code = params.get("code");
    if (!code || code.length > 2048) return finish("retry");
    const tokens = await exchangeCalendlyCode(config, code, verifier);
    await authorizeCalendlyAccount(account.user.id, tokens, config);
    return finish("connected");
  } catch (error) {
    if (error instanceof CalendlyBookingAccessError) return finish("booking-access");
    console.error("[calendly] Could not complete OAuth", error instanceof Error ? error.name : "UnknownError");
    return finish("retry");
  }
}
