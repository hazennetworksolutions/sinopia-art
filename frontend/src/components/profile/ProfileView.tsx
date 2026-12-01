"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import type { Collection } from "@/chain/schemas";
import { useOwned } from "@/data/hooks";
import { useWallet } from "@/wallet/WalletContext";
import { Address } from "../Address";
import { StatePill } from "../Badges";
import { GalleryCard } from "../collection/Gallery";
import { useRevealDuty } from "../create/CreatorReveal";
import { ck, creatorReads } from "../create/ui";
import { SafeText } from "../SafeText";
import { EmptyState, ErrorState, Skeleton } from "../states";

/** First screenful of token cards loaded without waiting for the observer. */
const EAGER = 8;

function CreatedRow({ c, onHide }: { c: Collection; onHide?: () => void }) {
  const { duty } = useRevealDuty(c);
  const action =
    c.state === "draft"
      ? { href: "/create/", label: "Continue in Create", hint: `Choose a kind, then “Already created it?” with #${c.id}` }
      : duty?.kind === "reveal" || duty?.kind === "late"
        ? { href: `/collection/?c=${c.id}#reveal`, label: "Reveal now", hint: duty.kind === "late" ? "Last minutes: the beacon may finish alone" : "The sale has closed" }
        : duty?.kind === "expired" || (duty?.kind === "finalize" && duty.ready)
          ? { href: `/collection/?c=${c.id}#reveal`, label: "Finalize", hint: "Everything needed is on chain" }
          : null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3 last:border-b-0">
      <Link href={`/collection/?c=${c.id}`} className="min-w-0 flex-1 font-semibold hover:text-accent">
        <SafeText value={c.name} /> <span className="font-mono text-xs font-normal text-muted">#{c.id}</span>
      </Link>
      <StatePill state={c.state} minted={c.minted} />
      <span className="font-mono text-xs text-ink-2">
        {c.minted.toLocaleString("en-US")} / {c.maxSupply.toLocaleString("en-US")} minted
      </span>
      {action ? (
        <Link href={action.href} className={`btn btn-sm ${action.label === "Continue in Create" ? "btn-ghost" : "btn-primary"}`} title={action.hint}>
          {action.label}
        </Link>
      ) : (
        <Link href={`/mint/?c=${c.id}`} className="btn btn-ghost btn-sm">
          Sale page
        </Link>
      )}
      {onHide && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onHide} title="Drafts cannot be deleted on chain; this hides it here, in this browser">
          Hide
        </button>
      )}
    </li>
  );
}

function Tokens({ owner }: { owner: string }) {
  const { groups, pending, error } = useOwned(owner);
  const total = groups.reduce((n, g) => n + g.balance, 0);
  let eager = EAGER;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="me-tokens">
      <h2 id="me-tokens" className="text-xl font-semibold">
        Your tokens {total > 0 && <span className="font-mono text-sm font-normal text-muted">{total}</span>}
      </h2>
      {error ? (
        <ErrorState error={error} compact />
      ) : groups.length === 0 && pending ? (
        <Skeleton className="h-40" label="Finding your tokens" />
      ) : groups.length === 0 ? (
        <EmptyState
          title="No tokens yet"
          action={
            <Link href="/explore/" className="btn btn-ghost btn-sm">
              Browse collections
            </Link>
          }
        >
          Tokens you mint or buy show up here, grouped by collection.
        </EmptyState>
      ) : (
        groups.map(({ c, balance, cards, error: e }) => (
          <div key={c.id} className="flex flex-col gap-2">
            <p className="flex items-baseline gap-2">
              <Link href={`/collection/?c=${c.id}`} className="font-semibold hover:text-accent">
                <SafeText value={c.name} />
              </Link>
              <span className="font-mono text-xs text-muted">{balance} held</span>
            </p>
            {e ? (
              <ErrorState error={e} compact />
            ) : !cards ? (
              <Skeleton className="h-32" label={`Finding your ${c.name} tokens`} />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {cards.map((card) => (
                  <GalleryCard key={card.tid} c={c} card={card} eager={eager-- > 0} />
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
}

/** Drafts the creator chose to hide on this page (this browser only; a draft cannot be deleted on chain). */
function useHiddenDrafts(creator: string): [Set<string>, (cid: string) => void, () => void] {
  const key = `sinopia.hiddenDrafts.${creator}`;
  // Profile renders only with a connected wallet (client side), so storage can be read on first render.
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const save = (next: Set<string>) => {
    setHidden(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Storage unavailable: hidden for this visit only.
    }
  };
  return [hidden, (cid) => save(new Set([...hidden, cid])), () => save(new Set())];
}

function Created({ creator }: { creator: string }) {
  const [hidden, hide, unhideAll] = useHiddenDrafts(creator);
  const q = useQuery({ queryKey: [...ck.all(), "byCreator", creator], queryFn: () => creatorReads.collectionsBy(creator), staleTime: 30_000 });
  if (q.isPending) return <Skeleton className="h-24" label="Reading your collections" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} compact />;
  const all = [...(q.data ?? [])].reverse();
  if (all.length === 0) return null;
  const isHidden = (c: Collection) => c.state === "draft" && hidden.has(c.id);
  const list = all.filter((c) => !isHidden(c));
  const hiddenCount = all.length - list.length;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="me-created">
      <h2 id="me-created" className="text-xl font-semibold">
        Your collections <span className="font-mono text-sm font-normal text-muted">{list.length}</span>
      </h2>
      <ul className="panel px-4">
        {list.map((c) => (
          <CreatedRow key={c.id} c={c} onHide={c.state === "draft" ? () => hide(c.id) : undefined} />
        ))}
        {list.length === 0 && <li className="py-3 text-sm text-muted">Only hidden drafts.</li>}
      </ul>
      {hiddenCount > 0 && (
        <p className="text-xs text-muted">
          {hiddenCount} hidden draft{hiddenCount === 1 ? "" : "s"} ·{" "}
          <button type="button" className="link" onClick={unhideAll}>
            show again
          </button>
        </p>
      )}
    </section>
  );
}

/** The connected wallet's tokens and the collections it created. */
export function ProfileView() {
  const { account, requireAccount, connecting } = useWallet();
  if (!account) {
    return (
      <div className="wrap py-16">
        <EmptyState
          title="Connect your wallet"
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void requireAccount()} disabled={connecting}>
              {connecting ? "Connecting…" : "Connect"}
            </button>
          }
        >
          Your tokens and the collections you created, read straight from the chain.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="wrap flex flex-col gap-10 py-10 md:py-14">
      <header className="flex flex-col gap-2">
        <p className="eyebrow">Profile</p>
        <h1 className="text-3xl font-semibold tracking-tight">Your Sinopia</h1>
        <div className="text-sm text-ink-2">
          <Address address={account.address} />
        </div>
      </header>
      <Created key={account.address} creator={account.address} />
      <Tokens owner={account.address} />
    </div>
  );
}
