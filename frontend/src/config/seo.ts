import type { Metadata } from "next";
import { chain } from "./chain";
import { BRAND } from "./brand";

/**
 * Search and link-preview metadata for the static routes.
 *
 * Every route is one static HTML file; collection and token pages read their
 * subject from the query string in the browser, so there are no per-collection
 * URLs to list or to canonicalise here.
 */

/** Absolute URL on the canonical origin, with the trailing slash the site is served with. */
export function absoluteUrl(path: string): string {
  if (!path.startsWith("/")) throw new Error(`path must start with "/": ${path}`);
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  return new URL(withSlash, BRAND.siteUrl).toString();
}

const OG_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: `${BRAND.name}: generative art, computed on Gno.land` } as const;

export type PageSeo = {
  /** Route path as served (leading and trailing slash). */
  path: string;
  /** Short title; the layout template appends " · Sinopia". Omit for the home page. */
  title?: string;
  description: string;
  /**
   * false: the URL is the same empty shell for every query string (collection,
   * token), so it gets no canonical and is not listed in the sitemap.
   */
  canonical?: boolean;
  /** false: kept out of search results (noindex) and the sitemap. */
  index?: boolean;
};

export const PAGES = {
  home: { path: "/", description: BRAND.description },
  explore: {
    path: "/explore/",
    title: "Explore collections",
    description: "Browse every Sinopia collection: live drops, upcoming launches and sold-out sets, each drawn on chain by its generative engine.",
  },
  mint: {
    path: "/mint/",
    title: "Mint",
    description: "Mint from the live Sinopia drop. Seeds come from a commit–reveal no single party can steer, and every token can be recomputed from the chain.",
  },
  studio: {
    path: "/studio/",
    title: "Studio",
    description: "Explore the registered generative engines: change parameters, see trait odds and preview outputs before an engine becomes a collection.",
  },
  try: {
    path: "/try/",
    title: "Try without a wallet",
    description: "Pick an engine, draw a seed and watch a Gno.land node draw the same artwork as this page, byte for byte. No wallet needed.",
  },
  studioWrite: {
    path: "/studio/write/",
    title: "Write an engine",
    description: "How to publish generative art as a Gno engine on Sinopia: the interface, the rules core checks, gas budgets and an SVG checker.",
  },
  create: {
    path: "/create/",
    title: "Create a collection",
    description: "Launch a generative collection on Sinopia: pick an engine, set supply, price and phases, then sell through a commit–reveal launch.",
  },
  collection: {
    path: "/collection/",
    title: "Collection",
    description: "A Sinopia collection: its engine, supply, sale phases, provenance and every token minted so far, read from the chain.",
    canonical: false,
  },
  token: {
    path: "/token/",
    title: "Token",
    description: "A Sinopia token: the artwork recomputed from its on-chain seed, its traits, holding history and provenance.",
    canonical: false,
  },
  me: {
    path: "/me/",
    title: "Profile",
    description: "Your Sinopia tokens and the collections you created, read from the chain for the connected wallet.",
    index: false,
  },
} as const satisfies Record<string, PageSeo>;

/** Metadata for one route: title, description, canonical, Open Graph and Twitter card. */
export function pageMetadata(page: PageSeo): Metadata {
  const url = absoluteUrl(page.path);
  const fullTitle = page.title ? `${page.title} · ${BRAND.name}` : `${BRAND.name} — ${BRAND.tagline}`;
  const listed = page.canonical !== false;
  return {
    ...(page.title ? { title: page.title } : {}),
    description: page.description,
    ...(listed ? { alternates: { canonical: url } } : {}),
    ...(page.index === false || !chain.searchIndex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "website",
      siteName: BRAND.name,
      locale: "en_US",
      title: fullTitle,
      description: page.description,
      ...(listed ? { url } : {}),
      images: [OG_IMAGE],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description: page.description, images: [OG_IMAGE.url] },
  };
}

/** Canonical URLs for the sitemap: indexable routes that have a canonical. */
export function sitemapUrls(): string[] {
  if (!chain.searchIndex) return [];
  return Object.values(PAGES as Record<string, PageSeo>)
    .filter((p) => p.canonical !== false && p.index !== false)
    .map((p) => absoluteUrl(p.path));
}

/** schema.org WebSite + Organization for the root layout. */
export function siteJsonLd(): Record<string, unknown> {
  const home = absoluteUrl("/");
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${home}#website`, name: BRAND.name, url: home, description: BRAND.description, publisher: { "@id": `${home}#organization` } },
      { "@type": "Organization", "@id": `${home}#organization`, name: BRAND.name, url: home, logo: new URL("/icon-512.png", BRAND.siteUrl).toString() },
    ],
  };
}
