"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { formatGnot, pct } from "@/chain/format";
import type { Card, Collection } from "@/chain/schemas";
import { useTokenArtView } from "@/data/art";
import { isUploadCollection, useCards, useTraitCounts } from "@/data/hooks";
import { Address } from "../Address";
import { ChainArt } from "../Art";
import { EmptyState, ErrorBoundary, ErrorState, Skeleton } from "../states";
import { TierChip } from "../TierChip";
import { useInView } from "../useInView";
import { useWallet } from "@/wallet/WalletContext";

export function GalleryCard({ c, card, eager }: { c: Collection; card: Card; eager: boolean }) {
  const [ref, visible] = useInView<HTMLAnchorElement>("300px", eager);
  const art = useTokenArtView(c, card.tid, { enabled: visible, priority: eager ? 1 : 2 });
  const upload = isUploadCollection(c);
  // Uploads: the creator's tier (TraitsBatch writes "Tier"); generative: the engine's "Rarity".
  const tier = card.traits.find((t) => t.trait_type === (upload ? "Tier" : "Rarity"))?.value;
  const edition = upload ? card.traits.find((t) => t.trait_type === "Edition")?.value : undefined;
  return (
    <Link ref={ref} href={`/token/?c=${c.id}&t=${card.tid}`} className="panel group flex flex-col gap-2 p-2 hover:border-line-strong">
      <ChainArt uri={art.uri} check={art.check} upload={art.upload} label={`${c.name} #${card.tid}`} />
      <div className="flex items-center justify-between gap-2 px-1 text-sm">
        <span className="font-mono group-hover:text-accent">
          #{card.tid}
          {edition && <span className="ml-1.5 text-xs text-muted">ed. {edition}</span>}
        </span>
        {tier && <TierChip source={upload ? "creator" : "engine"} tier={tier} compact />}
      </div>
      <div className="flex items-center justify-between gap-2 px-1 pb-1 text-xs text-ink-2">
        <Address address={card.owner} knownName={card.ownerName || undefined} link={false} />
        {card.listing && <span className="font-mono text-accent">{formatGnot(card.listing.price)}</span>}
      </div>
    </Link>
  );
}

/** Roughly the first screenful on desktop; loaded without waiting for the observer. */
const EAGER_CARDS = 8;

type Filter = Record<string, string>;

function matches(card: Card, filter: Filter): boolean {
  return Object.entries(filter).every(([type, value]) => card.traits.some((t) => t.trait_type === type && t.value === value));
}

function withTrait(filter: Filter, type: string, value: string): Filter {
  const next = { ...filter };
  if (value) next[type] = value;
  else delete next[type];
  return next;
}

export function Gallery({ c }: { c: Collection }) {
  const cards = useCards(c);
  const counts = useTraitCounts(c);
  const [filter, setFilter] = useState<Filter>({});
  // ?mine=1 (link from the mint success panel): only the connected wallet's tokens
  const mineParam = useSearchParams().get("mine") === "1";
  const [mine, setMine] = useState(mineParam);
  const { account, requireAccount } = useWallet();
  const me = account?.address;
  const all = useMemo(() => cards.data?.pages.flat() ?? [], [cards.data]);
  const shown = useMemo(() => all.filter((card) => matches(card, filter) && (!mine || !me || card.owner === me)), [all, filter, mine, me]);
  const active = Object.keys(filter).length > 0 || (mine && Boolean(me));

  if (c.minted === 0) return <EmptyState title="Nothing minted yet">Tokens appear here as soon as the first one is minted.</EmptyState>;
  if (cards.error) return <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside aria-label="Trait filters" className="flex flex-col gap-4">
        {me ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            Only my tokens
          </label>
        ) : mine ? (
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => void requireAccount()}>
            Connect to see your tokens
          </button>
        ) : null}
        {isUploadCollection(c) && <TierChip source="creator" />}
        {c.state !== "final" ? (
          <p className="text-sm text-muted">
            {isUploadCollection(c) ? "Artworks, tiers and traits per token appear after the reveal. The set’s odds are under “The set”." : "Traits are hidden until the reveal."}
          </p>
        ) : counts.isPending ? (
          <Skeleton className="h-48" label="Loading traits" />
        ) : counts.data ? (
          Object.entries(counts.data.counts).map(([type, values]) => (
            <div key={type} className="flex flex-col gap-1">
              <label htmlFor={`f-${type}`} className="eyebrow">
                {type}
              </label>
              <select
                id={`f-${type}`}
                className="field"
                value={filter[type] ?? ""}
                onChange={(e) => setFilter((f) => withTrait(f, type, e.target.value))}
              >
                <option value="">Any</option>
                {Object.entries(values)
                  .sort((a, b) => a[1] - b[1])
                  .map(([value, n]) => (
                    <option key={value} value={value}>
                      {value} · {pct(n, counts.data.n)}
                    </option>
                  ))}
              </select>
            </div>
          ))
        ) : null}
        {active && (
          <button type="button" className="link self-start text-sm" onClick={() => { setFilter({}); setMine(false); }}>
            Clear filters
          </button>
        )}
      </aside>

      <div className="flex flex-col gap-4">
        {active && (
          <p className="text-sm text-muted" aria-live="polite">
            {shown.length} match{shown.length === 1 ? "" : "es"} among {all.length} loaded of {c.minted}.
          </p>
        )}
        {cards.isPending ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/5]" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState title="No tokens match">Try another trait, or load more tokens.</EmptyState>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {shown.map((card, i) => (
              <li key={card.tid}>
                <ErrorBoundary>
                  <GalleryCard c={c} card={card} eager={i < EAGER_CARDS} />
                </ErrorBoundary>
              </li>
            ))}
          </ul>
        )}
        {cards.hasNextPage && (
          <button type="button" className="btn btn-ghost self-center" onClick={() => void cards.fetchNextPage()} disabled={cards.isFetchingNextPage}>
            {cards.isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        )}
      </div>
    </div>
  );
}
