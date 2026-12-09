import type { MetadataRoute } from "next";
import { settings } from "@/lib/config";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/studio/", "/api/", "/auth/"] }, sitemap: new URL("/sitemap.xml", settings.appUrl).toString() };
}
