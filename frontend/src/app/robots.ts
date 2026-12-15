import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { chain } from "@/config/chain";

// Static export: written once at build as out/robots.txt, for the profile's own origin.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  // Crawling stays allowed everywhere so crawlers can read the pages' noindex on a test network.
  return chain.searchIndex
    ? { rules: { userAgent: "*", allow: "/" }, sitemap: `${BRAND.siteUrl}/sitemap.xml` }
    : { rules: { userAgent: "*", allow: "/" } };
}
