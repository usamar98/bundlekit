import type { MetadataRoute } from "next";
import { settings } from "@/lib/config";
import { examples } from "@/lib/example-campaigns";
import { publicPageIds } from "@/lib/public-pages";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", ...publicPageIds.filter((id) => id !== "digital-product-bundle" || settings.bundleEnabled).map((id) => "/" + id), ...examples.map(({ id }) => "/examples/" + id)];
  return paths.map((path) => ({ url: new URL(path, settings.appUrl).toString() }));
}
