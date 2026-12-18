"use client";

import { pct } from "@/chain/format";
import type { Trait, TraitDistribution } from "@/chain/schemas";
import { SafeText } from "../SafeText";
import { rarityTone, TierChip, type TierSource } from "../TierChip";

/**
 * `tierSource` marks who decided the tier / rarity row (design §8): "creator"
 * for uploaded collections ("Tier"), "engine" for generative ("Rarity").
 */
export function TraitTable({ traits, counts, tierSource }: { traits: Trait[]; counts: TraitDistribution | undefined; tierSource?: TierSource }) {
  if (traits.length === 1 && traits[0]?.trait_type === "Status") {
    return <p className="text-sm text-muted">Traits are hidden until the collection is revealed.</p>;
  }
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Traits and how common each value is in the collection</caption>
      <thead>
        <tr className="text-left">
          <th scope="col" className="eyebrow pb-2 font-normal">Trait</th>
          <th scope="col" className="eyebrow pb-2 font-normal">Value</th>
          <th scope="col" className="eyebrow pb-2 text-right font-normal">Share</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {traits.map((t) => {
          const n = counts?.counts[t.trait_type]?.[t.value];
          const share = n !== undefined && counts ? n / counts.n : null;
          return (
            <tr key={t.trait_type}>
              <th scope="row" className="py-2 pr-3 text-left font-normal text-muted">
                <SafeText value={t.trait_type} />
              </th>
              <td className="py-2 pr-3">
                <span className={(tierSource === "engine" && t.trait_type === "Rarity" && rarityTone(t.value)) || undefined}>
                  <SafeText value={t.value} />
                </span>
                {tierSource && t.trait_type === (tierSource === "creator" ? "Tier" : "Rarity") && (
                  <span className="ml-2 align-middle">
                    <TierChip source={tierSource} compact />
                  </span>
                )}
              </td>
              <td className={`py-2 text-right font-mono text-xs ${share !== null && share < 0.05 ? "text-accent" : "text-ink-2"}`}>
                {n !== undefined && counts ? pct(n, counts.n) : "—"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
