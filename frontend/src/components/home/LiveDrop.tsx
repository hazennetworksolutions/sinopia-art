"use client";

import Link from "next/link";
import { liveDrop, recentlyRevealed } from "@/chain/drops";
import { blocksToDuration, formatGnot, formatInt } from "@/chain/format";
import { activePhase, nextPhase } from "@/chain/price";
import { svgToDataUri } from "@/chain/sanitize";
import type { Collection, SetComposition } from "@/chain/schemas";
import { oddsLabel } from "@/chain/upload";
import { useEngineSampleView } from "@/data/art";
import { isUploadCollection, useCollections, useHeight, usePhases, usePrice, useSetComposition, useStorageBadge, useUploadStatus } from "@/data/hooks";
import { chain } from "@/config/chain";
import { placeholderSvg } from "@/engines/localArt";
import { ChainArt } from "../Art";
import { StatePill } from "../Badges";
import { CollectionCard } from "../collection/CollectionCard";
import { NotReadyWarning } from "../collection/SetComposition";
import { SafeText } from "../SafeText";
import { StorageBadge } from "../StorageBadge";
import { EmptyState, ErrorState, Skeleton } from "../states";
import { TierChip } from "../TierChip";

const SAMPLE_SEED = "sample";

export function LiveDrop() {
  const { data: collections, error, refetch, isPending } = useCollections();
  const drop = liveDrop(collections, chain.testCollections);
  // No sale open: show the latest revealed collections instead of an empty box.
  const recent = drop ? [] : recentlyRevealed(collections, chain.testCollections);
  const showcase = !isPending && !error && !drop && recent.length > 0;

  return (
    <section aria-labelledby="drop" className="wrap py-12 md:py-16">
      <p className="eyebrow">{showcase ? "Collections" : "Live drop"}</p>
      <h2 id="drop" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        {showcase ? "Recently revealed" : "On sale right now"}
      </h2>
      {showcase && (
        <p className="mt-2 max-w-2xl text-ink-2">
          No sale is open right now. The latest revealed collections:
        </p>
      )}
      <div className="mt-8">
        {isPending ? (
          <Skeleton className="h-72 w-full" label="Loading the current drop" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : drop ? (
          <DropCard c={drop} />
        ) : showcase ? (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {recent.map((c) => (
                <CollectionCard key={c.id} c={c} eager />
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/explore/" className="btn btn-ghost btn-sm">
                Browse all collections
              </Link>
              <Link href="/create/" className="btn btn-ghost btn-sm">
                Launch a collection
              </Link>
            </div>
          </div>
        ) : (
          <EmptyState title="No drop is live">Nothing is minting or scheduled right now.</EmptyState>
        )}
      </div>
    </section>
  );
}

/**
 * The live drop. Generative: the engine's sample output. Uploaded collection
 * (D8 "CS case"): core's neutral cover and the set composition (tier slots
 * and odds), never an artwork before the reveal; the mint link only while
 * `upload.Status.ready`.
 */
function DropCard({ c }: { c: Collection }) {
  const { id: cid, name, description, minted, maxSupply, state } = c;
  const upload = isUploadCollection(c);
  const { data: height } = useHeight();
  const { data: phases } = usePhases(cid);
  const phase = height && phases ? activePhase(phases, height) : null;
  const upcoming = height && phases ? nextPhase(phases, height) : null;
  const { data: price } = usePrice(cid, height, Boolean(phase));
  const sample = useEngineSampleView(c.engineID, c.params, SAMPLE_SEED, { enabled: !upload });
  const status = useUploadStatus(c);
  const storage = useStorageBadge(c);
  const progress = maxSupply ? minted / maxSupply : 0;
  const mintable = !upload || status.data?.ready === true;

  return (
    <article className="panel grid grid-cols-1 gap-6 p-5 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)] md:p-6" data-drop={upload ? "upload" : "generative"}>
      <div>
        {upload ? (
          <>
            <ChainArt uri={svgToDataUri(placeholderSvg(name, "Unrevealed"))} check="chain" label={`Cover of ${name}: artworks appear after the reveal`} />
            <p className="mt-2 text-xs text-muted">Artworks are shown after the reveal.</p>
          </>
        ) : (
          <>
            <ChainArt uri={sample.uri} check={sample.check} label={`Sample output of the engine behind ${name}`} />
            <p className="mt-2 text-xs text-muted">Engine sample — tokens stay hidden until reveal.</p>
          </>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-2xl font-semibold">
            <SafeText value={name} />
          </h3>
          <StatePill state={state} />
          {upload && <StorageBadge kind={storage.kind} />}
        </div>
        <p className="text-ink-2">
          <SafeText value={description} />
        </p>
        {upload && status.data && !status.data.ready && <NotReadyWarning status={status.data} />}
        {upload && <DropTable c={c} />}
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="eyebrow">Price this block</dt>
            <dd className="mt-1 font-mono text-xl text-accent">{phase && price !== undefined ? formatGnot(price) : "—"}</dd>
          </div>
          <div>
            <dt className="eyebrow">Minted</dt>
            <dd className="mt-1 font-mono text-xl">
              {formatInt(minted)} / {formatInt(maxSupply)}
            </dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="eyebrow">{phase ? "Phase ends" : "Opens"}</dt>
            <dd className="mt-1 font-mono text-xl">
              {height && phase ? blocksToDuration(phase.endHeight - height) : height && upcoming ? blocksToDuration(upcoming.startHeight - height) : "—"}
            </dd>
          </div>
        </dl>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <div className="mt-auto flex flex-wrap gap-3">
          {mintable && (
            <Link href={`/mint/?c=${cid}`} className="btn btn-primary">
              Enter the mint
            </Link>
          )}
          <Link href={`/collection/?c=${cid}`} className={mintable ? "btn btn-ghost" : "btn btn-primary"}>
            {upload ? "View the set" : "View collection"}
          </Link>
        </div>
      </div>
    </article>
  );
}

/** "1 Legendary · 2 Rare · …" with the odds per token: the case's drop table, highest tier first. */
function DropTable({ c }: { c: Collection }) {
  const comp = useSetComposition(c);
  if (comp.isPending) return <Skeleton className="h-12" label="Loading the set composition" />;
  if (comp.error) return <ErrorState error={comp.error} onRetry={() => void comp.refetch()} compact />;
  const rows = tierRows(comp.data);
  return (
    <div className="rounded-lg border border-line bg-ground p-3" data-testid="drop-table">
      <div className="flex flex-wrap items-center gap-2">
        <p className="eyebrow">The set · {formatInt(comp.data.slots)} tokens</p>
        <TierChip source="creator" compact />
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.name}>
            <span className="font-mono">{formatInt(r.slots)}</span> <SafeText value={r.name} />{" "}
            <span className="font-mono text-xs text-muted">({oddsLabel(r.slots, comp.data.slots)})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function tierRows(comp: SetComposition): { name: string; slots: number }[] {
  const rows = [...comp.tiers].reverse().filter((t) => t.slots > 0);
  if (comp.untiered.slots > 0) rows.push({ name: rows.length ? "No tier" : "Artworks", slots: comp.untiered.slots, artworks: comp.untiered.artworks });
  return rows;
}
