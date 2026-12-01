import { POLICY_EXPLAINER, POLICY_LABEL } from "@/chain/access";
import { BADGE_EXPLAINER, BADGE_LABEL } from "@/chain/provenance";
import { endedEmpty } from "@/chain/drops";
import { chain } from "@/config/chain";
import type { Badge, CollectionState, Engine, EnginePolicy } from "@/chain/schemas";

const STATE_LABEL: Record<CollectionState, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  minting: "Minting now",
  // Closed = the sale is over, sold out or not (the card shows minted / supply).
  closed: "Sale ended",
  revealing: "Revealing",
  final: "Revealed",
};

/** With `minted`, a sale that ended with nothing minted reads "Ended · none minted" (nothing to reveal). */
export function StatePill({ state, minted }: { state: CollectionState; minted?: number }) {
  const empty = minted !== undefined && endedEmpty({ state, minted });
  const live = !empty && (state === "minting" || state === "revealing");
  return (
    <span className={`pill ${live ? "border-accent/60 text-accent" : ""}`}>
      {live && <span aria-hidden="true" className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-accent" />}
      {empty ? "Ended · none minted" : STATE_LABEL[state]}
    </span>
  );
}

export function FairnessBadge({ badge }: { badge: Badge }) {
  const good = badge === "2/2";
  const warn = badge === "fallback" || badge === "beacon-only" || badge === "creator-only";
  return (
    <span
      className={`pill ${good ? "border-ok/60 text-ok" : warn ? "border-danger/50 text-danger" : ""}`}
      title={BADGE_EXPLAINER[badge]}
    >
      <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
        <path d="M6 1 10.5 3v3.2C10.5 8.7 8.6 10.5 6 11 3.4 10.5 1.5 8.7 1.5 6.2V3Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      {BADGE_LABEL[badge]}
    </span>
  );
}

/** realm review F2: the creator key and the beacon key are both the platform operator's, so "2/2" rests on trusting that one party. */
export const OPERATOR_DROP_EXPLAINER =
  "Made by the Sinopia operator, who holds both the creator key and the platform beacon key. The commit–reveal is recorded and verifiable on chain, but its fairness rests on trusting the operator.";

export const isOperatorDrop = (cid: string) => chain.operatorDrops.includes(cid);

export function OperatorDropBadge() {
  return (
    <span className="pill" title={OPERATOR_DROP_EXPLAINER}>
      operator drop
    </span>
  );
}

export function EngineStatus({ engine }: { engine: Pick<Engine, "status" | "mutable" | "claimed" | "supersededBy" | "deprecatedBy"> }) {
  if (engine.mutable) return <span className="pill border-danger/50 text-danger" title="Registered from a re-deployable realm: its output could change.">mutable</span>;
  if (engine.status === "superseded") {
    return (
      <span
        className="pill border-danger/50 text-danger"
        title={`Another registration of the same art took precedence${engine.supersededBy ? ` (${engine.supersededBy})` : ""}. No new collections; existing ones keep rendering.`}
      >
        superseded
      </span>
    );
  }
  if (engine.status === "reviewed") return <span className="pill border-ok/60 text-ok">reviewed</span>;
  if (engine.status === "deprecated") {
    return <span className="pill" title={engine.deprecatedBy === "admin" ? "Deprecated by the platform admin (timelocked): no new collections." : "Deprecated by its author: no new collections."}>deprecated</span>;
  }
  return <span className="pill" title="Anyone can register an engine; this one has not been reviewed.">{engine.claimed ? "unreviewed" : "unclaimed"}</span>;
}

/** Engine access policy (sinopia4, I-19): signature (closed), licensed, open tool engine. */
export function EnginePolicyBadge({ policy }: { policy: EnginePolicy }) {
  const cls = policy === "open" ? "border-ok/60 text-ok" : policy === "licensed" ? "border-accent/60 text-accent" : "";
  return (
    <span className={`pill ${cls}`} title={POLICY_EXPLAINER[policy]}>
      {POLICY_LABEL[policy]}
    </span>
  );
}

/** A non-transferable (soulbound) collection (core I-20): shown wherever its fairness badge is. */
export function SoulboundBadge() {
  return (
    <span
      className="pill"
      title="Non-transferable: tokens stay with the address they were minted to. They cannot be sold, transferred or approved; an owner may burn theirs after the reveal."
    >
      Non-transferable
    </span>
  );
}
