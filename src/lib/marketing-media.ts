import { settings } from "./config";

export const homeSeo = {
  title: "Lead Qualification Software for Agencies | BundleKit AI",
  description: "Build branded lead magnets, score prospects with an assessment, follow up in a built-in CRM, and track confirmed Calendly bookings by campaign.",
  image: "/media/bundlekit-share.jpg",
};

export const productWalkthrough = {
  title: "BundleKit product walkthrough",
  description: "Follow a sample lead through a scored assessment, the Leads workspace, and the campaign report that tracks confirmed bookings.",
  url: "/media/bundlekit-overview.mp4",
  poster: "/media/bundlekit-overview-poster.webp",
  captions: "/media/bundlekit-overview.vtt",
  page: "/watch",
  uploadDate: "2026-12-11",
  durationSeconds: 24,
};

export function publicUrl(path: string) {
  return new URL(path, settings.appUrl).href;
}
