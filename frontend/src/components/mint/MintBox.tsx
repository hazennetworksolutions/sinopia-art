"use client";

import { useState } from "react";
import { formatGnot } from "@/chain/format";
import { planMint } from "@/chain/actions";
import { MAX_MINT_PER_TX } from "@/chain/msgs";
import { isDutch } from "@/chain/price";
import type { Collection, Phase } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { isUploadCollection, useBalance, useBeaconCommitment, useEligibility, useFees, useIpfsProbe, useMintedBy, useSetComposition, useUploadStatus } from "@/data/hooks";
import { qk } from "@/data/keys";
import { useTx } from "@/data/useTx";
import { useWallet } from "@/wallet/WalletContext";
import { IpfsProbeNote, NotReadyWarning, OddsUnavailableWarning } from "../collection/SetComposition";
import { CostBox, costFor } from "./CostBox";
import { MintProgress } from "./MintProgress";
import { useWalletStage, WalletGuide } from "./WalletGuide";

const PROOF_RE = /^(?:[0-9a-f]{64}(?:,[0-9a-f]{64}){0,31})?$/;

/**
 * Committed-beacon collections: core refuses every mint until the platform
 * beacon has committed its secret (it does so right after Launch), so the
 * form stays hidden — with a "waiting for the platform beacon" note — while
 * the commitment is missing or could not be read. `planMint` re-checks it.
 */
export function MintBox(props: { c: Collection; phase: Phase; unitPrice: number | undefined }) {
  const prov = useBeaconCommitment(props.c);
  if (props.c.beaconSource !== "committed" || prov.data?.beaconCommit) return <UploadGate {...props} />;
  return (
    <div className="panel flex flex-col gap-3 p-5" data-testid="beacon-gate">
      {prov.data ? (
        <>
          <p className="font-semibold">Waiting for the platform beacon</p>
          <p className="text-sm text-ink-2">
            Minting opens once the platform beacon commits its secret, usually within a minute of the launch. This box updates by itself.
          </p>
        </>
      ) : prov.isError ? (
        <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-4 text-sm text-danger">
          <p className="font-semibold">Not ready — do not mint</p>
          <p className="mt-1">Whether the platform beacon has committed could not be read from the chain, so minting stays off.</p>
          <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => void prov.refetch()}>
            Check again
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">Checking that the platform beacon has committed…</p>
      )}
    </div>
  );
}

/**
 * Uploaded collections (design §6, T14, upload review M1/L2): the mint UI is
 * shown only while `upload.Status.ready` (store sealed, bound to this
 * collection, supply == slots) AND the set composition (the odds) could be
 * read. Anything else — not ready, odds unreadable, still loading — hides
 * the form with the reason; `planMint` re-checks both right before signing.
 * Missing or wrong IPFS files found by the pre-sale probe are shown above the
 * form.
 */
function UploadGate(props: { c: Collection; phase: Phase; unitPrice: number | undefined }) {
  const upload = isUploadCollection(props.c);
  const status = useUploadStatus(props.c);
  const comp = useSetComposition(props.c);
  const probe = useIpfsProbe(props.c, status.data?.store || undefined, upload);
  if (!upload) return <MintForm {...props} />;
  if (status.data?.ready && comp.data) {
    return (
      <div className="flex flex-col gap-3">
        <IpfsProbeNote probe={probe.data} pending={false} />
        <MintForm {...props} />
      </div>
    );
  }
  if (status.data?.ready && comp.isError) {
    return (
      <div className="panel flex flex-col gap-3 p-5" data-testid="mint-gate">
        <OddsUnavailableWarning onRetry={() => void comp.refetch()} />
      </div>
    );
  }
  return (
    <div className="panel flex flex-col gap-3 p-5" data-testid="mint-gate">
      {status.data && !status.data.ready ? (
        <NotReadyWarning status={status.data} />
      ) : status.isError ? (
        <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-4 text-sm text-danger">
          <p className="font-semibold">Not ready — do not mint</p>
          <p className="mt-1">The readiness of this collection&apos;s artwork set could not be read from the chain, so minting stays off.</p>
          <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={() => void status.refetch()}>
            Check again
          </button>
        </div>
      ) : (
        <p className="text-sm text-muted">Checking that the artwork set is sealed, locked to this collection and its odds are readable…</p>
      )}
    </div>
  );
}

