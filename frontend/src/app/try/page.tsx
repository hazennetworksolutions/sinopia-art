import type { Metadata } from "next";
import { TryView } from "@/components/try/TryView";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.try);

export default function TryPage() {
  return (
    <div className="wrap flex flex-col gap-8 py-10 md:py-14">
      <header className="flex max-w-3xl flex-col gap-3">
        <p className="eyebrow">No wallet needed · 30 seconds</p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Check the chain&apos;s work yourself</h1>
        <p className="text-ink-2">
          Pick an engine and draw a seed. This page draws the artwork with its own copy of the engine, a Gno.land node draws the
          same seed with the engine on chain, and the two are compared byte for byte.
        </p>
      </header>
      <TryView />
    </div>
  );
}
