"use client";

import { useEffect, useMemo, useState } from "react";
import { sha256Hex } from "@/chain/provenance";
import type { Collection } from "@/chain/schemas";
import { isBundledEngine, localSampleSvg } from "@/engines/localArt";
import { SvgArt } from "../Art";

const SAMPLES = 12;
const PREVIEW_MAX_BYTES = 512 * 1024;

/** Fixed, public seeds: the same samples for every visitor, none of them a token of the drop. */
export function previewSeedInput(cid: string, i: number): string {
  return `sinopia|mint-preview|v1|${cid}|${i}`;
}

export function showPreview(c: Collection): boolean {
  return c.mode !== "open" && c.state !== "final" && isBundledEngine(c.engineID);
}

/**
 * Before the reveal a drop has no art to show: its tokens' seeds do not exist
 * yet. This panel shows what the engine draws, with the collection's own
 * parameters, from fixed sample seeds, drawn by the engine's copy in this
 * browser (byte-identical to the chain's). It says so on the panel.
 */
export function EnginePreview({ c }: { c: Collection }) {
  const [seeds, setSeeds] = useState<string[] | null>(null);
  const show = showPreview(c);
  useEffect(() => {
    if (!show) return;
    let alive = true;
    void Promise.all(Array.from({ length: SAMPLES }, (_, i) => sha256Hex(previewSeedInput(c.id, i)))).then((s) => {
      if (alive) setSeeds(s);
    });
    return () => {
      alive = false;
    };
  }, [show, c.id]);
  const svgs = useMemo(
    () => (seeds ?? []).map((s) => localSampleSvg(c.engineID, c.params, s, PREVIEW_MAX_BYTES)).filter((x): x is string => Boolean(x)),
    [seeds, c.engineID, c.params],
  );
  if (!show) return null;
  // Three columns drifting in turn; each list is doubled so the loop has no seam.
  const cols = [0, 1, 2].map((k) => svgs.filter((_, i) => i % 3 === k));
  return (
    <section aria-labelledby="preview" className="panel flex flex-col gap-4 p-4 sm:p-6" data-testid="engine-preview">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="preview" className="font-semibold">
          What the engine draws
        </h2>
        <p className="font-mono text-xs text-muted">samples · not the drop&apos;s tokens</p>
      </div>
      <div className="preview-window relative grid h-[22rem] grid-cols-3 gap-2 overflow-hidden rounded-lg sm:gap-3" aria-hidden="true">
        {cols.map((list, k) => (
          <div key={k} className={`preview-col ${k === 1 ? "preview-col-up" : "preview-col-down"}`} style={{ animationDuration: `${46 + k * 7}s` }}>
            {[...list, ...list].map((svg, i) => (
              <SvgArt key={i} svg={svg} label="Engine sample" className="mb-2 sm:mb-3" />
            ))}
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-2">
        Drawn in your browser by this drop&apos;s engine with the collection&apos;s parameters, from fixed sample seeds; the
        engine&apos;s copy here matches the chain&apos;s byte for byte. The drop&apos;s own artworks are decided at the
        reveal.
      </p>
    </section>
  );
}
