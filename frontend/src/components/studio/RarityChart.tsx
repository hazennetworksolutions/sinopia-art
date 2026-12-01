import { pct } from "@/chain/format";
import type { TraitDistribution } from "@/chain/schemas";

/** Per-trait value shares over the sample, rarest last. */
export function RarityChart({ dist }: { dist: TraitDistribution }) {
  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      {Object.entries(dist.counts).map(([type, values]) => {
        const rows = Object.entries(values).sort((a, b) => b[1] - a[1]);
        return (
          <figure key={type} className="flex flex-col gap-2">
            <figcaption className="eyebrow">{type}</figcaption>
            <ul className="flex flex-col gap-1.5">
              {rows.map(([value, n]) => (
                <li key={value} className="grid grid-cols-[6.5rem_1fr_3.25rem] items-center gap-2 text-xs">
                  <span className="truncate text-ink-2" title={value}>
                    {value}
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-raised" aria-hidden="true">
                    <span className="block h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: pct(n, dist.n, 2) }} />
                  </span>
                  <span className="text-right font-mono text-muted">{pct(n, dist.n, 0)}</span>
                </li>
              ))}
            </ul>
          </figure>
        );
      })}
    </div>
  );
}
