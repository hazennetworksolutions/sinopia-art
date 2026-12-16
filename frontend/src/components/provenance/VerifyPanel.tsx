"use client";

import { useState } from "react";
import { describeError } from "@/chain/errors";
import { realms } from "@/chain/realms";
import { answeredHost, endpointHost, rpcEndpointCount } from "@/chain/rpc";
import type { Collection, Engine } from "@/chain/schemas";
import { plannedSteps, runVerification, type StepStatus, type VerifyStep } from "@/chain/verify";
import { useReducedMotion } from "../useReducedMotion";

const ICON: Record<StepStatus, { path: string; cls: string; label: string }> = {
  pending: { path: "M8 8h.01", cls: "text-muted", label: "Waiting" },
  running: { path: "M8 2a6 6 0 1 0 6 6", cls: "text-accent animate-spin", label: "Checking" },
  ok: { path: "m3.5 8.5 3 3 6-7", cls: "text-ok", label: "Passed" },
  fail: { path: "M4 4l8 8M12 4l-8 8", cls: "text-danger", label: "Failed" },
  skip: { path: "M3 8h10", cls: "text-muted", label: "Skipped" },
};

/** Independent node: the last configured RPC (a public one), unlike the page's primary. */
function independentEndpoint(): number {
  return Math.max(0, rpcEndpointCount() - 1);
}

export function VerifyPanel({ collection, engine, token }: { collection: Collection; engine: Engine | undefined; token?: { tid: string; displayedUri: string } }) {
  const reduced = useReducedMotion();
  const [steps, setSteps] = useState<VerifyStep[] | null>(null);
  const [result, setResult] = useState<"ok" | "fail" | "error" | null>(null);
  const [errorText, setErrorText] = useState("");

  const run = async () => {
    const planned = plannedSteps(Boolean(token));
    setSteps(planned);
    setResult(null);
    const endpoint = independentEndpoint();
    // A short beat before each network read makes the steps legible as they run.
    const beat = () => new Promise((r) => setTimeout(r, reduced ? 0 : 260));
    const paced = {
      provenance: (...a: Parameters<typeof realms.provenance>) => beat().then(() => realms.provenance(...a)),
      tokenSeed: (...a: Parameters<typeof realms.tokenSeed>) => beat().then(() => realms.tokenSeed(...a)),
      renderWith: (...a: Parameters<typeof realms.renderWith>) => beat().then(() => realms.renderWith(...a)),
    };
    try {
      const ok = await runVerification(
        paced,
        { collection, engine, token, endpoint, endpointHost: endpointHost(endpoint) },
        (id, status, detail) => {
          setSteps((prev) => prev?.map((s) => (s.id === id ? { ...s, status, detail } : s)) ?? null);
        },
      );
      setResult(ok ? "ok" : "fail");
    } catch (err) {
      setErrorText(describeError(err).detail);
      setResult("error");
      setSteps((prev) => prev?.map((s) => (s.status === "running" ? { ...s, status: "fail" } : s)) ?? null);
    }
  };

  const running = steps !== null && result === null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void run()} disabled={running}>
          {running ? "Recomputing…" : steps ? "Run again" : "Recompute from chain"}
        </button>
        <p className="text-xs text-muted">
          {realms.mode === "mock" ? (
            "Mock mode: reads the simulated chain; the hashing is real."
          ) : (
            <>
              Reads from <span className="font-mono">{answeredHost(independentEndpoint()) ?? endpointHost(independentEndpoint())}</span> and hashes everything in your browser.
            </>
          )}
        </p>
      </div>
      {steps && (
        <ol className="flex flex-col gap-2" aria-live="polite">
          {steps.map((s, i) => {
            const icon = ICON[s.status];
            return (
              <li key={s.id} className="flex gap-3 rounded-lg border border-line bg-ground p-3">
                <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                <svg viewBox="0 0 16 16" className={`mt-0.5 h-4 w-4 shrink-0 ${icon.cls}`} role="img" aria-label={icon.label}>
                  <path d={icon.path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <div className="min-w-0">
                  <p className="text-sm">{s.title}</p>
                  {s.detail && <p className={`mt-0.5 break-all font-mono text-xs ${s.status === "fail" ? "text-danger" : "text-muted"}`}>{s.detail}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {result === "ok" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok">Every check passed. What you see is what the chain computes.</p>}
      {result === "fail" && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">At least one check failed. Treat this item with caution.</p>}
      {result === "error" && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">Verification could not finish: {errorText}</p>}
    </div>
  );
}
