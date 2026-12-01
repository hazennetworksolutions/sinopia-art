"use client";

import { useRef, useState } from "react";
import { buildSingleBlockCar, PinningError } from "@/chain/pinning";
import { ipfsGateways, tryParseCid } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { verifyOnGateways, type VerifyResult } from "./lib/gateway";
import { NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

const NEED = 2;

async function mockVerify(): Promise<VerifyResult> {
  await new Promise((r) => setTimeout(r, 250));
  return { ok: true, passed: ["mock-gateway-a", "mock-gateway-b"], attempts: [{ gateway: "mock-gateway-a", ok: true, reason: "hash matches (mock)" }, { gateway: "mock-gateway-b", ok: true, reason: "hash matches (mock)" }] };
}

/** §12.5 step 7: every IPFS file comes back byte-identical from two configured gateways before Seal. */
export function StepVerify() {
  const w = useWizard();
  const items = w.draft.artworks.map((a, i) => ({ a, i })).filter((x) => x.a.storage === "ipfs");
  const [running, setRunning] = useState(false);
  const [pinMsg, setPinMsg] = useState<Record<string, string>>({});
  const abort = useRef<AbortController | null>(null);
  const gateways = ipfsGateways();
  const allOk = items.every((x) => w.verified[x.a.file.sha256]?.ok);

  const verify = async (only?: string) => {
    setRunning(true);
    const ctl = new AbortController();
    abort.current = ctl;
    const todo = items.filter((x) => (only ? x.a.file.sha256 === only : !w.verified[x.a.file.sha256]?.ok));
    let next = 0;
    const worker = async () => {
      while (next < todo.length && !ctl.signal.aborted) {
        const { a } = todo[next++]!;
        const r = MOCK_MODE ? await mockVerify() : await verifyOnGateways({ cid: a.ipfsCid, sha256: a.file.sha256, size: a.file.size }, gateways, { need: NEED, signal: ctl.signal });
        w.setVerified((v) => ({ ...v, [a.file.sha256]: r }));
      }
    };
    await Promise.all([worker(), worker()]);
    setRunning(false);
  };

  const pin = async (i: number) => {
    const a = w.draft.artworks[i]!;
    const p = w.pinner;
    if (!p?.available) return;
    const parsed = tryParseCid(a.ipfsCid);
    if (!parsed || parsed.codec !== 0x55) {
      setPinMsg((m) => ({ ...m, [a.file.sha256]: "Only raw-block CIDs (files ≤ 1 MiB) can be pinned again from here: their CID is fixed by the bytes." }));
      return;
    }
    setPinMsg((m) => ({ ...m, [a.file.sha256]: "Uploading…" }));
    try {
      await p.pin({ kind: "car", name: a.file.name, root: a.ipfsCid, car: buildSingleBlockCar(parsed.bytes, a.file.bytes) });
      setPinMsg((m) => ({ ...m, [a.file.sha256]: "Pinned. Gateways may need a few minutes to find it." }));
    } catch (e) {
      setPinMsg((m) => ({ ...m, [a.file.sha256]: e instanceof PinningError ? e.message : "Pinning failed." }));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 7" title="Check the IPFS files">
        Before sealing, each IPFS file is downloaded through {NEED} of the platform&apos;s gateways and must match its sha256 on chain. Gateways see your IP
        address during these checks.
      </StepHeader>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" disabled={running || items.length === 0 || allOk} onClick={() => void verify()}>
          {running ? "Checking…" : allOk ? "All verified" : "Check all files"}
        </button>
        {running && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => abort.current?.abort()}>
            Stop
          </button>
        )}
      </div>

      <ol className="flex flex-col gap-2">
        {items.map(({ a, i }) => {
          const r = w.verified[a.file.sha256];
          return (
            <li key={a.file.key} className={`rounded-lg border p-3 text-sm ${r?.ok ? "border-ok/50" : r ? "border-danger/50" : "border-line"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted">#{i + 1}</span>
                <span className="font-semibold">{a.title || a.file.name}</span>
                <span className={`pill ${r?.ok ? "border-ok/60 text-ok" : r ? "border-danger/60 text-danger" : ""}`}>{r?.ok ? `verified via ${r.passed.join(" + ")}` : r ? "not verified" : "not checked"}</span>
                <span className="ml-auto flex gap-3">
                  <button type="button" className="link text-xs" disabled={running} onClick={() => void verify(a.file.sha256)}>
                    Check again
                  </button>
                  {w.pinner?.available && (
                    <button type="button" className="link text-xs" onClick={() => void pin(i)}>
                      Pin again
                    </button>
                  )}
                </span>
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-muted">{a.ipfsCid}</p>
              {r && !r.ok && (
                <ul className="mt-1 text-xs text-ink-2">
                  {r.attempts.map((x, k) => (
                    <li key={k}>
                      {x.gateway}: {x.reason}
                    </li>
                  ))}
                </ul>
              )}
              {pinMsg[a.file.sha256] && <p className="mt-1 text-xs text-ink-2">{pinMsg[a.file.sha256]}</p>}
            </li>
          );
        })}
      </ol>

      {!allOk && items.length > 0 && (
        <Notice tone="warn">
          Seal stays locked until every IPFS file is verified. Not found yet? Pin exactly these bytes (or use “Pin again” with your key), wait a few minutes, then check again.
        </Notice>
      )}

      <NavButtons onBack={() => w.go("upload")} onNext={() => w.go("seal")} nextDisabled={!allOk} nextLabel="Seal" />
    </div>
  );
}
