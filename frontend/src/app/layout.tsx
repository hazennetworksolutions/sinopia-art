import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { MockBanner } from "@/components/MockBanner";
import { RevealReminder } from "@/components/create/CreatorReveal";
import { Providers } from "@/components/Providers";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { BRAND } from "@/config/brand";
import { chain } from "@/config/chain";
import { siteJsonLd } from "@/config/seo";
import "./globals.css";

const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jbmono", display: "swap" });

export const metadata: Metadata = {
  title: { default: `${BRAND.name} — ${BRAND.tagline}`, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
  metadataBase: new URL(BRAND.siteUrl),
  // a test network's site (profile searchIndex false) stays out of search results
  ...(chain.searchIndex ? {} : { robots: { index: false, follow: true } }),
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  // Defaults only: every route sets its own canonical, Open Graph and Twitter card (src/config/seo.ts).
  // No canonical here, or collection/token pages would inherit the home page's.
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    locale: "en_US",
    title: `${BRAND.name} — ${BRAND.tagline}`,
    description: BRAND.description,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${BRAND.name}: generative art, computed on Gno.land` }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

// "<" escaped as well, so the JSON can never close the script element whatever the renderer does.
const jsonLd = JSON.stringify(siteJsonLd()).replace(/</g, "\\u003c");

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0d10" },
    { media: "(prefers-color-scheme: light)", color: "#f4f1ea" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${grotesk.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Must run before paint to avoid a theme flash; external file keeps the CSP free of 'unsafe-inline'. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/theme-init.js" />
        {/* Structured data, never executed. A text child, not dangerouslySetInnerHTML: React writes script
            text unescaped (only "</script" is neutralised). scripts/csp.mjs hashes it like any inline script; harmless. */}
        <script type="application/ld+json">{jsonLd}</script>
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-panel focus:px-4 focus:py-2">
          Skip to content
        </a>
        <Providers>
          <MockBanner />
          <SiteHeader />
          <RevealReminder />
          <main id="main">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