function MintForm({ c, phase, unitPrice: rawPrice }: { c: Collection; phase: Phase; unitPrice: number | undefined }) {
  // mint.Price is -1 when no phase covers the block; 0 is a free phase.
  const unitPrice = rawPrice !== undefined && rawPrice >= 0 ? rawPrice : undefined;
  const { account, switchNetwork } = useWallet();
  const stage = useWalletStage();
  const addr = account?.address;
  const [proof, setProof] = useState("");
  const elig = useEligibility(c.id, addr, proof);
  const minted = useMintedBy(c.id, addr);
  const balance = useBalance(stage === "ready" ? addr : undefined);
  const tx = useTx();
  const { data: fees } = useFees();
  const [count, setCount] = useState(1);

  const supplyLeft = c.maxSupply - c.minted;
  const cap = elig.data?.eligible ? Math.min(elig.data.remainingCap, MAX_MINT_PER_TX, supplyLeft) : 0;
  const n = Math.max(1, Math.min(count, cap || 1));
  const cost =
    unitPrice !== undefined
      ? costFor({ c, unitPrice, count: n, primaryBps: fees?.primaryBps, mintedBefore: addr ? minted.data : undefined, balance: balance.data ?? null })
      : null;
  const needsProof = phase.set.startsWith("merkle:");
  const proofOk = PROOF_RE.test(proof);
  const blockedByWallet = stage === "no-extension" || stage === "checking";
  const label =
    supplyLeft <= 0
      ? "Sold out"
      : stage === "no-extension"
        ? "Install Adena to mint"
        : stage === "wrong-network"
          ? `Switch to ${chain.label} to mint`
          : cost?.enough === false
            ? "Not enough GNOT"
            : addr
              ? `Mint ${n}`
              : "Connect & mint";

  return (
    <div className="panel flex flex-col gap-5 p-5" data-testid="mint-form">
      <div>
        <p className="eyebrow">Your price at this block</p>
        <p className="mt-1 font-mono text-3xl text-accent">{unitPrice === undefined ? "—" : unitPrice === 0 ? "Free" : formatGnot(unitPrice)}</p>
        <p className="mt-1 text-xs text-muted">
          {isDutch(phase)
            ? "You never pay more than this; if the price drops before inclusion, the difference is refunded."
            : "Fixed for this phase."}
        </p>
      </div>

      <div className="rounded-lg border border-line bg-ground p-4">
        {stage !== "ready" ? (
          <WalletGuide stage={stage} />
        ) : elig.isPending ? (
          <p className="text-sm text-muted">Checking eligibility…</p>
        ) : elig.error ? (
          <p className="text-sm text-danger">Could not check eligibility right now.</p>
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            <p className={elig.data.eligible ? "text-ok" : "text-danger"}>
              {elig.data.eligible ? "✓ Eligible" : "✗ Not eligible"} — {elig.data.reason || (phase.kind === "public" ? "public phase, anyone may mint" : "on the list for this phase")}
            </p>
            <p className="text-ink-2">
              You can mint{" "}
              <span className="font-mono">{elig.data.remainingCap >= Number.MAX_SAFE_INTEGER ? "any number" : elig.data.remainingCap}</span> more
              {minted.data !== undefined && (
                <>
                  {" "}
                  · already minted: <span className="font-mono">{minted.data}</span>
                </>
              )}
            </p>
            {!elig.data.eligible && /allowlist|not in/i.test(elig.data.reason) && (
              <p className="text-xs text-muted">Wrong account? Select the allowlisted account in Adena; this page follows it.</p>
            )}
          </div>
        )}
        {needsProof && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-ink-2">Allowlist proof</summary>
            <label htmlFor="proof" className="mt-2 block text-xs text-muted">
              Paste the proof for your address from the published snapshot.
            </label>
            <input id="proof" className="field mt-1" value={proof} onChange={(e) => setProof(e.target.value.trim().toLowerCase())} autoComplete="off" spellCheck={false} aria-invalid={!proofOk} />
            {!proofOk && <p className="mt-1 text-xs text-danger">A proof is a comma-separated list of 64-character hex hashes.</p>}
          </details>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span id="qty-label" className="text-sm">
          Quantity
        </span>
        <div role="group" aria-labelledby="qty-label" className="flex items-center rounded-full border border-line-strong">
          <button type="button" className="h-10 w-10 rounded-full text-lg disabled:opacity-40" onClick={() => setCount(n - 1)} disabled={n <= 1} aria-label="One fewer">
            −
          </button>
          <output aria-live="polite" className="w-8 text-center font-mono">
            {n}
          </output>
          <button type="button" className="h-10 w-10 rounded-full text-lg disabled:opacity-40" onClick={() => setCount(n + 1)} disabled={!cap || n >= cap} aria-label="One more">
            +
          </button>
        </div>
      </div>

      {cost && unitPrice !== undefined && (
        <CostBox cost={cost} count={n} unitPrice={unitPrice} primaryBps={fees?.primaryBps} engineFeeBps={c.engineFeeBps} connected={stage === "ready"} />
      )}

      <button
        type="button"
        className="btn btn-primary"
        disabled={
          tx.busy ||
          blockedByWallet ||
          unitPrice === undefined ||
          !proofOk ||
          (stage === "ready" && !elig.data?.eligible) ||
          supplyLeft <= 0 ||
          cost?.enough === false
        }
        onClick={() =>
          stage === "wrong-network"
            ? void switchNetwork()
            : void tx.start(
                (caller) => planMint(caller, { collection: c, count: n, maxUnitPrice: unitPrice!, proof }),
                (caller) => [qk.collection(c.id), qk.eligible(c.id, caller), qk.mintedBy(c.id, caller), qk.cards(c.id), qk.balance(caller)],
              )
        }
      >
        {label}
      </button>
      <MintProgress tx={tx} c={c} />
    </div>
  );
}
