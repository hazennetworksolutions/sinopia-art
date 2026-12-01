"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { blocksToDuration } from "@/chain/format";
import { CORE, planReserve, planSettle } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { StatePill } from "../Badges";
import { TxStatus } from "../TxStatus";
import { ErrorState, Skeleton } from "../states";
import { mockCreatorChain } from "./lib/mockChain";
import { CreatorRevealPanel } from "./CreatorReveal";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads, Notice, StepHeader } from "./ui";
import { stepNumber, useWizard } from "./WizardContext";

/** §12.5 step 9: the sale runs on the collection's own pages; after it closes, reveal your secret, then Finalize and Settle. */
export function StepAfter() {
  const w = useWizard();
  const tx = useCreatorTx();
  const qc = useQueryClient();
  const [reserve, setReserve] = useState(1);
  const info = useQuery({
    queryKey: [...ck.collection(w.cid), "after"],
    queryFn: async () => {
      // The upload adapter's status exists only for uploaded collections.
      const status = w.kind === "generative" ? Promise.resolve(null) : creatorReads.status(w.cid);
      const [c, st, h] = await Promise.all([creatorReads.collection(w.cid), status, creatorReads.height()]);
      return { c, st, h };
    },
    enabled: Boolean(w.cid),
    refetchInterval: 10_000,
  });

  if (!w.cid) return <Notice>Create and launch the collection first.</Notice>;
  if (info.isPending) return <Skeleton className="h-48" label="Reading the collection" />;
  if (info.error) return <ErrorState error={info.error} onRetry={() => void info.refetch()} compact />;
  const { c, st, h } = info.data;
  if (!c) return <Notice tone="danger">Collection #{w.cid} was not found.</Notice>;
  const reserveCap = Math.floor((c.maxSupply * CORE.maxReserveBps) / 10_000);

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow={`Step ${stepNumber(w.kind, "after")}`} title={`Sale and reveal of “${c.name}”`}>
        {st
          ? "Collectors mint on the collection's page. Until the reveal the site shows only the cover and the set composition."
          : "Collectors mint on the sale page. Seeds, and so artworks, are fixed by the reveal after the sale; until then tokens show a placeholder."}
      </StepHeader>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <StatePill state={c.state} />
        <span className="font-mono text-xs">
          {c.minted.toLocaleString("en-US")} / {c.maxSupply.toLocaleString("en-US")} minted
        </span>
        {st && <span className={`pill ${st.ready ? "border-ok/60 text-ok" : "border-danger/60 text-danger"}`}>{st.ready ? `ready · ${st.badge}` : `not ready · ${st.reason}`}</span>}
        {c.state === "scheduled" && c.startHeight > h && <span className="text-xs text-muted">sale starts in {blocksToDuration(c.startHeight - h)}</span>}
        <span className="ml-auto flex gap-3">
          <Link className="link" href={`/mint/?c=${c.id}`}>
            Sale page
          </Link>
          <Link className="link" href={`/collection/?c=${c.id}`}>
            Collection page
          </Link>
        </span>
      </div>

      {c.state === "draft" && <Notice tone="warn">Still a Draft: go back one step and launch it.</Notice>}

      {c.state === "scheduled" && (
        <div className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
          <p className="font-semibold">Optional: your creator reserve</p>
          <p className="text-ink-2">
            Up to 10% of the supply ({reserveCap} tokens), minted to you before the sale, after the beacon has committed.{" "}
            {st
              ? "Reserved tokens get shuffled artworks like every other token, so you can not keep a chosen piece."
              : "Reserved tokens get their seeds from the same reveal as every other token, so you can not pick a rare one."}
          </p>
          <div className="flex items-center gap-2">
            <input type="number" min={1} max={CORE.maxMintPerTx} className="field w-24" value={reserve} onChange={(e) => setReserve(Math.max(1, Math.min(CORE.maxMintPerTx, Math.floor(Number(e.target.value)) || 1)))} aria-label="Reserve count" />
            <button type="button" className="btn btn-ghost btn-sm" disabled={tx.busy} onClick={() => void tx.start((caller) => planReserve(caller, creatorReads, c.id, reserve), [ck.all()])}>
              Mint reserve
            </button>
          </div>
        </div>
      )}

      {MOCK_MODE && (c.state === "scheduled" || c.state === "minting") && (
        <button
          type="button"
          className="btn btn-ghost btn-sm self-start"
          onClick={() => {
            mockCreatorChain.endSale(c.id);
            void qc.invalidateQueries({ queryKey: ck.all() });
          }}
        >
          Mock: end the sale now
        </button>
      )}

      <CreatorRevealPanel c={c} memorySecret={w.secret} always />

      {c.state === "final" && (
        <Notice tone="ok" title="Revealed">
          <p>The artworks are now visible on the collection page and tokens can be traded.</p>
          {st && !st.settled && (
            <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={tx.busy} onClick={() => void tx.start((caller) => planSettle(caller, creatorReads, c.id), [ck.all()])}>
              Settle (optional: faster page loads)
            </button>
          )}
        </Notice>
      )}

      <TxStatus tx={tx} />
    </div>
  );
}
