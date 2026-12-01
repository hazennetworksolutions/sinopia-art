"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Pinner } from "@/chain/pinning";
import { uploadsDeployed, type CollectionSpec } from "@/chain/uploadTx";
import { chain, MOCK_MODE } from "@/config/chain";
import { ErrorBoundary } from "../states";
import { draftProblems, EMPTY_DRAFT, type Draft } from "./lib/draft";
import type { VerifyResult } from "./lib/gateway";
import { StepAfter } from "./StepAfter";
import { StepCollection } from "./StepCollection";
import { StepEngine } from "./StepEngine";
import { StepFiles } from "./StepFiles";
import { StepKind } from "./StepKind";
import { StepLaunch } from "./StepLaunch";
import { StepSeal } from "./StepSeal";
import { StepStorage } from "./StepStorage";
import { StepSummary } from "./StepSummary";
import { StepTraits } from "./StepTraits";
import { StepUpload } from "./StepUpload";
import { StepVerify } from "./StepVerify";
import { GEN_STEPS, STEPS, WizardCtx, type GenerativeChoice, type StepId, type Wizard, type WizardKind } from "./WizardContext";

/**
 * /create. Until the upload realms are deployed and registered on this chain
 * (profile `uploadsDeployed`), the page says so and points to Studio for
 * generative collections; the wizard can still be looked at, with every
 * signing step off. Mock mode always runs the wizard against the mock chain.
 */
export function CreateWizard() {
  const q = useSearchParams();
  // From Studio's "Create a collection with this engine": /create/?engine=<path>&params=<encoded>
  const engine = q.get("engine") ?? "";
  const params = q.get("params") ?? "";
  const live = MOCK_MODE || uploadsDeployed();
  const [preview, setPreview] = useState(false);
  if (!live && !preview && !engine) return <UploadsComing onPreview={() => setPreview(true)} />;
  return <Wizard initialEngine={engine ? { engineID: engine, params, maxSupply: 100 } : null} />;
}

function UploadsComing({ onPreview }: { onPreview: () => void }) {
  return (
    <div className="wrap flex flex-col gap-8 py-10 md:py-14" data-testid="uploads-coming">
      <header>
        <p className="eyebrow">Create</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Uploaded collections are coming to {chain.label}</h1>
        <p className="mt-3 max-w-3xl text-sm text-ink-2">
          Soon you can sell your own SVG, PNG, WebP or JPEG files here, stored on chain or on IPFS and sealed as a set before the sale.
          Uploads are not live on {chain.label} yet, so nothing can be uploaded or signed from this page.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel flex flex-col gap-3 p-5">
          <p className="eyebrow">Available now</p>
          <h2 className="text-lg font-semibold">Generative collections</h2>
          <p className="text-sm text-ink-2">
            An engine on chain draws every token from its revealed seed. Nothing to upload or host.
          </p>
          <div className="mt-auto flex flex-wrap gap-3">
            <Link href="/studio/" className="btn btn-primary">
              Open Studio
            </Link>
            <Link href="/explore/" className="btn btn-ghost">
              Explore collections
            </Link>
          </div>
        </div>
        <div className="panel flex flex-col gap-3 p-5">
          <p className="eyebrow">Coming next</p>
          <h2 className="text-lg font-semibold">Your own artworks</h2>
          <ul className="list-disc pl-5 text-sm text-ink-2">
            <li>an honest storage badge: on-chain, IPFS · hash-locked, or mixed;</li>
            <li>your own tiers and traits, shown as the set&apos;s drop table before the sale;</li>
            <li>artworks shown after the reveal, every file checked against the chain.</li>
          </ul>
          <button type="button" className="btn btn-ghost mt-auto self-start" onClick={onPreview}>
            Look through the steps (signing stays off)
          </button>
        </div>
      </div>
    </div>
  );
}

