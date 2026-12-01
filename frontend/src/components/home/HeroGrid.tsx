"use client";

import { useEffect, useMemo, useState } from "react";
import { safeSvgUri, svgToDataUri } from "@/chain/sanitize";
import { chain } from "@/config/chain";
import { useEngines, useRenderPairs } from "@/data/hooks";
import { ENGINE_TWINS, GENESIS_ENGINE_ID, platformEngineId } from "@/engines/bundled";
import { showcaseSeeds } from "@/engines/showcase";
import { realms } from "@/chain/realms";
import { qevalUrl } from "@/chain/rpc";
import { gnoString } from "@/chain/gnoValue";
import { Skeleton } from "../states";
import { useReducedMotion } from "../useReducedMotion";
import { useHydrated } from "../useHydrated";

const TILES = 9;
const SWAP_MS = 5_000;

/**
 * One engine per tile, from the chain profile (`heroEngines`), repeated to
 * fill the grid. Only engines this site ships a TypeScript copy of: the copy
 * draws the first frame and stands in if the chain cannot render.
 */
const HERO_ENGINES: readonly string[] = (() => {
  const ids = chain.heroEngines.map(platformEngineId).filter((id) => ENGINE_TWINS[id] !== undefined);
  return ids.length > 0 ? ids : [GENESIS_ENGINE_ID];
})();
const engineOf = (i: number) => HERO_ENGINES[i % HERO_ENGINES.length]!;
/** The tile's curated seeds (engines/showcase.ts): the striking pieces it cycles through. */
const curatedOf = (i: number) => showcaseSeeds(engineOf(i).split("/").pop()!);

/** This site's copy of the engine: Render(seed, "") as core.RenderWith would, or null if it refuses. */
function localSvg(engineID: string, seed: string): string | null {
  try {
    return ENGINE_TWINS[engineID]?.render(seed, "") ?? null;
  } catch {
    return null;
  }
}

/**
 * The first frame's seeds: fixed, so the pre-rendered page already carries
 * nine artworks (drawn at build time by this site's byte-identical copies of
 * the hero engines) instead of empty boxes. The chain's own answers replace them
 * as they arrive; after that each tile cycles through its engine's curated
 * seeds (an engine without curated seeds gets random ones).
 */
const FALLBACK_SEEDS = [
  "e9b3305b078c4e69bc79a2ce8dddd4eb9aa57dbbee86055ac3d479406314a27c",
  "7808d59b8d42a6369c874adc5bd34455cf9608b6cc8a9a06ebbe4518ee5d043e",
  "8be312c3ae66aa9dd4e0884619c045434464920e4cb4cd71ca551da07912d28a",
  "5db3c337332e873528186a344750ebca602f7fcfe8e47ab77074ad84d9241e2d",
  "eee599a83e5f8ced70dbe68054d12d608ecace2d5005e73381dd791e11f46a85",
  "ea52d98ab0c540f0045edbae4e43062269880b03f695432185d5155ad8c01b99",
  "641c4f3f377729efac3418afc233d16333e5a881aefc0d8cd4200f2e03724e5f",
  "946564d18a6c54afd9c9a744ae197ed56523619aede0a71e1e916e3c30ca9ea2",
  "e9f63978789cdbd38eb43f5bf2af3b597c053307e709b1286473ba6a4a0c2bcd",
] as const;
const FIRST_SEEDS: readonly string[] = Array.from({ length: TILES }, (_, i) => {
  const curated = curatedOf(i);
  // Tiles that repeat an engine start further along its list.
  return curated.length > 0 ? curated[Math.floor(i / HERO_ENGINES.length) % curated.length]! : FALLBACK_SEEDS[i]!;
});
const FIRST_URIS: ReadonlyMap<string, string> = new Map(
  FIRST_SEEDS.flatMap((seed, i) => {
    const svg = localSvg(engineOf(i), seed);
    return svg === null ? [] : [[seed, svgToDataUri(svg)] as const];
  }),
);

