import { blocksToDuration, formatGnot } from "@/chain/format";
import { phaseRows } from "@/chain/mintFlow";
import { isDutch } from "@/chain/price";
import type { Phase } from "@/chain/schemas";

/** Human description of an allowlist set (design §4.6). */
export function describeSet(set: string): string {
  if (!set) return "Anyone";
  if (set === "users") return "Registered gno.land users";
  if (set === "validators") return "Active validators";
  if (set.startsWith("holders:")) return `Holders of collection #${set.slice(8)}`;
  if (set.startsWith("merkle:")) return "Contributor snapshot (merkle)";
  return set;
}

/**
 * The sale's phases. With a connected wallet each open or later phase shows
 * how many this wallet may still mint there (mint/v1 counts the wallet cap
 * over the whole collection; the open phase uses Eligible's own answer).
 */
export function PhaseList({ phases, head, wallet }: { phases: Phase[]; head: number | undefined; wallet?: { mintedBefore?: number; liveRemaining?: number | null } }) {
  const rows = phaseRows(phases, head ?? -1, wallet);
  return (
    <ol className="flex flex-col gap-3">
      {rows.map(({ phase: p, status, allowance }) => {
        const active = head !== undefined && status === "live";
        const done = head !== undefined && status === "done";
        const showAllowance = wallet && !done && allowance !== null;
        return (
          <li key={p.index} aria-current={active ? "step" : undefined} className={`panel p-4 ${active ? "border-accent/60" : ""} ${done ? "bg-raised shadow-none" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                Phase {p.index + 1} · {p.kind === "allow" ? "Allowlist" : "Public"}
                {active && <span className="ml-2 text-xs font-normal text-ok">live</span>}
              </p>
              <span className={`pill ${active ? "border-accent/60 text-accent" : ""}`}>
                {active ? `ends ${blocksToDuration(p.endHeight - head!)}` : done ? "ended" : head !== undefined ? `opens ${blocksToDuration(p.startHeight - head)}` : "—"}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted">Who</dt>
                <dd>{describeSet(p.set)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Price</dt>
                <dd className="font-mono">{isDutch(p) ? `${formatGnot(p.startPrice, { unit: false })} → ${formatGnot(p.floorPrice)}` : formatGnot(p.startPrice)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{showAllowance ? "You can mint" : "Lifetime cap"}</dt>
                <dd className="font-mono">
                  {showAllowance ? `${allowance} of ${p.walletCap}` : p.walletCap > 0 ? `${p.walletCap} per wallet` : "no cap"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Blocks</dt>
                <dd className="font-mono">
                  {p.startHeight}–{p.endHeight}
                </dd>
              </div>
            </dl>
          </li>
        );
      })}
    </ol>
  );
}
