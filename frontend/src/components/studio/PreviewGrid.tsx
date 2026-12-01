"use client";

import { useMemo } from "react";
import { useRenderWith } from "@/data/hooks";
import type { LocalEngine } from "@/engines/studio";
import { SvgArt } from "../Art";
import { useInView } from "../useInView";

function LocalTile({ engine, seed, params, i }: { engine: LocalEngine; seed: string; params: string; i: number }) {
  const svg = useMemo(() => engine.svg(seed, params), [engine, seed, params]);
  return <SvgArt svg={svg} label={`Local preview ${i + 1}`} />;
}

function ChainTile({ engineID, seed, params, i }: { engineID: string; seed: string; params: string; i: number }) {
  const [ref, visible] = useInView<HTMLDivElement>("100px", i < 20);
  const q = useRenderWith(engineID, params, seed, visible);
  return (
    <div ref={ref}>
      {q.isError ? (
        <div className="art-frame flex items-center justify-center p-2 text-center text-[10px] text-muted">render failed</div>
      ) : (
        <SvgArt svg={q.data} label={`Chain render ${i + 1}`} />
      )}
    </div>
  );
}

export function PreviewGrid({ engineID, local, seeds, params }: { engineID: string; local: LocalEngine | null; seeds: string[]; params: string }) {
  return (
    <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
      {seeds.map((seed, i) => (
        <li key={seed} title={`seed ${seed.slice(0, 12)}…`}>
          {local ? <LocalTile engine={local} seed={seed} params={params} i={i} /> : <ChainTile engineID={engineID} seed={seed} params={params} i={i} />}
        </li>
      ))}
    </ul>
  );
}
