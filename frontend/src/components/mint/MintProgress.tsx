"use client";

import { useEffect } from "react";
import { shortHash } from "@/chain/format";
import { mintedRange, mintSteps, retryAdvice, type MintStep } from "@/chain/mintFlow";
import { realms } from "@/chain/realms";
import type { Collection } from "@/chain/schemas";
import { chain } from "@/config/chain";
import type { useTx } from "@/data/useTx";
import { TxStatus } from "../TxStatus";
import { setLastMint } from "./lastMint";
import { MintSuccess } from "./MintSuccess";

type Tx = ReturnType<typeof useTx>;

const MARK: Record<MintStep["status"], { sym: string; tone: string; sr: string }> = {
  todo: { sym: "", tone: "border-line text-muted", sr: "not started" },
  active: { sym: "", tone: "border-accent text-accent", sr: "in progress" },
  done: { sym: "✓", tone: "border-ok bg-ok-soft text-ok", sr: "done" },
  error: { sym: "!", tone: "border-danger bg-danger-soft text-danger", sr: "failed" },
  unknown: { sym: "?", tone: "border-accent text-accent", sr: "not known yet" },
};

function Stepper({ steps }: { steps: MintStep[] }) {
  return (
    <ol className="flex flex-col gap-2" data-testid="mint-stepper">
      {steps.map((s) => {
        const m = MARK[s.status];
        return (
          <li key={s.id} className="flex items-start gap-3" aria-current={s.status === "active" ? "step" : undefined}>
            <span aria-hidden="true" className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${m.tone}`}>
              {s.status === "active" ? <span className="live-dot inline-block h-2 w-2 rounded-full bg-accent" /> : m.sym}
            </span>
            <div className="min-w-0">
              <p className={s.status === "todo" ? "text-muted" : ""}>
                {s.label}
                <span className="sr-only"> — {m.sr}</span>
              </p>
              {s.detail && <p className="text-xs text-muted">{s.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The mint transaction from "Continue in Adena" to the minted tokens. Before
 * that (connecting, pre-flight, the review summary) the shared TxStatus
 * panel is shown. Never says "minted" before the chain does; an unknown
 * outcome keeps the existing duplicate guard (no new signature until the
 * hash was looked up or the collector says they checked).
 */
export function MintProgress({ tx, c }: { tx: Tx; c: Collection }) {
  const { state } = tx;
  // Keep the confirmed mint outside this form: a mint that sells the collection out unmounts the form (MintView
  // switches to the sold-out / reveal view), and MintView shows the success panel from this store instead.
  const confirmed = state.phase === "confirmed" ? state : null;
  useEffect(() => {
    if (!confirmed) return;
    const pkgs = { mint: chain.realms.mint, core: chain.realms.core };
    setLastMint(c.id, { range: mintedRange(confirmed.events, c.id, pkgs), height: confirmed.height, hash: confirmed.hash });
  }, [confirmed, c.id]);
  if (state.phase === "idle") return null;
  if (state.phase === "connecting" || state.phase === "preparing" || state.phase === "review") return <TxStatus tx={tx} />;

  const range = state.phase === "confirmed" ? mintedRange(state.events, c.id, { mint: chain.realms.mint, core: chain.realms.core }) : null;
  // ready = the collection read back after the mint already counts the new tokens (or there is nothing more to wait for)
  const ready = state.phase === "confirmed" && (!range || c.minted >= range.last);
  const steps = mintSteps(state, ready);
  // A refusal before Adena opened (pre-flight, balance, network) has no steps to show.
  const reachedWallet = state.phase !== "failed" || Boolean(state.hash) || state.code === "rejected" || state.code === "pending-popup";

  return (
    <div role="status" aria-live="polite" className="mt-3 flex flex-col gap-4 rounded-lg border border-line bg-ground p-4 text-sm">
      {reachedWallet && <Stepper steps={steps} />}
      {(state.phase === "confirming" || state.phase === "awaiting-signature") && (
        <p className="text-xs text-muted">
          Keep this tab open. {state.phase === "confirming" && <span className="font-mono">{shortHash(state.hash)}</span>}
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
          <p className="text-xs text-muted">
            Do not mint again until you have checked: pressing Mint now shows this attempt again instead of opening Adena. Look in Adena’s activity, or check below.
          </p>
          <div className="flex flex-wrap gap-2">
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

      {state.phase === "failed" && <Failed tx={tx} title={state.title} detail={state.detail} hash={state.hash} code={state.code} />}

      {state.phase === "confirmed" && (
        <>
          {realms.mode === "mock" && <p className="text-xs text-muted">Simulated confirmation (mock mode).</p>}
          <MintSuccess c={c} range={range} height={state.height} hash={state.hash} onDone={tx.reset} />
        </>
      )}
    </div>
  );
}

function Failed({ tx, title, detail, hash, code }: { tx: Tx; title: string; detail: string; hash?: string; code?: Parameters<typeof retryAdvice>[0] }) {
  const advice = retryAdvice(code);
  return (
    <div className="flex flex-col gap-2" data-testid="mint-failed">
      <p className="font-semibold text-danger">{title}</p>
      <p className="text-ink-2">{detail}</p>
      <p className="text-ink-2">{advice.next}</p>
      {hash && <p className="font-mono text-xs text-muted">{shortHash(hash)}</p>}
      <button type="button" onClick={tx.reset} className={advice.safe ? "btn btn-ghost btn-sm self-start" : "link self-start text-xs"}>
        {advice.safe ? "Start again" : "Dismiss"}
      </button>
    </div>
  );
}
