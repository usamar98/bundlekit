import { z } from "zod";
import { UserError } from "./db";

export type Result<T = null> = { ok: true; value: T } | { ok: false; error: string };

export async function perform<T>(callback: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await callback() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Check the fields and try again." };
    console.error("[bundlekit] Action failed", error instanceof Error ? error.name : "UnknownError");
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
