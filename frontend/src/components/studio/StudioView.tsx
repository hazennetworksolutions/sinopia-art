"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { Engine, TraitDistribution } from "@/chain/schemas";
import { describeError } from "@/chain/errors";
import { chain } from "@/config/chain";
import { useEngines, useRenderWith, useStudioTraits } from "@/data/hooks";
import { qk } from "@/data/keys";
import { defaults, encodeParams, parseParamsSchema, type ParamValues } from "@/engines/paramsSchema";
import { bundledFingerprint } from "@/engines/localArt";
import { engineFromParam, engineParamFor, GENESIS_LOCAL_RECORD, LOCAL_ENGINES, localPreviewable, platformEngineId, studioSeed } from "@/engines/studio";
import { Address } from "../Address";
import { EnginePolicyBadge, EngineStatus } from "../Badges";
import { SafeText } from "../SafeText";
import { EmptyState, ErrorBoundary, ErrorState, Skeleton } from "../states";
import { useDebounced } from "../useDebounced";
import { creatableEngines } from "../create/StepEngine";
import { useWallet } from "@/wallet/WalletContext";
import { CodeView } from "./CodeView";
import { CreateAccess, LicencePanel } from "./EngineAccess";
import { ParamsForm } from "./ParamsForm";
import { PreviewGrid } from "./PreviewGrid";
import { RarityChart } from "./RarityChart";

const N = 100;

function localDistribution(engineID: string, seeds: string[], params: string): TraitDistribution | null {
  const local = LOCAL_ENGINES[engineID];
  if (!local) return null;
  const counts: TraitDistribution["counts"] = {};
  for (const seed of seeds) {
    for (const t of local.traits(seed, params)) {
      const byType = (counts[t.trait_type] ??= {});
      byType[t.value] = (byType[t.value] ?? 0) + 1;
    }
  }
  return { n: seeds.length, counts };
}

function EngineInfo({ e }: { e: Engine }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">
          <SafeText value={e.manifest.name} />
        </h2>
        <span className="font-mono text-xs text-muted">v{e.manifest.version}</span>
        <EngineStatus engine={e} />
        {e.policy && <EnginePolicyBadge policy={e.policy} />}
      </div>
      <p className="text-sm text-ink-2">
        <SafeText value={e.manifest.description} />
      </p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <dt className="text-muted">Author</dt>
        <dd>
          <Address address={e.manifest.author} />
        </dd>
        <dt className="text-muted">License</dt>
        <dd className="font-mono">{e.manifest.license}</dd>
        <dt className="text-muted" title="Paid to the engine author on every primary and secondary sale of a collection by another creator; fixed at registration, snapshotted per collection at Launch, capped by the platform.">
          Author fee
        </dt>
        <dd className="font-mono">
          {e.manifest.feeBps / 100}% of each sale
          {e.effectiveFeeBps !== e.manifest.feeBps ? ` (capped to ${e.effectiveFeeBps / 100}% now)` : ""}
          {e.manifest.feeBps > 0 ? " · waived for the author's own collections" : ""}
        </dd>
        <dt className="text-muted">Living</dt>
        <dd>{e.manifest.living ? "yes — art changes as it is held" : "no"}</dd>
        {e.manifest.kind !== undefined && (
          <>
            <dt className="text-muted" title="svg: the art is the engine's SVG. media: the art is a file (PNG, WebP, JPEG, SVG or IPFS) that core checks before serving it.">Kind</dt>
            <dd>{e.manifest.kind === "media" ? `media (files up to ${Math.round((e.manifest.maxMediaBytes ?? 0) / 1024)} KiB)` : "svg"}</dd>
          </>
        )}
        {e.collections !== undefined && (
          <>
            <dt className="text-muted">Collections</dt>
            <dd className="font-mono">{e.collections}</dd>
          </>
        )}
        {e.licences !== undefined && (
          <>
            <dt className="text-muted" title="Live licences the author granted (they let other creators use the engine while its policy is licensed).">Licences</dt>
            <dd className="font-mono">{e.licences}</dd>
          </>
        )}
        {e.reservation !== undefined && e.reservation !== "" && (
          <>
            <dt className="text-muted" title="Only the reserved author can register this art; a copy registered by anyone else is refused or superseded.">Fingerprint reserved</dt>
            <dd>{e.reservation === "source" ? "in core's source (platform engine)" : "by commit–reveal reservation"}</dd>
          </>
        )}
        <dt className="text-muted">Fingerprint</dt>
        <dd className="truncate font-mono" title={e.fingerprint || undefined}>
          {e.fingerprint ? `${e.fingerprint.slice(0, 16)}…` : "not registered on this chain"}
        </dd>
      </dl>
    </div>
  );
}

