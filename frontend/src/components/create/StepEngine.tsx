"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { bpsText } from "@/chain/access";
import type { Engine } from "@/chain/schemas";
import { checkGenerativeSpec, uploadEngineId } from "@/chain/uploadTx";
import { useEngines } from "@/data/hooks";
import { qk } from "@/data/keys";
import { defaults, encodeParams, parseParamsSchema, type ParamValues, type ParsedSchema } from "@/engines/paramsSchema";
import { studioSeed } from "@/engines/studio";
import { EngineStatus } from "../Badges";
import { SafeText } from "../SafeText";
import { ErrorState, Skeleton } from "../states";
import { ParamsForm } from "../studio/ParamsForm";
import { PreviewGrid } from "../studio/PreviewGrid";
import { useDebounced } from "../useDebounced";
import { CreateAccessNotice, useCreateGate } from "./CreateAccess";
import { NavButtons, Notice, StepHeader } from "./ui";
import { stepNumber, useWizard } from "./WizardContext";
import { useWallet } from "@/wallet/WalletContext";

const PREVIEW = 12;

/** Engines a new collection may use: generative, not deprecated or superseded. */
export function usableEngines(list: Engine[] | undefined): Engine[] {
  return (list ?? []).filter((e) => e.id !== uploadEngineId() && e.status !== "deprecated" && e.status !== "superseded" && e.manifest.kind !== "media");
}

/**
 * Engines this wallet may pick in Create: open or licensed ones (core still
 * checks the licence), its own, or every engine on a core without policies.
 * Other authors' signature (closed) engines stay in the Studio for previews.
 */
export function creatableEngines(list: Engine[] | undefined, me: string | null): Engine[] {
  return usableEngines(list).filter((e) => !e.policy || e.policy !== "closed" || (me !== null && e.manifest.author === me));
}

/** Shown where a generative collection cannot be started because every engine is a signature engine. */
export function SignatureEnginesNote() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">Our engines are signature engines: their collections are released as Sinopia drops.</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/studio/" className="btn btn-ghost btn-sm">
          Browse the engines
        </Link>
        <Link href="/studio/write/" className="btn btn-ghost btn-sm">
          Write your own engine
        </Link>
      </div>
    </div>
  );
}

/** Params from a link ("" or the engine's JSON) as form values; anything that does not fit the schema falls back to the defaults. */
export function valuesFromParams(schema: ParsedSchema, params: string): ParamValues {
  const base = defaults(schema);
  if (!params) return base;
  try {
    const o = JSON.parse(params) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return base;
    const out: ParamValues = { ...base };
    for (const [k] of schema.props) {
      const v = (o as Record<string, unknown>)[k];
      if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") out[k] = v;
    }
    return encodeParams(schema, out) === params ? out : base;
  } catch {
    return base;
  }
}

export function StepEngine() {
  const w = useWizard();
  const engines = useEngines();
  const { account } = useWallet();
  const list = creatableEngines(engines.data, account?.address ?? null);
  const engine = list.find((e) => e.id === w.gen.engineID);
  // The React compiler memoizes this; parsing a schema is cheap either way.
  const schema = parseParamsSchema(engine?.manifest.paramsSchema ?? "{}");
  // Form values per engine; the first time an engine shows, they come from the wizard's params (a Studio link) or the defaults.
  const [valuesByEngine, setValuesByEngine] = useState<Record<string, ParamValues>>({});
  const values = engine ? (valuesByEngine[engine.id] ?? valuesFromParams(schema, w.gen.params)) : {};
  const params = engine ? encodeParams(schema, values) : "";
  const chainParams = useDebounced(params, 450);
  const gate = useCreateGate(engine?.id ?? "", chainParams);
  const seeds = useQuery({
    queryKey: [...qk.all(), "studioSeeds", 1],
    queryFn: () => Promise.all(Array.from({ length: PREVIEW }, (_, i) => studioSeed(1 + i))),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const pick = (id: string) => {
    const e = list.find((x) => x.id === id);
    const s = parseParamsSchema(e?.manifest.paramsSchema ?? "{}");
    w.setGen({ ...w.gen, engineID: id, params: encodeParams(s, valuesByEngine[id] ?? defaults(s)) });
  };
  const setValues = (v: ParamValues) => {
    if (!engine) return;
    setValuesByEngine((m) => ({ ...m, [engine.id]: v }));
    w.setGen({ ...w.gen, engineID: engine.id, params: encodeParams(schema, v) });
  };
  const err = engine ? checkGenerativeSpec({ engineID: engine.id, params, maxSupply: Math.max(1, w.gen.maxSupply) }) : "Choose an engine.";

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow={`Step ${stepNumber("generative", "engine")}`} title="Choose the engine and its parameters">
        Your parameters are frozen into the collection. Seeds are fixed after the sale, so the pictures below are samples of the style, not your
        collectors&apos; tokens.
      </StepHeader>

      {engines.isPending ? (
        <Skeleton className="h-40" label="Loading engines" />
      ) : engines.error ? (
        <ErrorState error={engines.error} onRetry={() => void engines.refetch()} compact />
      ) : list.length === 0 ? (
        usableEngines(engines.data).length > 0 ? (
          <SignatureEnginesNote />
        ) : (
          <Notice tone="warn">No generative engine is registered on this chain yet.</Notice>
        )
      ) : (
        <>
          <ul className="grid gap-2 sm:grid-cols-2">
            {list.map((e) => {
              const on = e.id === engine?.id;
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(e.id)}
                    className={`flex w-full flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${on ? "border-accent bg-accent-soft" : "border-line hover:border-line-strong"}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold">
                        <SafeText value={e.manifest.name} />
                      </span>
                      <EngineStatus engine={e} />
                    </span>
                    <span className="line-clamp-2 text-xs text-ink-2">
                      <SafeText value={e.manifest.description} />
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      v{e.manifest.version} · author fee {bpsText(e.effectiveFeeBps)} (waived for the author&apos;s own collections)
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {engine && (
            <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
              <div className="flex flex-col gap-3">
                <p className="eyebrow">Parameters</p>
                <ParamsForm schema={schema} values={values} onChange={setValues} />
                <p className="break-all font-mono text-[11px] text-muted">params = {params || "(none)"}</p>
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <p className="eyebrow">Samples rendered by the chain</p>
                {seeds.data ? (
                  <PreviewGrid key={`${engine.id}:${chainParams}`} engineID={engine.id} local={null} seeds={seeds.data} params={chainParams} />
                ) : (
                  <Skeleton className="h-32" label="Preparing samples" />
                )}
              </div>
            </div>
          )}
          <CreateAccessNotice gate={gate} />
        </>
      )}

      <NavButtons onBack={() => w.go("kind")} onNext={() => w.go("collection")} nextDisabled={Boolean(err) || Boolean(gate.blocked)} nextLabel="Collection details" />
    </div>
  );
}
