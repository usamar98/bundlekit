import { NextResponse } from "next/server";
import { settings } from "@/lib/config";
import { authClient } from "@/server/auth";
import { db } from "@/server/db";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const token_hash = params.get("token_hash");
  const type = params.get("type");
  if (token_hash && (type === "email" || type === "recovery")) {
    const { data, error } = await (await authClient()).auth.verifyOtp({ token_hash, type });
    if (!error && data.user) {
      if (type === "email") await db().from("audit_logs").upsert({
        user_id: data.user.id, event: "signup_completed", dedupe_key: "signup:" + data.user.id,
      }, { onConflict: "dedupe_key", ignoreDuplicates: true });
      return NextResponse.redirect(new URL(type === "recovery" ? "/studio/account" : "/studio", settings.appUrl));
    }
  }
  return NextResponse.redirect(new URL("/login?message=expired", settings.appUrl));
}
