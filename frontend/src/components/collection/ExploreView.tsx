"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { endedEmpty, isTestCollection } from "@/chain/drops";
import type { Collection, CollectionState } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { useArtPrefetch } from "@/data/art";
import { useCollections } from "@/data/hooks";
import { EmptyState, ErrorBoundary, ErrorState, Skeleton } from "../states";
import { svgToDataUri } from "@/chain/sanitize";
import { ENGINE_TWINS, platformEngineId } from "@/engines/bundled";
import { showcaseSeeds } from "@/engines/showcase";
import { CollectionCard } from "./CollectionCard";

// Live sales first, then upcoming, revealing, revealed, sales that ended with
// nothing minted; newest first within each.
const STATE_ORDER: Record<CollectionState, number> = { minting: 0, scheduled: 1, revealing: 2, closed: 3, final: 4, draft: 6 };
const rank = (c: Collection) => (endedEmpty(c) ? 5 : STATE_ORDER[c.state]);
const byStateThenNewest = (a: Collection, b: Collection) => rank(a) - rank(b) || Number(b.id) - Number(a.id);

const FILTERS: { id: "all" | CollectionState; label: string }[] = [
  { id: "all", label: "All" },
  { id: "minting", label: "Minting" },
  { id: "scheduled", label: "Upcoming" },
  { id: "revealing", label: "Revealing" },
  { id: "final", label: "Revealed" },
];

/** Below this many collections Explore also invites visitors to start one. */
const FEW = 3;

/** Three of the platform's engines, drawn here by this site's copies from their curated seeds. */
function inviteArt(): { name: string; uri: string }[] {
  const out: { name: string; uri: string }[] = [];
  for (const name of chain.heroEngines) {
    const twin = ENGINE_TWINS[platformEngineId(name)];
    const seed = showcaseSeeds(name)[0];
    if (!twin || !seed) continue;
    try {
      out.push({ name, uri: svgToDataUri(twin.render(seed, "")) });
    } catch {
      // A copy that refuses its own default params is simply left out.
    }
    if (out.length === 3) break;
  }
  return out;
}

/** Shown while the chain holds only a handful of collections: what visitors can do next. */
function Invite() {
  const [art] = useState(inviteArt);
  return (
    <section aria-labelledby="explore-invite" className="panel mt-10 grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex flex-col gap-3">
        <h2 id="explore-invite" className="text-xl font-semibold">
          Early days on {chain.label}
        </h2>
        <p className="max-w-xl text-sm text-ink-2">
          Only a few collections exist yet. Try an engine in the Studio, then launch your own.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/studio/" className="btn btn-primary btn-sm">
            Explore the engines
          </Link>
          <Link href="/create/" className="btn btn-ghost btn-sm">
            Launch a collection
          </Link>
        </div>
      </div>
      {art.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {art.map((a) => (
            <Link key={a.name} href={`/studio/?engine=${encodeURIComponent(platformEngineId(a.name))}`} className="art-frame relative block w-24 sm:w-28" aria-label={`Open ${a.name} in the Studio`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- data URI */}
              <img src={a.uri} alt="" className="absolute inset-0 h-full w-full" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function ExploreView() {
  const { data, error, refetch, isPending } = useCollections();
  // The registry record local covers depend on loads alongside the list.
  useArtPrefetch("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [showTests, setShowTests] = useState(false);
  const testCount = useMemo(() => (data ?? []).filter((c) => isTestCollection(c, chain.testCollections)).length, [data]);
  const shown = useMemo(
    () =>
      (data ?? [])
        // Drafts were never launched: nothing to see or mint. Their pages stay reachable by link.
        .filter((c) => c.state !== "draft")
        .filter((c) => showTests || !isTestCollection(c, chain.testCollections))
        .filter((c) => filter === "all" || (c.state === filter && !endedEmpty(c)))
        .sort(byStateThenNewest),
    [data, filter, showTests],
  );

  return (
    <div className="wrap py-10 md:py-14">
      <p className="eyebrow">Explore</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Collections</h1>
      <div role="group" aria-label="Filter by state" className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className="btn btn-ghost btn-sm aria-pressed:border-accent aria-pressed:text-accent"
          >
            {f.label}
          </button>
        ))}
        {testCount > 0 && (
          <label className="ml-auto flex items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" checked={showTests} onChange={(e) => setShowTests(e.target.checked)} />
            Show platform test collections ({testCount})
          </label>
        )}
      </div>
      <div className="mt-8">
        {isPending ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="aspect-[4/5]" />
            ))}
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : shown.length === 0 ? (
          <EmptyState title="No collections here">{filter === "all" ? "No collection has been launched yet." : "No collection is in this state right now."}</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((c, i) => (
              <li key={c.id}>
                <ErrorBoundary>
                  <CollectionCard c={c} eager={i < 6} />
                </ErrorBoundary>
              </li>
            ))}
          </ul>
        )}
        {!isPending && !error && filter === "all" && shown.length < FEW && <Invite />}
      </div>
    </div>
  );
}
