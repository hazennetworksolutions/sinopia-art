"use client";

import { useState } from "react";
import { formatGnot } from "@/chain/format";
import { createMockPinner, createPinataPinner, createSignedUrlPinner, PinningError } from "@/chain/pinning";
import { LIMITS, onchainDepositOf, storagePriceUgnot } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { setStorageMode, type StorageMode } from "./lib/draft";
import { fmtBytes, NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

const MODES: { id: StorageMode; title: string; body: string }[] = [
  {
    id: "chain",
    title: "On-chain",
    body: `Every file is stored and checked in the chain itself. Nothing to host, nothing to expire. Caps: SVG ≤ 16 KiB, images ≤ 256 KiB, 4 MiB per set.`,
  },
  {
    id: "ipfs",
    title: "IPFS · hash-locked",
    body: "Files live on IPFS; the chain locks each file's sha256 and CID. Availability depends on pinning. Files up to 50 MiB.",
  },
  {
    id: "mixed",
    title: "Per file (mixed)",
    body: "Choose per file: small files on chain, large ones on IPFS. The collection shows a “Mixed” badge and a storage chip per token.",
  },
];

export function StepStorage() {
  const w = useWizard();
  const [jwt, setJwt] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const mode = w.draft.storageMode;
  const price = storagePriceUgnot();
  const onchainBytes = w.draft.artworks.filter((a) => a.storage === "chain").reduce((s, a) => s + a.file.size, 0);

  const applyKey = () => {
    setErr(null);
    try {
      w.setPinner(createPinataPinner(jwt));
    } catch (e) {
      setErr(e instanceof PinningError ? e.message : "The key could not be used.");
    } finally {
      setJwt(""); // never kept in component state longer than the click
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 2" title="Where do the files live?">
        On-chain storage costs a storage deposit of {price.toString()} ugnot per byte, plus ≈ 6.5% for the chain&apos;s 32 KiB segments: a 10 KB image ≈{" "}
        {formatGnot(onchainDepositOf(10_000))}, a 256 KiB one ≈ {formatGnot(onchainDepositOf(LIMITS.maxRasterBytes))}. Sealed data is never freed — the
        deposit is the price of permanence.
      </StepHeader>

      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="sr-only">Storage</legend>
        {MODES.map((m) => (
          <label key={m.id} className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-4 ${mode === m.id ? "border-accent bg-accent-soft" : "border-line hover:border-line-strong"}`}>
            <span className="flex items-center gap-2 font-semibold">
              <input type="radio" name="storage" value={m.id} checked={mode === m.id} onChange={() => w.setDraft((d) => setStorageMode(d, m.id))} />
              {m.title}
            </span>
            <span className="text-sm text-ink-2">{m.body}</span>
          </label>
        ))}
      </fieldset>

      {w.draft.artworks.length > 0 && (
        <p className="text-sm text-ink-2">
          With the files added so far: {fmtBytes(onchainBytes)} on chain ≈ <span className="font-mono">{formatGnot(onchainDepositOf(onchainBytes))}</span> storage deposit
          (records, store and collection costs are in the summary).
        </p>
      )}

      {mode !== "chain" && (
        <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
          <p className="font-semibold">Pinning for IPFS files</p>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-2">
            <li>
              <strong className="text-ink">Pin anywhere and paste the CID</strong> per file in the next step. Files ≤ 1 MiB get their CID computed here (raw
              block, <span className="font-mono">bafkrei…</span>) — pin exactly those bytes.
            </li>
            <li>
              <strong className="text-ink">Upload from this tab with your own Pinata key.</strong> The key stays in this tab&apos;s memory only: it is not saved,
              not logged and is forgotten when you leave or press “Forget key”. Files ≤ 1 MiB are sent as a CAR this site builds, so Pinata must keep the CID
              computed here.
            </li>
            <li className="text-muted">{createSignedUrlPinner().label}: you will not need an account of your own.</li>
          </ul>

          {w.pinner?.available ? (
            <Notice tone="ok" title={`Pinning ready: ${w.pinner.label}`}>
              <button type="button" className="link text-xs" onClick={() => w.setPinner(null)}>
                Forget key
              </button>
            </Notice>
          ) : MOCK_MODE ? (
            <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => w.setPinner(createMockPinner())}>
              Use mock pinning
            </button>
          ) : (
            <form
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                applyKey();
              }}
              autoComplete="off"
            >
              <div className="flex flex-1 flex-col gap-1">
                <label htmlFor="pinata-jwt" className="text-sm font-medium">
                  Pinata JWT (optional)
                </label>
                <input
                  id="pinata-jwt"
                  type="password"
                  className="field"
                  value={jwt}
                  onChange={(e) => setJwt(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  data-1p-ignore
                  data-lpignore="true"
                  placeholder="eyJ…"
                />
              </div>
              <button type="submit" className="btn btn-ghost btn-sm" disabled={!jwt.trim()}>
                Use this key
              </button>
            </form>
          )}
          {err && <p className="text-sm text-danger">{err}</p>}
          <p className="text-xs text-muted">
            Use a key scoped to file uploads only, and revoke it in Pinata when you are done. Gateways that check your files see your IP address.
          </p>
        </div>
      )}

      <NavButtons onBack={() => w.go("kind")} onNext={() => w.go("files")} nextLabel="Add files" />
    </div>
  );
}