function randomSeed(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

interface Layer {
  seed: string;
  uri: string | null;
  /** The pre-rendered first frame shows at once; later artworks fade in. */
  fade: boolean;
  /** React key: a seed can have two layers (this page's drawing, then the chain's). */
  n: number;
}

/** One tile: the previous artwork stays underneath while the next fades in. */
function Tile({ seed, svg, name }: { seed: string; svg: string | undefined; name: string }) {
  // Chain output is sanitized; the first frame's local drawing is this site's own engine copy.
  const uri = svg !== undefined ? safeSvgUri(svg) : (FIRST_URIS.get(seed) ?? undefined);
  const [layers, setLayers] = useState<Layer[]>(() => (uri !== undefined ? [{ seed, uri, fade: false, n: 0 }] : []));
  if (uri !== undefined && (layers.at(-1)?.seed !== seed || layers.at(-1)?.uri !== uri)) {
    // The chain's answer for a first-frame seed is the same picture: swap it in without a fade.
    setLayers([...layers.slice(-1), { seed, uri, fade: layers.at(-1)?.seed !== seed, n: (layers.at(-1)?.n ?? 0) + 1 }]);
  }
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="art-frame relative" role="img" aria-label={`Generative artwork from the ${name} engine`}>
        {layers.length === 0 && <Skeleton className="absolute inset-0" />}
        {layers.map((l) =>
          l.uri ? (
            // eslint-disable-next-line @next/next/no-img-element -- data URI
            <img key={l.n} src={l.uri} alt="" className={`${l.fade ? "anim-fade " : ""}absolute inset-0 h-full w-full`} />
          ) : null,
        )}
      </div>
      <span className="truncate font-mono text-[10px] uppercase tracking-[0.12em] text-muted sm:text-[11px]">{name}</span>
    </div>
  );
}

/**
 * Live hero: each tile is `core.RenderWith(<its engine>, "", seed)` evaluated
 * on a Gno.land node right now. If the chain cannot render (realms not deployed
 * or node down) the grid falls back to the local TypeScript port and says so.
 */
export function HeroGrid() {
  const hydrated = useHydrated();
  const reduced = useReducedMotion();
  // The first frame is the same on server and client; the rotation starts after hydration.
  const [seeds, setSeeds] = useState<string[]>(() => [...FIRST_SEEDS]);

  useEffect(() => {
    if (reduced || seeds.length === 0) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setSeeds((s) => {
        const next = [...s];
        const i = Math.floor(Math.random() * next.length);
        const curated = curatedOf(i);
        next[i] = curated.length > 1 ? curated[(curated.indexOf(next[i]!) + 1) % curated.length]! : randomSeed();
        return next;
      });
    }, SWAP_MS);
    return () => clearInterval(id);
  }, [reduced, seeds.length]);

  const pairs = useMemo(() => seeds.map((seed, i) => ({ engineID: engineOf(i), seed })), [seeds]);
  const results = useRenderPairs(pairs, "", hydrated);
  const { data: engines } = useEngines();
  const names = useMemo(() => {
    const byId = new Map((engines ?? []).map((e) => [e.id, e.manifest.name]));
    // Names come from the chain's manifests; until they load, the adapter name stands in.
    return Array.from({ length: TILES }, (_, i) => byId.get(engineOf(i)) ?? engineOf(i).split("/").pop()!);
  }, [engines]);
  const local = results.some((r) => r.isError);
  const answered = results.some((r) => r.data !== undefined);
  const svgs = useMemo(
    () => seeds.map((seed, i) => results[i]?.data ?? (results[i]?.isError ? (localSvg(engineOf(i), seed) ?? undefined) : undefined)),
    [seeds, results],
  );

  const sample = seeds[0];
  const sampleEngine = engineOf(0);
  const many = HERO_ENGINES.length > 1;
  return (
    <figure className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {Array.from({ length: TILES }, (_, i) => (
          <Tile key={i} name={names[i]!} seed={seeds[i] ?? ""} svg={seeds[i] ? svgs[i] : undefined} />
        ))}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {realms.mode === "mock" ? (
          <span>
            <span className="pill mr-2">mock</span>
            Simulated chain: once the realms are live, each tile is core.RenderWith evaluated on a Gno.land node.
          </span>
        ) : local ? (
          <span>
            <span className="pill mr-2">local preview</span>
            The chain could not render right now, so these come from this site’s TypeScript {many ? "copies of the engines" : "copy of the engine"}.
          </span>
        ) : !answered ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-muted" />
            Drawn by this page&apos;s {many ? `copies of ${HERO_ENGINES.length} engines` : "copy of the engine"} · asking a Gno.land node to compute the same pieces…
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-ok" />
              {many ? `${HERO_ENGINES.length} engines, computed` : "Computed"} just now by a Gno.land node · {chain.chainId}
            </span>
            {hydrated && sample && (
              <a
                className="link font-mono"
                href={qevalUrl(chain.realms.core, `RenderWith(${gnoString(sampleEngine)}, "", ${gnoString(sample)})`)}
                target="_blank"
                rel="noopener noreferrer"
              >
                re-run the query
              </a>
            )}
          </>
        )}
      </figcaption>
    </figure>
  );
}
