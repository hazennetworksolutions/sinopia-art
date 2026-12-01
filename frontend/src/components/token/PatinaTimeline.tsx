"use client";

import { blocksToDuration, formatGnot } from "@/chain/format";
import type { HistoryEvent, TokenState } from "@/chain/schemas";
import { Address } from "../Address";
import { Skeleton } from "../states";

const KIND_LABEL: Record<HistoryEvent["kind"], string> = { mint: "Minted", transfer: "Transferred", sale: "Sold", list: "Listed" };

/**
 * Holding history ("patina"). The core realm tracks mint height, last move
 * and move count for every token so that living engines can age artwork
 * with time held; this view shows those values and the indexed events.
 */
export function PatinaTimeline({ state, head, history, historyPending, living }: {
  state: TokenState;
  head: number | undefined;
  history: HistoryEvent[] | undefined;
  historyPending: boolean;
  living: boolean;
}) {
  const span = head ? Math.max(1, head - state.mintHeight) : 1;
  const heldFrom = head ? Math.min(100, ((state.lastMoveHeight - state.mintHeight) / span) * 100) : 0;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="relative h-2 rounded-full bg-raised" aria-hidden="true">
          <div className="absolute inset-y-0 right-0 rounded-full bg-accent/70 transition-[left] duration-700" style={{ left: `${heldFrom}%` }} />
          {(history ?? []).map((e) => (
            <span
              key={`${e.hash}-${e.kind}`}
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ground bg-ink-2"
              style={{ left: `${head ? Math.min(100, ((e.height - state.mintHeight) / span) * 100) : 0}%` }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between font-mono text-xs text-muted">
          <span>block {state.mintHeight}</span>
          <span>now{head ? ` · ${head}` : ""}</span>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="eyebrow">Held for</dt>
          <dd className="mt-1 font-mono">{head ? blocksToDuration(head - state.lastMoveHeight) : "—"}</dd>
        </div>
        <div>
          <dt className="eyebrow">Moves</dt>
          <dd className="mt-1 font-mono">{state.moves}</dd>
        </div>
        <div>
          <dt className="eyebrow">Age</dt>
          <dd className="mt-1 font-mono">{head ? blocksToDuration(head - state.mintHeight) : "—"}</dd>
        </div>
      </dl>
      {historyPending ? (
        <Skeleton className="h-16" label="Loading history" />
      ) : history && history.length > 0 ? (
        <ol className="flex flex-col gap-2 text-sm">
          {history.map((e) => (
            <li key={`${e.hash}-${e.kind}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="pill">{KIND_LABEL[e.kind]}</span>
              {e.from && <Address address={e.from} />}
              {e.from && e.to && <span aria-hidden="true" className="text-muted">→</span>}
              {e.to && <Address address={e.to} />}
              {e.price !== undefined && <span className="font-mono text-ink-2">{formatGnot(e.price)}</span>}
              <span className="ml-auto font-mono text-xs text-muted">#{e.height}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted">
          {state.moves === 0
            ? `Minted at block ${state.mintHeight} and has stayed with its first owner since.`
            : "No transfers or sales found in the indexer's recent window."}
        </p>
      )}
      {!living && <p className="text-xs text-muted">This engine is not “living”, so holding time does not change the artwork.</p>}
    </div>
  );
}
