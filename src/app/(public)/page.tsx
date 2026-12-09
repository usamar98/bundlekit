import type { Metadata } from "next";
import { Homepage } from "@/components/marketing";
import { settings } from "@/lib/config";
import { planIds, plans } from "@/lib/catalog";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Home() {
  const structured = {
    "@context": "https://schema.org", "@type": "SoftwareApplication", name: "BundleKit AI",
    url: settings.appUrl, applicationCategory: "BusinessApplication", operatingSystem: "Web",
    offers: planIds.map((id) => ({ "@type": "Offer", name: plans[id].name, price: plans[id].cents / 100, priceCurrency: "USD", url: new URL("/pricing", settings.appUrl).toString() })),
  };
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replaceAll("<", "\\u003c") }} /><Homepage /></>;
}
