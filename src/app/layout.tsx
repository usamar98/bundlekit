import type { Metadata } from "next";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/dm-sans/700.css";
import "@fontsource/dm-sans/800.css";
import "@fontsource/instrument-serif/400.css";
import { settings } from "@/lib/config";
import { TrackingConsent } from "@/components/tracking";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(settings.appUrl),
  title: { default: "BundleKit AI — Lead Magnet Campaign Studio", template: "%s | BundleKit AI" },
  description: "Create a branded lead magnet, workbook, checklist, landing page copy, email sequence, and promotional assets from one business input.",
  openGraph: { type: "website", siteName: "BundleKit AI" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><a href="#main-content" className="skip-link">Skip to content</a>{children}<TrackingConsent /></body></html>;
}
