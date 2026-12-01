import { TIER_SOURCE_TEXT } from "@/chain/upload";
import { SafeText } from "./SafeText";

/**
 * Who decided a tier or rarity (design §8 label rule): uploaded collections
 * carry tiers the creator assigned and froze at Seal; generative collections
 * carry traits the engine computed from the seed. The chip sits next to every
 * tier / rarity value so the two are never confused.
 */

export type TierSource = "creator" | "engine";

const SHORT: Record<TierSource, string> = { creator: "Creator-assigned", engine: "Engine-computed" };

export function TierChip({ source, tier, compact = false }: { source: TierSource; tier?: string; compact?: boolean }) {
  const tone = source === "creator" ? "border-accent/40 text-accent" : "text-ink-2";
  const title = TIER_SOURCE_TEXT[source];
  if (compact) {
    return (
      <span className={`inline-flex items-center gap-1 text-xs ${source === "creator" ? "text-accent" : "text-muted"}`} title={title}>
        <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${source === "creator" ? "bg-accent" : "border border-current"}`} />
        {tier ? <SafeText value={tier} /> : SHORT[source]}
        <span className="sr-only"> ({title})</span>
      </span>
    );
  }
  return (
    <span className={`pill ${tone}`} title={title}>
      {tier && (
        <>
          <SafeText value={tier} />
          <span aria-hidden="true">·</span>
        </>
      )}
      <span className="text-[0.7rem] uppercase tracking-wide">{SHORT[source]}</span>
      <span className="sr-only"> ({title})</span>
    </span>
  );
}
