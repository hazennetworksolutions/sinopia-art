import Link from "next/link";
import { BRAND } from "@/config/brand";
import { HeroGrid } from "./HeroGrid";

export function Hero() {
  return (
    // Mobile order: headline, artworks, then the text and buttons, so the art shows without scrolling.
    // Desktop: text on the left (two rows), artworks on the right spanning both.
    <section className="wrap grid grid-cols-1 items-center gap-x-16 gap-y-8 py-12 md:py-20 lg:grid-cols-[1.05fr_minmax(0,1fr)] lg:gap-y-6">
      <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1 lg:self-end">
        <p className="eyebrow">Art as code · Gno.land</p>
        <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          The chain draws every piece. <span className="text-accent">You can check its work.</span>
        </h1>
      </div>
      <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <HeroGrid />
      </div>
      <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-2 lg:self-start">
        <p className="max-w-xl text-lg text-ink-2">
          Collect art drawn on chain by our engines, or launch a collection from your own artworks or an engine you write. Every piece on {BRAND.name} can be checked against the chain.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/mint/" className="btn btn-primary">
            Enter the live drop
          </Link>
          <Link href="/studio/" className="btn btn-ghost">
            Open the Studio
          </Link>
        </div>
        <Link href="/try/" className="link self-start text-sm">
          No wallet? Check the chain&apos;s work in 30 seconds →
        </Link>
      </div>
    </section>
  );
}
