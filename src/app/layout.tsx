import type { Metadata } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/dm-sans/800.css";
import "@fontsource/instrument-serif/400.css";
import { settings } from "@/lib/config";
import { homeSeo } from "@/lib/marketing-media";
import { TrackingConsent } from "@/components/tracking";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(settings.appUrl),
  title: { default: homeSeo.title, template: "%s | BundleKit AI" },
  description: homeSeo.description,
  openGraph: { type: "website", siteName: "BundleKit AI" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><a href="#main-content" className="skip-link">Skip to content</a>{children}<TrackingConsent /></body></html>;
}
