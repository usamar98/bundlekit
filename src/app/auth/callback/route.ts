import { NextResponse } from "next/server";
import { settings } from "@/lib/config";
import { authClient, nextPath } from "@/server/auth";
import { db } from "@/server/db";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (code) {
    const { data, error } = await (await authClient()).auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      if (params.get("next") !== "/studio/account") await db().from("audit_logs").upsert({
        user_id: data.user.id, event: "signup_completed", dedupe_key: "signup:" + data.user.id,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true });
      return NextResponse.redirect(new URL(nextPath(params.get("next")), settings.appUrl));
    }
  }
  return NextResponse.redirect(new URL("/login?message=expired", settings.appUrl));
}
