import type { MetadataRoute } from "next";
import { sitemapUrls } from "@/config/seo";

// Static export: written once at build as out/sitemap.xml.
export const dynamic = "force-static";

// Only the static routes. Collection and token pages are one HTML file each,
// filled from the query string in the browser, so they are not listed.
export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapUrls().map((url) => ({ url }));
}
