import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { robotsTxt } from "@/app/robots.txt/route";
import sitemap from "@/app/sitemap";
import { BRAND } from "./brand";
import { PAGES, type PageSeo, absoluteUrl, pageMetadata, siteJsonLd, sitemapUrls } from "./seo";

const ORIGIN = "https://testnet.sinopia.land";
const APP = path.resolve(import.meta.dirname, "..", "app");

/** Served route paths of every page.tsx under src/app ("/", "/studio/write/", ...). */
function appRoutes(dir = APP, prefix = "/"): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return appRoutes(p, `${prefix}${name}/`);
    return name === "page.tsx" ? [prefix] : [];
  });
}

describe("seo", () => {
  it("uses the canonical origin", () => {
    expect(BRAND.siteUrl).toBe(ORIGIN);
    expect(absoluteUrl("/")).toBe(`${ORIGIN}/`);
    expect(absoluteUrl("/studio/write")).toBe(`${ORIGIN}/studio/write/`);
  });

  it("covers every route under src/app", () => {
    const pages = Object.values(PAGES as Record<string, PageSeo>).map((p) => p.path);
    expect(new Set(pages)).toEqual(new Set(appRoutes()));
  });

  it("every route imports its entry from PAGES", () => {
    for (const route of appRoutes()) {
      const src = readFileSync(path.join(APP, route, "page.tsx"), "utf8");
      expect(src, route).toMatch(/pageMetadata\(PAGES\.\w+\)/);
    }
  });

  it("titles and descriptions are unique and short", () => {
    const all = Object.values(PAGES as Record<string, PageSeo>);
    expect(new Set(all.map((p) => p.description)).size).toBe(all.length);
    expect(new Set(all.map((p) => p.title ?? "")).size).toBe(all.length);
    for (const p of all) {
      expect(p.description.length, p.path).toBeLessThanOrEqual(160);
      expect(p.description, p.path).not.toMatch(/provably fair/i);
    }
  });

  it("canonical is absolute with a trailing slash, and absent on query-string pages", () => {
    expect(pageMetadata(PAGES.home).alternates?.canonical).toBe(`${ORIGIN}/`);
    expect(pageMetadata(PAGES.studioWrite).alternates?.canonical).toBe(`${ORIGIN}/studio/write/`);
    expect(pageMetadata(PAGES.collection).alternates).toBeUndefined();
    expect(pageMetadata(PAGES.token).alternates).toBeUndefined();
    expect(pageMetadata(PAGES.me).robots).toEqual({ index: false, follow: true });
    expect(pageMetadata(PAGES.explore).robots).toBeUndefined();
    const og = pageMetadata(PAGES.explore).openGraph as { url?: string; images?: { url: string }[] };
    expect(og.url).toBe(`${ORIGIN}/explore/`);
    expect(og.images?.[0]?.url).toBe("/og.png");
  });

  it("sitemap lists the indexable static routes only", () => {
    expect(sitemapUrls()).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/explore/`,
      `${ORIGIN}/mint/`,
      `${ORIGIN}/studio/`,
      `${ORIGIN}/try/`,
      `${ORIGIN}/studio/write/`,
      `${ORIGIN}/create/`,
    ]);
    expect(sitemap().map((e) => e.url)).toEqual(sitemapUrls());
  });

  it("JSON-LD names the site and organisation", () => {
    const graph = siteJsonLd()["@graph"] as { "@type": string; name: string; url: string }[];
    expect(graph.map((n) => n["@type"])).toEqual(["WebSite", "Organization"]);
    for (const n of graph) expect(n).toMatchObject({ name: "Sinopia", url: `${ORIGIN}/` });
  });
  it("robots.txt allows crawling and names this site's sitemap", () => {
    expect(robotsTxt()).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  });
});
