"use client";

import Link from "next/link";
import { blocksToDuration } from "@/chain/format";
import { rangeIds, revealOutlook, type MintedRange } from "@/chain/mintFlow";
import { isSoulbound, type Collection } from "@/chain/schemas";
import { useTokenArtView } from "@/data/art";
import { useHeight } from "@/data/hooks";
import { useHydrated } from "../useHydrated";
import { ChainArt } from "../Art";
import { CopyField } from "../CopyField";
import { CalendarButton } from "../CalendarButton";
import { shareUrl } from "../Share";
import { heightToDate } from "@/chain/ics";
import { chain } from "@/config/chain";

/** At most this many minted cards are drawn in the panel (MaxMintPerTx is 10). */
const SHOWN = 4;

function MintedCard({ c, tid }: { c: Collection; tid: string }) {
  const art = useTokenArtView(c, tid, { priority: 1 });
  return (
    <Link href={`/token/?c=${c.id}&t=${tid}`} className="panel flex flex-col gap-1 p-1.5 hover:border-line-strong">
      <ChainArt uri={art.uri} check={art.check} upload={art.upload} label={`${c.name} #${tid}`} />
      <span className="px-1 pb-0.5 font-mono text-xs">#{tid}</span>
    </Link>
  );
}

function absolute(path: string, hydrated: boolean): string {
  return hydrated ? new URL(path, window.location.origin).toString() : path;
}

/**
 * The panel after a confirmed mint: the token ids and their cards (core's
 * placeholder until the reveal), what happens next and when, and links to
 * come back to. `range` is null when the transaction's events could not be
 * read; the panel then points to the collector's tokens instead.
 */
export function MintSuccess({ c, range, height, onDone }: { c: Collection; range: MintedRange | null; height: number; hash: string; onDone: () => void }) {
  const { data: head } = useHeight();
  const hydrated = useHydrated();
  const ids = range ? rangeIds(range) : [];
  const next = revealOutlook(c, head);
  const firstToken = ids[0] ? `/token/?c=${c.id}&t=${ids[0]}` : null;

  return (
    <div className="flex flex-col gap-4" data-testid="mint-success">
      <div>
        <p className="text-lg font-semibold text-ok">
          {ids.length ? `You minted ${ids.length === 1 ? `#${ids[0]}` : `#${ids[0]}–#${ids.at(-1)}`}` : "Your mint is confirmed"}
        </p>
        <p className="text-xs text-muted">
          In block {height}
          {range?.soldOut ? " · your mint sold the collection out" : ""}.
        </p>
      </div>

      {ids.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ids.slice(0, SHOWN).map((tid) => (
            <li key={tid}>
              <MintedCard c={c} tid={tid} />
            </li>
          ))}
        </ul>
      )}
      {ids.length > SHOWN && <p className="text-xs text-muted">and {ids.length - SHOWN} more.</p>}

      <div className="rounded-lg border border-line p-3">
        <p className="eyebrow">What happens next</p>
        <p className="mt-1 font-semibold">{next.headline}</p>
        <p className="mt-1 text-ink-2">{next.detail}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {next.saleEnds !== undefined && (
            <>
              <dt className="text-muted">Sale ends</dt>
              <dd className="font-mono">
                block {next.saleEnds}
                {head ? ` (${blocksToDuration(next.saleEnds - head)})` : ""}, or earlier if it sells out
              </dd>
            </>
          )}
          {next.deadline !== undefined && (
            <>
              <dt className="text-muted">Latest reveal</dt>
              <dd className="font-mono">
                anyone can finalize after block {next.deadline}
                {head && next.deadline > head ? ` (${blocksToDuration(next.deadline - head)})` : ""}
              </dd>
            </>
          )}
        </dl>
        {isSoulbound(c) && <p className="mt-2 text-xs text-ink-2">This collection is non-transferable: your token stays in this wallet for good.</p>}
        {next.kind !== "final" && (
          <p className="mt-2 text-xs text-muted">
            {next.kind === "open" ? "Come back to this page after the sale closes to see the art" : "Come back to this page for the reveal"}; it updates by itself.
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {firstToken && (
          <Link href={firstToken} className="btn btn-primary btn-sm">
            Open {ids.length > 1 ? "your first token" : "your token"}
          </Link>
        )}
        <Link href={`/collection/?c=${c.id}&mine=1`} className="btn btn-ghost btn-sm">
          Your tokens in this collection
        </Link>
        {next.kind === "reveal" && head !== undefined && (next.saleEnds !== undefined || next.deadline !== undefined) && (
          <CalendarButton
            label="Remind me of the reveal"
            fileName={`sinopia-reveal-${c.id}.ics`}
            event={{
              uid: `reveal-${c.id}@sinopia`,
              title: `Reveal of “${c.name}” on Sinopia`,
              start: heightToDate(next.saleEnds ?? head, head, chain.avgBlockMs),
              end: heightToDate(next.deadline ?? (next.saleEnds ?? head) + 1_017, head, chain.avgBlockMs),
              description: `Your token's art appears when the collection is revealed: after the sale (block ${next.saleEnds ?? "—"}), at the latest by block ${next.deadline ?? "—"}. Times are estimates from block heights.`,
              url: shareUrl(firstToken ?? `/collection/?c=${c.id}`),
              alarmsBefore: [0],
            }}
          />
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Mint more
        </button>
      </div>

      <CopyField label="Share" value={absolute(firstToken ?? `/mint/?c=${c.id}`, hydrated)} />
    </div>
  );
}
