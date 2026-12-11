import type { Metadata } from "next";
import { MarketingHome } from "@/components/marketing-home";
import { planIds, plans } from "@/lib/catalog";
import { homeSeo, publicUrl } from "@/lib/marketing-media";

const shareImage = { url: homeSeo.image, width: 1200, height: 630, alt: "BundleKit AI lead qualification and confirmed booking tracking" };

export const metadata: Metadata = {
  title: { absolute: homeSeo.title }, description: homeSeo.description, alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "BundleKit AI", title: homeSeo.title, description: homeSeo.description, images: [shareImage] },
  twitter: { card: "summary_large_image", title: homeSeo.title, description: homeSeo.description, images: [shareImage] },
};

export default function Home() {
  const organisation = publicUrl("/#organization");
  const website = publicUrl("/#website");
  const application = publicUrl("/#application");
  const structured = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": organisation, name: "BundleKit AI", url: publicUrl("/"), logo: publicUrl("/icon.svg") },
      { "@type": "WebSite", "@id": website, name: "BundleKit AI", url: publicUrl("/"), publisher: { "@id": organisation } },
      { "@type": "WebPage", "@id": publicUrl("/#home"), url: publicUrl("/"), name: homeSeo.title,
        description: homeSeo.description, isPartOf: { "@id": website }, mainEntity: { "@id": application } },
      { "@type": "SoftwareApplication", "@id": application, name: "BundleKit AI", url: publicUrl("/"), description: homeSeo.description,
        applicationCategory: "BusinessApplication", operatingSystem: "Web", publisher: { "@id": organisation },
        featureList: ["Branded lead magnet campaign studio", "Scored lead assessments", "Lead CRM and follow-up email", "Calendly booking confirmation", "Campaign reports"],
        offers: planIds.map((id) => ({ "@type": "Offer", name: `${plans[id].name} campaign credits`, price: plans[id].cents / 100,
          priceCurrency: "USD", url: publicUrl("/pricing") })) },
    ],
  };
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replaceAll("<", "\\u003c") }} /><MarketingHome /></>;
}
