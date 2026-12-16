"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { gnoString } from "@/chain/gnoValue";
import { sha256Hex } from "@/chain/provenance";
import { qevalUrl } from "@/chain/rpc";
import type { Engine } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { useEngines, useRenderWith } from "@/data/hooks";
import { qk } from "@/data/keys";
import { platformEngineId } from "@/engines/bundled";
import { bundledFingerprint, localSampleSvg } from "@/engines/localArt";
import { LOCAL_ENGINES, localPreviewable } from "@/engines/studio";
import { SvgArt } from "../Art";
import { ErrorState, Skeleton } from "../states";

const MAX_BYTES = 512 * 1024;

/** A fresh 32-byte seed in the chain's format (64 lowercase hex). */
export function randomSeed(rand: (a: Uint8Array) => Uint8Array = (a) => crypto.getRandomValues(a)): string {
  return Array.from(rand(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type Verdict = "pending" | "identical" | "different";

export function verdict(localHash: string | null, chainHash: string | null): Verdict {
  if (!localHash || !chainHash) return "pending";
  return localHash === chainHash ? "identical" : "different";
}

/** Engines the panel may offer: registered on this chain with a fingerprint, bundled in the site, empty params accepted. */
function offered(list: Engine[] | undefined): Engine[] {
  return (list ?? []).filter((e) => {
    const local = LOCAL_ENGINES[e.id];
    return Boolean(local && e.fingerprint && localPreviewable(local, e, ""));
  });
}

/**
 * The selected engine's local copy is used only when its fingerprint equals
 * the one core recorded at registration (never trusted by name). Checked for
 * the selected engine only, so the page opens at once.
 */
function useFingerprintOk(engine: Engine | undefined) {
  return useQuery({
    queryKey: [...qk.all(), "bundledFingerprint", engine?.id ?? ""],
    queryFn: () => bundledFingerprint(engine!.id),
    enabled: Boolean(engine),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    select: (fp) => fp === engine?.fingerprint,
  });
}

function useSha(svg: string | null | undefined): string | null {
  const [st, setSt] = useState<{ svg: string; h: string } | null>(null);
  useEffect(() => {
    let alive = true;
    if (svg) void sha256Hex(svg).then((h) => alive && setSt({ svg, h }));
    return () => {
      alive = false;
    };
  }, [svg]);
  return svg && st?.svg === svg ? st.h : null;
}

function Hash({ label, hash }: { label: string; hash: string | null }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="eyebrow">{label}</span>
      <code className="font-mono text-xs break-all text-ink-2">{hash ?? "…"}</code>
    </div>
  );
}

/**
 * Try without a wallet: pick an engine, draw a new seed, and compare what this
 * page draws with its own copy of the engine against what a Gno.land node
 * returns for the same input (core.RenderWith). Nothing is signed or sent;
 * the chain is asked only when the visitor presses the button.
 */
export function TryView() {
  const engines = useEngines();
  const list = offered(engines.data);
  const featured = chain.heroEngines.map(platformEngineId).find((id) => list.some((e) => e.id === id));
  const [picked, setPicked] = useState<string | null>(null);
  const engine = list.find((e) => e.id === picked) ?? list.find((e) => e.id === featured) ?? list[0];
  const [seed, setSeed] = useState<string | null>(null);
  const fp = useFingerprintOk(engine);
  const ready = fp.data === true;

  const engineId = engine?.id;
  const localSvg = useMemo(() => (engineId && seed && ready ? localSampleSvg(engineId, "", seed, MAX_BYTES) : null), [engineId, seed, ready]);
  const chainQ = useRenderWith(engine?.id, "", seed ?? undefined, Boolean(engine && seed && ready));
  const localHash = useSha(localSvg);
  const chainHash = useSha(chainQ.data);
  const v = verdict(localHash, chainHash);

  if (engines.error) return <ErrorState error={engines.error} onRetry={() => void engines.refetch()} />;
  if (engines.isPending) return <Skeleton className="h-96" label="Loading the engines" />;
  if (!engine) return <ErrorState error={new Error("No engine with a verified local copy is available right now.")} />;

  return (
    <div className="flex flex-col gap-8">
      <div className="panel flex flex-col gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="eyebrow">1 · Engine</span>
            <select
              className="field min-w-56"
              value={engine.id}
              onChange={(ev) => setPicked(ev.target.value)}
              aria-label="Engine"
            >
              {list.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.manifest.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="eyebrow">2 · Seed</span>
            <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => setSeed(randomSeed())}>
              {seed ? "New seed" : "Draw a seed"}
            </button>
          </div>
        </div>
        {fp.isPending && <p className="text-xs text-muted">Checking that this page&apos;s copy of the engine matches the one on chain…</p>}
        {fp.data === false && (
          <p className="text-sm text-ink-2">This engine&apos;s copy in the site does not match its fingerprint on chain, so it is not offered here. Pick another engine.</p>
        )}
        {seed && ready && (
          <p className="font-mono text-xs break-all text-muted">
            seed {seed}
          </p>
        )}
      </div>

      {!seed || !ready ? (
        <p className="text-ink-2">Press “Draw a seed”. Both sides below then draw the same seed with the same engine.</p>
      ) : (
        <>
          <div className="grid max-w-4xl grid-cols-1 gap-6 md:grid-cols-2">
            <figure className="flex flex-col gap-3">
              <figcaption className="eyebrow">This page · the engine&apos;s copy in your browser</figcaption>
              {localSvg ? <SvgArt svg={localSvg} label={`${engine.manifest.name}, drawn in the browser`} /> : <Skeleton className="aspect-square" label="Drawing" />}
            </figure>
            <figure className="flex flex-col gap-3">
              <figcaption className="eyebrow">A Gno.land node · core.RenderWith on {chain.chainId}</figcaption>
              {chainQ.isError ? (
                <ErrorState error={chainQ.error} onRetry={() => void chainQ.refetch()} />
              ) : chainQ.data ? (
                <SvgArt svg={chainQ.data} label={`${engine.manifest.name}, drawn by the chain`} />
              ) : (
                <div className="relative">
                  <Skeleton className="aspect-square" label="Asking a Gno.land node" />
                  <p className="absolute inset-x-0 bottom-4 px-4 text-center font-mono text-xs text-muted">The node is drawing it; heavier engines take a few seconds.</p>
                </div>
              )}
            </figure>
          </div>

          <div className="panel flex flex-col gap-4 p-4 sm:p-6" data-testid="try-verdict" data-verdict={v}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Hash label="sha256 · this page" hash={localHash} />
              <Hash label="sha256 · the chain" hash={chainHash} />
            </div>
            {v === "identical" && (
              <p className="text-lg font-semibold text-ok">✓ Byte-identical. The chain drew exactly what this page drew.</p>
            )}
            {v === "different" && (
              <p className="text-lg font-semibold text-danger">The two renders differ. The chain&apos;s render is the artwork; please tell us at hello@sinopia.land.</p>
            )}
            {v === "pending" && <p className="text-sm text-muted">Waiting for the node…</p>}
            <p className="text-sm text-ink-2">
              Same engine, same seed, two places: the TypeScript copy this site ships, and the Gno package on chain run by a node.
              Matching bytes mean anyone can predict and check every artwork, without trusting this website.{" "}
              <a
                className="link font-mono text-xs"
                href={qevalUrl(chain.realms.core, `RenderWith(${gnoString(engine.id)}, "", ${gnoString(seed)})`)}
                target="_blank"
                rel="noopener noreferrer"
              >
                run the query yourself
              </a>
            </p>
          </div>
        </>
      )}

      <p className="text-sm text-ink-2">
        Next: open any token from{" "}
        <Link href="/explore/" className="link">
          Explore
        </Link>{" "}
        and check it against the chain, or try every engine with your own parameters in the{" "}
        <Link href="/studio/" className="link">
          Studio
        </Link>
        .
      </p>
    </div>
  );
}
