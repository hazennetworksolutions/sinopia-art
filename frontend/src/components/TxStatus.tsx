"use client";

import { formatGnot, shortAddress, shortHash } from "@/chain/format";
import { realms } from "@/chain/realms";
import type { TxSummary } from "@/chain/summary";
import type { useTx } from "@/data/useTx";

type Tx = ReturnType<typeof useTx>;

const STEP_TEXT: Record<string, string> = {
  connecting: "Waiting for your wallet…",
  preparing: "Checking the chain, fees and your balance…",
  "awaiting-signature": "Approve the transaction in the Adena window…",
  confirming: "Broadcast. Waiting for the block…",
};

/** What the site asks Adena to sign, in words, before Adena is opened. */
function Review({ s, onConfirm, onCancel }: { s: TxSummary; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">Review before signing</p>
      <ul className="flex flex-col gap-2">
        {s.lines.map((l, i) => (
          <li key={i} className="rounded border border-line p-2">
            <p>{l.title}</p>
            <p className="mt-1 break-all font-mono text-xs text-muted">
              {l.realm}.{l.func}({l.args.map((a) => JSON.stringify(a)).join(", ")})
            </p>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-xs">
        <dt className="text-ink-2">Sent with the call</dt>
        <dd className="text-right font-mono">{formatGnot(s.sendUgnot)}</dd>
        <dt className="text-ink-2">Network fee (estimate; Adena shows the exact fee)</dt>
        <dd className="text-right font-mono">≤ {formatGnot(s.feeUgnot)}</dd>
        <dt className="text-ink-2">Storage deposit (estimate · cap)</dt>
        <dd className="text-right font-mono">
          ≈ {formatGnot(s.depositEstimateUgnot)} · ≤ {formatGnot(s.maxDepositUgnot)}
        </dd>
        <dt className="font-semibold">At most, in total</dt>
        <dd className="text-right font-mono font-semibold">{formatGnot(s.totalMaxUgnot)}</dd>
      </dl>
      <p className="text-xs text-muted">
        Signing as <span className="font-mono">{shortAddress(s.caller)}</span> on {s.network} (<span className="font-mono">{s.chainId}</span>)
        {s.site ? (
          <>
            {" "}
            from <span className="font-mono">{s.site}</span>
          </>
        ) : null}
        . Adena should show the same realm, function and amounts — if anything differs, reject it there.
      </p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={onConfirm}>
          Continue in Adena
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Live status of one transaction. Never says "done" before the chain does. */
export function TxStatus({ tx }: { tx: Tx }) {
  const { state } = tx;
  if (state.phase === "idle") return null;
  const text = STEP_TEXT[state.phase];
  return (
    <div role="status" aria-live="polite" className="mt-3 rounded-lg border border-line bg-ground p-3 text-sm">
      {text && (
        <p className="flex items-center gap-2 text-ink-2">
          <span aria-hidden="true" className="live-dot inline-block h-2 w-2 rounded-full bg-accent" />
          {text}
          {state.phase === "confirming" && <span className="font-mono text-xs">{shortHash(state.hash)}</span>}
        </p>
      )}
      {state.phase === "review" && <Review s={state.prepared.summary} onConfirm={() => void tx.confirm()} onCancel={tx.cancel} />}
      {state.phase === "confirmed" && (
        <p className="text-ok">
          {realms.mode === "mock" ? "Simulated confirmation" : `Confirmed in block ${state.height}`} · <span className="font-mono">{shortHash(state.hash)}</span>
        </p>
      )}
      {state.phase === "unknown" && (
        <div className="flex flex-col gap-2">
          <p className="font-semibold">Outcome not known yet</p>
          <p className="text-ink-2">
            {state.detail}
            {state.hash && (
              <>
                {" "}
                Hash <span className="font-mono">{shortHash(state.hash)}</span>.
              </>
            )}
          </p>
          <p className="text-xs text-muted">Do not sign it again until you have checked: open Adena’s activity, or check below.</p>
          <div className="flex gap-2">
            {state.hash && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void tx.recheck()}>
                Check again
              </button>
            )}
            <button type="button" className="link text-xs" onClick={tx.acknowledge}>
              I checked — start over
            </button>
          </div>
        </div>
      )}
      {state.phase === "failed" && (
        <div>
          <p className="font-semibold text-danger">{state.title}</p>
          <p className="text-ink-2">{state.detail}</p>
          {state.hash && <p className="font-mono text-xs text-muted">{shortHash(state.hash)}</p>}
        </div>
      )}
      {(state.phase === "confirmed" || state.phase === "failed") && (
        <button type="button" onClick={tx.reset} className="link mt-1 text-xs">
          Dismiss
        </button>
      )}
    </div>
  );
}
