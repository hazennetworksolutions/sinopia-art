"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Engine } from "@/chain/schemas";
import { safeSvgUri, svgToDataUri } from "@/chain/sanitize";
import { chain } from "@/config/chain";
import { useEngines, useRenderPairs } from "@/data/hooks";
import { localSampleSvg } from "@/engines/localArt";
import { showcaseSeeds } from "@/engines/showcase";
import { Address } from "../Address";
import { EngineStatus } from "../Badges";
import { SafeText } from "../SafeText";
import { EmptyState, ErrorState, Skeleton } from "../states";

/** Cards shown before "Show all": the hero's engines lead the list. */
const FIRST_CARDS = 6;

/** Fixed seeds, so every visitor sees the same sample: the engine's first curated seed, else this one. */
const SAMPLE_SEED = "5db3c337332e873528186a344750ebca602f7fcfe8e47ab77074ad84d9241e2d";
const sampleSeedOf = (engineID: string) => showcaseSeeds(engineID.split("/").pop()!)[0] ?? SAMPLE_SEED;

/**
 * Engines shown on the home page: the platform's own generative engines that
 * still take new collections, and other authors' engines once reviewed. The
 * upload engine is not generative art. The hero's engines come first. Every
 * registered engine stays in the Studio.
 */
export function homeEngines(engines: readonly Engine[]): Engine[] {
  const own = (e: Engine) => e.id.startsWith(`${chain.namespace}/engines/`);
  // The hero's engines lead, in the hero's order; the rest keep the chain's order (stable sort).
  const rank = (e: Engine) => {
    const i = chain.heroEngines.indexOf(e.id.split("/").pop()!);
    return own(e) && i >= 0 ? i : chain.heroEngines.length;
  };
  return engines
    .filter((e) => e.status !== "deprecated" && e.status !== "superseded" && e.id !== chain.uploadEngine)
    .filter((e) => own(e) || e.status === "reviewed")
    .sort((a, b) => Number(own(b)) - Number(own(a)) || rank(a) - rank(b));
}

/** The engine's sample: this site's copy when it has one, else the chain's RenderWith. */
function EngineArt({ engine }: { engine: Engine }) {
  const seed = sampleSeedOf(engine.id);
  const local = useMemo(() => {
    try {
      const svg = localSampleSvg(engine.id, "", seed, engine.manifest.maxSVGBytes);
      return svg === null ? null : svgToDataUri(svg);
    } catch {
      return null;
    }
  }, [engine.id, engine.manifest.maxSVGBytes, seed]);
  const [remote] = useRenderPairs([{ engineID: engine.id, seed }], "", local === null);
  const uri = local ?? (remote?.data !== undefined ? safeSvgUri(remote.data) : null);
  return (
    <div className="art-frame relative" role="img" aria-label={`Sample artwork from the ${engine.manifest.name} engine`}>
      {uri ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URI
        <img src={uri} alt="" className="absolute inset-0 h-full w-full" />
      ) : remote?.isError ? (
        <div className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-muted">The chain could not render a sample right now.</div>
      ) : (
        <Skeleton className="absolute inset-0" />
      )}
    </div>
  );
}

function EngineCard({ engine: e }: { engine: Engine }) {
  const studio = `/studio/?engine=${encodeURIComponent(e.id)}`;
  return (
    <li className="panel flex flex-col overflow-hidden">
      <Link href={studio} aria-label={`Open ${e.manifest.name} in the Studio`} className="block">
        <EngineArt engine={e} />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">
            <SafeText value={e.manifest.name} />
          </span>
          <span className="font-mono text-xs text-muted">v{e.manifest.version}</span>
          <EngineStatus engine={e} />
        </div>
        <p className="line-clamp-2 text-sm text-ink-2">
          <SafeText value={e.manifest.description} />
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-sm text-ink-2">
          <Address address={e.manifest.author} />
          <span className="font-mono text-xs" title="Engine author fee on sales of other creators' collections">
            {e.effectiveFeeBps / 100}% fee
          </span>
          {e.collections !== undefined && <span className="font-mono text-xs">{e.collections} coll.</span>}
          <Link href={studio} className="btn btn-ghost btn-sm ml-auto">
            Try in Studio
          </Link>
        </div>
      </div>
    </li>
  );
}

export function EnginesSection() {
  const { data, error, refetch, isPending } = useEngines();
  const engines = useMemo(() => homeEngines(data ?? []), [data]);
  const [all, setAll] = useState(false);
  const shown = all ? engines : engines.slice(0, FIRST_CARDS);
  return (
    <section aria-labelledby="engines" className="wrap py-12 md:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Engines</p>
          <h2 id="engines" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Generative engines
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-2">
            One piece from each, drawn on chain from its seed.
          </p>
        </div>
        <Link href="/studio/" className="link text-sm">
          All engines in the Studio
        </Link>
      </div>
      <div className="mt-8">
        {isPending ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="aspect-square" />
            ))}
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : engines.length === 0 ? (
          <EmptyState title="No engines yet">Engines appear here once an artist registers one.</EmptyState>
        ) : (
          <div className="flex flex-col items-center gap-6">
            <ul className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((e) => (
                <EngineCard key={e.id} engine={e} />
              ))}
            </ul>
            {engines.length > FIRST_CARDS && (
              <button type="button" className="btn btn-ghost" onClick={() => setAll(!all)} aria-expanded={all}>
                {all ? "Show fewer" : `Show all ${engines.length} engines`}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