function Wizard({ initialEngine }: { initialEngine: GenerativeChoice | null }) {
  const [kind, setKind] = useState<WizardKind>(initialEngine ? "generative" : "upload");
  const [gen, setGen] = useState<GenerativeChoice>(initialEngine ?? { engineID: "", params: "", maxSupply: 100 });
  const [step, setStep] = useState<StepId>(initialEngine ? "engine" : "kind");
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [storeId, setStoreId] = useState("");
  const [sealed, setSealed] = useState(false);
  const [verified, setVerified] = useState<Record<string, VerifyResult>>({});
  const [collection, setCollection] = useState<CollectionSpec>({ name: "", symbol: "", description: "", royaltyBps: 500 });
  const [cid, setCid] = useState("");
  const [secret, setSecret] = useState("");
  const [pinner, setPinnerState] = useState<Pinner | null>(null);
  const [strip, setStrip] = useState(true);
  const pinnerRef = useRef<Pinner | null>(null);
  const top = useRef<HTMLDivElement>(null);

  // The pinner may hold the artist's JWT: drop it when replaced or when the page goes away.
  const setPinner = (p: Pinner | null) => {
    if (pinnerRef.current && pinnerRef.current !== p) pinnerRef.current.dispose();
    pinnerRef.current = p;
    setPinnerState(p);
  };
  useEffect(() => () => pinnerRef.current?.dispose(), []);

  // Leaving with a secret or a key in memory loses it: ask first.
  useEffect(() => {
    const busy = Boolean(secret) || draft.artworks.length > 0;
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [secret, draft.artworks.length]);

  const go = (s: StepId) => {
    setStep(s);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const hasIpfs = draft.artworks.some((a) => a.storage === "ipfs");
  const problems = useMemo(() => draftProblems(draft), [draft]);
  const reachable: Record<StepId, boolean> = kind === "generative" ? {
    kind: true,
    engine: true,
    collection: Boolean(gen.engineID),
    launch: Boolean(cid),
    after: Boolean(cid),
    storage: false, files: false, traits: false, summary: false, upload: false, verify: false, seal: false,
  } : {
    kind: true,
    engine: false,
    storage: true,
    files: true,
    traits: draft.artworks.length > 0,
    summary: draft.artworks.length > 0 && problems.length === 0,
    upload: draft.artworks.length > 0 && problems.length === 0,
    verify: Boolean(storeId) && hasIpfs,
    seal: Boolean(storeId),
    collection: sealed,
    launch: Boolean(cid),
    after: Boolean(cid),
  };

  const w: Wizard = {
    kind, setKind, gen, setGen,
    draft, setDraft, storeId, setStoreId, sealed, setSealed, verified, setVerified,
    collection, setCollection, cid, setCid, secret, setSecret, pinner, setPinner, strip, setStrip, go,
  };

  // Until a kind is chosen only that step is listed: the rest differ between the two kinds.
  const choosing = step === "kind";
  const steps: readonly { id: StepId; label: string }[] = choosing ? STEPS.slice(0, 1) : kind === "generative" ? GEN_STEPS : STEPS;
  const index = steps.findIndex((s) => s.id === step);

  return (
    <WizardCtx.Provider value={w}>
      <div ref={top} className="wrap flex scroll-mt-20 flex-col gap-8 py-10 md:py-14">
        <header>
          <p className="eyebrow">Create</p>
          {step === "kind" ? (
            <>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">Launch a collection</h1>
              <p className="mt-3 max-w-3xl text-sm text-ink-2">
                Every transaction is shown here in words before Adena asks you to sign it.
              </p>
            </>
          ) : kind === "generative" ? (
            <>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">Launch a generative collection</h1>
              <p className="mt-3 max-w-3xl text-sm text-ink-2">
                Pick an engine, set its parameters, name the collection and open a sale. Seeds are fixed after the sale, so nobody, you included, can
                pick the rare ones. Two transactions to launch.
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight">Launch a collection of your own artworks</h1>
              <p className="mt-3 max-w-3xl text-sm text-ink-2">
                Upload your images, seal them as a set on {chain.label} and sell them. Which token gets which artwork is decided after the sale.
              </p>
            </>
          )}
          {MOCK_MODE && (
            <p className="mt-3 max-w-3xl text-xs text-muted">Mock mode: transactions are simulated in this tab and nothing reaches a chain or a pinning service.</p>
          )}
        </header>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label="Wizard steps" className="lg:sticky lg:top-24 lg:self-start">
            <ol className="flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
              {steps.map((s, i) => {
                const cur = s.id === step;
                const ok = reachable[s.id];
                return (
                  <li key={s.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => go(s.id)}
                      disabled={!ok}
                      aria-current={cur ? "step" : undefined}
                      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40 ${cur ? "bg-accent-soft text-accent" : "hover:bg-raised"}`}
                    >
                      <span className={`font-mono text-xs ${i < index ? "text-ok" : "text-muted"}`}>{String(i + 1).padStart(2, "0")}</span>
                      {s.label}
                    </button>
                  </li>
                );
              })}
            </ol>
            {choosing && <p className="mt-2 hidden px-3 text-xs text-muted lg:block">The next steps depend on the kind you pick.</p>}
          </nav>

          <section aria-live="polite" className="panel min-w-0 p-5 md:p-7">
            <ErrorBoundary>
              {step === "kind" && <StepKind />}
              {step === "engine" && <StepEngine />}
              {step === "storage" && <StepStorage />}
              {step === "files" && <StepFiles />}
              {step === "traits" && <StepTraits />}
              {step === "summary" && <StepSummary problems={problems} />}
              {step === "upload" && <StepUpload />}
              {step === "verify" && <StepVerify />}
              {step === "seal" && <StepSeal />}
              {step === "collection" && <StepCollection />}
              {step === "launch" && <StepLaunch />}
              {step === "after" && <StepAfter />}
            </ErrorBoundary>
          </section>
        </div>
      </div>
    </WizardCtx.Provider>
  );
}
