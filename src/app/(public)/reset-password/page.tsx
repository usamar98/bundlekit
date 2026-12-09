import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";

export const metadata: Metadata = { title: "Reset password", robots: { index: false, follow: false } };
export default function Page({ searchParams }: { searchParams: Promise<{ next?: string; message?: string }> }) {
  return <AuthPage mode="reset" searchParams={searchParams} />;
}