export function StudioView() {
  const router = useRouter();
  const pathname = usePathname();
  const engineParam = useSearchParams().get("engine") ?? "";
  const engines = useEngines();
  const { account } = useWallet();
  // If the registry can not be read (realms not deployed, node down) Studio
  // still offers the genesis engine through its local port, and says so.
  const registryDown = Boolean(engines.error);
  const list = registryDown ? [GENESIS_LOCAL_RECORD] : engines.data;
  // No ?engine=: open on the first hero engine (a striking one), else the registry's first.
  const featured = chain.heroEngines.map(platformEngineId).find((id) => list?.some((e) => e.id === id));
  const wanted = engineFromParam(engineParam);
  const engine = list?.find((e) => e.id === wanted) ?? list?.find((e) => e.id === featured) ?? list?.[0];

  const schema = useMemo(() => parseParamsSchema(engine?.manifest.paramsSchema ?? "{}"), [engine]);
  const [valuesByEngine, setValuesByEngine] = useState<Record<string, ParamValues>>({});
  const values = (engine && valuesByEngine[engine.id]) ?? defaults(schema);
  const params = encodeParams(schema, values);
  const [from, setFrom] = useState(1);

  const bundled = engine ? (LOCAL_ENGINES[engine.id] ?? null) : null;
  // The local copy stands in only for the engine it is a copy of: a registered
  // engine's fingerprint must equal the copy's (never trusted by name), and
  // the params must be ones the copy's own validator accepts under the
  // registry's ParamsSchema. An unregistered record (registry down) has no
  // fingerprint and keeps the labelled local preview.
  const localFp = useQuery({
    queryKey: [...qk.all(), "bundledFingerprint", engine?.id ?? ""],
    queryFn: () => bundledFingerprint(engine!.id),
    enabled: Boolean(bundled && engine?.fingerprint),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
  });
  const fpPending = Boolean(bundled && engine?.fingerprint && localFp.data === undefined && !localFp.isError);
  const fpMismatch = Boolean(bundled && engine?.fingerprint && (localFp.isError || (localFp.data !== undefined && localFp.data !== engine.fingerprint)));
  const local = bundled && engine && !fpPending && !fpMismatch && localPreviewable(bundled, engine, params) ? bundled : null;
  const [preferChain, setPreferChain] = useState(false);
  const useLocal = Boolean(local) && !preferChain;
  // While the fingerprint check is pending nothing is fetched from the chain yet.
  const chainOn = !useLocal && !fpPending;
  const chainParams = useDebounced(params, 450);

  const seeds = useQuery({
    queryKey: [...qk.all(), "studioSeeds", from],
    queryFn: () => Promise.all(Array.from({ length: N }, (_, i) => studioSeed(from + i))),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const chainDist = useStudioTraits(chainOn ? engine?.id : undefined, chainParams, from, N);
  // One render decides whether chain mode can work at all before 100 tiles try.
  const probe = useRenderWith(engine?.id, chainParams, seeds.data?.[0], chainOn);
  const localDist = useMemo(
    () => (useLocal && engine && seeds.data ? localDistribution(engine.id, seeds.data, params) : null),
    [useLocal, engine, seeds.data, params],
  );
  const dist = useLocal ? localDist : chainDist.data;

  if (engines.isPending) return <div className="wrap py-14"><Skeleton className="h-96" label="Loading engines" /></div>;
  if (!engine) return <div className="wrap py-14"><EmptyState title="No engines registered">Once an artist registers an engine, you can explore it here.</EmptyState></div>;

  return (
    <div className="wrap flex flex-col gap-10 py-10 md:py-14">
      <header>
        <p className="eyebrow">Studio</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Engines</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-2">
          Try any engine with your own seeds and parameters. Our engines are signature engines: their collections are released as Sinopia drops.
        </p>
        <p className="mt-1 text-sm text-ink-2">
          Want to publish your own?{" "}
          <Link href="/studio/write/" className="link">
            Write an engine
          </Link>
        </p>
        {registryDown && (
          <p role="status" className="mt-4 max-w-3xl rounded-lg border border-line bg-panel p-3 text-sm text-ink-2">
            <strong className="text-ink">{describeError(engines.error).title}.</strong> The engine registry on {chain.label} could not be read, so only the
            platform’s Genesis engine is available, through this site’s local copy.{" "}
            <button type="button" className="link" onClick={() => void engines.refetch()}>
              Try again
            </button>
          </p>
        )}
      </header>

      {/* Mobile order: engine picker, previews, engine details and params, then distribution and code.
          Desktop: picker and details on the left; previews, distribution and code on the right. */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <div className="flex flex-col gap-1">
            <label htmlFor="engine" className="eyebrow">
              Engine
            </label>
            <select id="engine" className="field min-w-0" value={engine.id} onChange={(e) => router.replace(`${pathname}?engine=${encodeURIComponent(engineParamFor(e.target.value))}`)}>
              {(list ?? []).map((e) => (
                <option key={e.id} value={e.id} title={e.id}>
                  {`${e.manifest.name}${e.id.startsWith(`${chain.namespace}/engines/`) ? "" : ` · by ${e.manifest.author.slice(0, 7)}…${e.manifest.author.slice(-4)}`}`}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section aria-labelledby="previews" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="previews" className="font-semibold">
                {N} previews
              </h2>
              <div role="group" aria-label="Preview source" className="flex rounded-full border border-line-strong p-0.5 text-xs">
                <button type="button" aria-pressed={useLocal} disabled={!local} onClick={() => setPreferChain(false)} className="rounded-full px-3 py-1.5 disabled:opacity-40 aria-pressed:bg-accent aria-pressed:text-accent-ink">
                  Local preview
                </button>
                <button type="button" aria-pressed={!useLocal} onClick={() => setPreferChain(true)} className="rounded-full px-3 py-1.5 aria-pressed:bg-accent aria-pressed:text-accent-ink">
                  Chain render
                </button>
              </div>
            </div>
            {fpMismatch && (
              <p role="status" className="text-xs text-muted">
                This site’s copy of the engine does not match the fingerprint registered on {chain.label}, so previews come from the chain.
              </p>
            )}
            <p className="text-xs text-muted">
              {useLocal
                ? "Drawn in your browser by this site’s copy of the engine. Token pages always show the chain’s render."
                : "Each tile is rendered by a gno.land node."}
            </p>
            {fpPending ? (
              <Skeleton className="h-64" label="Checking the local copy" />
            ) : !useLocal && probe.error ? (
              <div role="status" className="panel flex flex-col items-start gap-2 p-5">
                <p className="font-semibold">Chain rendering is not available</p>
                <p className="text-sm text-ink-2">
                  {describeError(probe.error).detail}
                </p>
                {local && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreferChain(false)}>
                    Use the local preview
                  </button>
                )}
              </div>
            ) : seeds.data ? (
              <ErrorBoundary>
                <PreviewGrid engineID={engine.id} local={useLocal ? local : null} seeds={seeds.data} params={useLocal ? params : chainParams} />
              </ErrorBoundary>
            ) : (
              <Skeleton className="h-64" />
            )}
          </section>

        </div>

        <aside className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-2">
          <EngineInfo e={engine} />
          <div className="panel flex flex-col gap-4 p-4">
            <p className="eyebrow">Parameters</p>
            <ParamsForm schema={schema} values={values} onChange={(v) => setValuesByEngine((m) => ({ ...m, [engine.id]: v }))} />
            <p className="break-all font-mono text-[11px] text-muted">params = {params}</p>
          </div>
          {!registryDown && creatableEngines([engine], account?.address ?? null).length === 1 && (
            <Link
              href={`/create/?engine=${encodeURIComponent(engine.id)}${params ? `&params=${encodeURIComponent(params)}` : ""}`}
              className="btn btn-primary self-start"
            >
              Create a collection with this engine
            </Link>
          )}
          <CreateAccess key={`access-${engine.id}`} engine={engine} params={chainParams} />
          <LicencePanel key={`licences-${engine.id}`} engine={engine} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFrom((f) => f + N)}>
              New sample
            </button>
            <span className="self-center font-mono text-xs text-muted">
              seeds {from}–{from + N - 1}
            </span>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-start-3">
          <section aria-labelledby="dist" className="flex flex-col gap-3">
            <h2 id="dist" className="font-semibold">
              Trait distribution <span className="text-sm font-normal text-muted">over this sample</span>
            </h2>
            {!useLocal && probe.error ? (
              <p className="text-sm text-muted">Needs chain rendering — see above.</p>
            ) : dist ? (
              <RarityChart dist={dist} />
            ) : chainDist.error ? (
              <ErrorState error={chainDist.error} compact />
            ) : (
              <Skeleton className="h-48" label="Computing distribution" />
            )}
          </section>

          {engine.pkgPath && (
            <section aria-labelledby="code" className="flex flex-col gap-3">
              <h2 id="code" className="font-semibold">
                Engine code
              </h2>
              <CodeView pkgPath={engine.pkgPath} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
