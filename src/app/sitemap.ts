import type { MetadataRoute } from "next";
import { settings } from "@/lib/config";
import { examples } from "@/lib/example-campaigns";
import { productWalkthrough, publicUrl } from "@/lib/marketing-media";
import { publicPageIds } from "@/lib/public-pages";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", "/demo", ...publicPageIds.filter((id) => id !== "digital-product-bundle" || settings.bundleEnabled).map((id) => "/" + id), ...examples.map(({ id }) => "/examples/" + id)];
  const video = productWalkthrough;
  return [
    ...paths.map((path) => ({ url: publicUrl(path) })),
    { url: publicUrl(video.page), videos: [{ title: video.title, description: video.description,
      thumbnail_loc: publicUrl(video.poster), content_loc: publicUrl(video.url), duration: video.durationSeconds, publication_date: video.uploadDate }] },
  ];
}
