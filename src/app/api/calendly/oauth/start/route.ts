import { NextResponse, type NextRequest } from "next/server";
import { currentAccount } from "@/server/auth";
import { getCalendlyAccounts } from "@/server/calendly-connections";
import {
  calendlyOAuthConfig, calendlyOAuthCookie, calendlyOAuthCookiePath, calendlySettingsPath, calendlyStateMaxAge, startCalendlyOAuth,
} from "@/server/calendly-oauth";

export async function POST(request: NextRequest) {
  const config = calendlyOAuthConfig();
  const origin = request.nextUrl.origin;
  if (request.headers.get("origin") !== origin || (config && config.origin !== origin)) {
    return new Response("Open the main BundleKit domain to connect Calendly.", { status: 403 });
  }

  const account = await currentAccount();
  if (!account) return NextResponse.redirect(new URL(`/login?next=${calendlySettingsPath}`, origin), 303);
  const settings = new URL(calendlySettingsPath, origin);
  try {
    if (!config || !(await getCalendlyAccounts(account.user.id)).migrationReady) {
      settings.searchParams.set("status", "setup");
      return NextResponse.redirect(settings, 303);
    }
    const { authorize, cookie } = startCalendlyOAuth(account.user.id, config);
    const response = NextResponse.redirect(authorize, 303);
    response.cookies.set(calendlyOAuthCookie, cookie, { path: calendlyOAuthCookiePath, httpOnly: true,
      secure: config.origin.startsWith("https:"), sameSite: "lax", maxAge: calendlyStateMaxAge });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    console.error("[calendly] Could not start OAuth", error instanceof Error ? error.name : "UnknownError");
    settings.searchParams.set("status", "retry");
    return NextResponse.redirect(settings, 303);
  }
}
