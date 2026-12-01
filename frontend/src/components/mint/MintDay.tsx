"use client";

import Link from "next/link";
import { formatInt } from "@/chain/format";
import { formatCountdown, msUntil, saleClock } from "@/chain/mintFlow";
import type { Collection, Phase } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { useHeight, usePhases, useRecentMints } from "@/data/hooks";
import { Address } from "../Address";
import { useNow } from "../useNow";

/**
 * Live estimate of the time left until `targetHeight`: block count × average
 * block time, minus the seconds since the head was read. Blocks are the
 * truth; the clock is a guide and is labelled "about".
 */
export function Countdown({ targetHeight, className = "" }: { targetHeight: number; className?: string }) {
  const { data: head, dataUpdatedAt } = useHeight();
  const now = useNow();
  if (!head || !now) return <span className={`font-mono ${className}`}>--:--</span>;
  const ms = msUntil(targetHeight, head, chain.avgBlockMs, now - dataUpdatedAt);
  return (
    <span className={`font-mono tabular-nums ${className}`} title={`Block ${targetHeight}; ${Math.max(0, targetHeight - head)} blocks from the last one seen`}>
      {formatCountdown(ms)}
    </span>
  );
}

function phaseName(p: Phase): string {
  return `Phase ${p.index + 1} · ${p.kind === "allow" ? "allowlist" : "public"}`;
}

/** The mint-day bar: what is happening now, a countdown to the next change and live progress. */
export function MintDayBar({ c, phases }: { c: Collection; phases: Phase[] }) {
  const { data: head } = useHeight();
  if (!head) return null;
  const clock = saleClock(phases, head, c);
  const ratio = c.maxSupply ? c.minted / c.maxSupply : 0;
  const left = Math.max(0, c.maxSupply - c.minted);

  return (
    <section aria-label="Mint status" className="panel flex flex-col gap-4 p-4 sm:p-6" data-testid="mint-day">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow flex items-center gap-2">
            {clock.status === "live" && <span aria-hidden="true" className="live-dot inline-block h-2 w-2 rounded-full bg-ok" />}
            {clock.status === "live"
              ? `Live now · ${phaseName(clock.phase!)}`
              : clock.status === "upcoming"
                ? `Up next · ${phaseName(clock.phase!)}`
                : clock.status === "sold-out"
                  ? "Sold out"
                  : "Sale over"}
          </p>
          {clock.target ? (
            <p className="mt-1 text-sm text-ink-2">
              {clock.target.kind === "start" ? "Opens in about" : "This phase ends in about"}{" "}
              <Countdown targetHeight={clock.target.height} className="text-2xl text-ink sm:text-3xl" />
            </p>
          ) : (
            <p className="mt-1 text-sm text-ink-2">{clock.status === "sold-out" ? "Every token has been minted." : "No more phases are scheduled."}</p>
          )}
        </div>
        <div className="text-right">
          <p className="font-mono text-2xl">
            {formatInt(c.minted)} <span className="text-base text-muted">/ {formatInt(c.maxSupply)}</span>
          </p>
          <p className="text-xs text-muted">{left > 0 ? `${formatInt(left)} left` : "none left"}</p>
        </div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuemin={0} aria-valuemax={c.maxSupply} aria-valuenow={c.minted} aria-label="Mint progress">
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${(ratio * 100).toFixed(1)}%` }} />
      </div>
      <RecentMints c={c} />
    </section>
  );
}

/** The last tokens minted, newest first (one reader.Cards page, re-read when the count changes). */
function RecentMints({ c }: { c: Collection }) {
  const recent = useRecentMints(c);
  const cards = [...(recent.data ?? [])].reverse();
  if (!cards.length) return c.minted === 0 ? <p className="text-xs text-muted">No tokens minted yet. The first mints show up here.</p> : null;
  return (
    <div>
      <p className="eyebrow">Recent mints</p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-live="polite" data-testid="recent-mints">
        {cards.map((card) => (
          <li key={card.tid} className="flex items-center gap-1.5">
            <span className="font-mono text-accent">#{card.tid}</span>
            <Address address={card.owner} knownName={card.ownerName || undefined} link={false} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The collection page's call to action: where the sale stands, in one line,
 * with a countdown to the next phase. Reads the phases once (cached a minute).
 */
export function MintCta({ c }: { c: Collection }) {
  const { data: head } = useHeight();
  const phases = usePhases(c.state === "minting" || c.state === "scheduled" ? c.id : "");
  const clock = head && phases.data ? saleClock(phases.data, head, c) : null;
  const reveal = c.state === "revealing" || c.state === "closed";
  return (
    <div className="flex flex-wrap items-center gap-3" data-testid="mint-cta">
      <Link href={`/mint/?c=${c.id}`} className="btn btn-primary">
        {reveal ? "Watch the reveal" : clock?.status === "live" ? "Mint now" : "Go to the mint"}
      </Link>
      {clock?.status === "live" && (
        <span className="flex items-center gap-2 text-sm text-ink-2">
          <span aria-hidden="true" className="live-dot inline-block h-2 w-2 rounded-full bg-ok" />
          Live · {formatInt(c.minted)} / {formatInt(c.maxSupply)} minted
        </span>
      )}
      {clock?.status === "upcoming" && clock.target && (
        <span className="text-sm text-ink-2">
          Opens in about <Countdown targetHeight={clock.target.height} />
        </span>
      )}
    </div>
  );
}
