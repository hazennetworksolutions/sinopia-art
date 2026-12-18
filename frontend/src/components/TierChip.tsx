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

/**
 * Colours of the engines' rarity tiers (every platform engine uses these five names), from
 * the theme's tokens so they read in both themes; the same order as the reveal posts:
 * grey, gold, red, then ink and teal in bold for the two rarest.
 */
const RARITY_TONE: Record<string, string> = {
  Common: "text-muted",
  Uncommon: "text-accent",
  Rare: "text-danger",
  Legendary: "text-ink font-semibold",
  Mythic: "text-ok font-semibold",
};

/** The text classes for an engine-computed rarity value, or null for a name outside the five tiers. */
export function rarityTone(tier: string | undefined): string | null {
  return tier && Object.hasOwn(RARITY_TONE, tier) ? (RARITY_TONE[tier] ?? null) : null;
}

export function TierChip({ source, tier, compact = false }: { source: TierSource; tier?: string; compact?: boolean }) {
  const tone = source === "creator" ? "border-accent/40 text-accent" : "text-ink-2";
  const title = TIER_SOURCE_TEXT[source];
  if (compact) {
    const rare = source === "engine" ? rarityTone(tier) : null;
    return (
      <span className={`inline-flex items-center gap-1 text-xs ${source === "creator" ? "text-accent" : (rare ?? "text-muted")}`} title={title}>
        <span aria-hidden="true" className={`inline-block h-1.5 w-1.5 rounded-full ${source === "creator" || rare ? "bg-current" : "border border-current"}`} />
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
