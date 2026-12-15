import { BRAND } from "@/config/brand";
import { chain } from "@/config/chain";

// Static export: written once at build as out/robots.txt, for the profile's own origin.
// Written by hand (not MetadataRoute.Robots) to keep the conventional "User-agent" spelling
// that the release check looks for.
export const dynamic = "force-static";

export function robotsTxt(): string {
  // Crawling stays allowed everywhere so crawlers can read the pages' noindex on a test network.
  const lines = ["User-agent: *", "Allow: /"];
  if (chain.searchIndex) lines.push("", `Sitemap: ${BRAND.siteUrl}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}

export function GET(): Response {
  return new Response(robotsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
