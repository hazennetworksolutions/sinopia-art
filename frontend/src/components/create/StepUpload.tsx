"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PreflightError } from "@/chain/errors";
import { attr } from "@/chain/indexer";
import { shortAddress } from "@/chain/format";
import {
  allArtworks,
  checkStoreMatches,
  planNewStore,
  planNextUpload,
  planTruncate,
  progressOf,
  reconcile,
  UploadMismatchError,
  uploadsDeployed,
  type LocalArtwork,
} from "@/chain/uploadTx";
import { chain, MOCK_MODE } from "@/config/chain";
import { useWallet } from "@/wallet/WalletContext";
import { TxStatus } from "../TxStatus";
import { ErrorState, Skeleton } from "../states";
import { linesOf, storeSpecOf } from "./lib/draft";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads, fmtBytes, NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-ink-2">{label}</span>
        <span className="font-mono">{pct.toFixed(0)}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function StepUpload() {
  const w = useWizard();
  const tx = useCreatorTx();
  const { account } = useWallet();
  const [auto, setAuto] = useState(true);
  const [resume, setResume] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const spec = storeSpecOf(w.draft);
  const lines = linesOf(w.draft);
  const local: LocalArtwork[] = w.draft.artworks.map((a, i) => ({ line: lines[i]!, bytes: a.file.bytes }));
  const fingerprint = `${lines.length}:${lines.map((l) => `${l.sha256.slice(0, 8)}${l.kind[0]}${l.editions}`).join("")}`.slice(0, 2_000);
  const blocked = !MOCK_MODE && !uploadsDeployed();

  const st = useQuery({
    queryKey: ck.progress(w.storeId, fingerprint),
    enabled: Boolean(w.storeId),
    queryFn: async () => {
      const store = await creatorReads.store(w.storeId);
      if (!store) return { store: null, progress: null, mismatch: null, meta: null };
      const onChain = await allArtworks(creatorReads, w.storeId, store.artworks);
      let mismatch: { message: string; keep: number } | null = null;
      try {
        reconcile(lines, onChain);
      } catch (e) {
        if (e instanceof UploadMismatchError) mismatch = { message: e.message, keep: e.keep };
        else throw e;
      }
      return { store, progress: progressOf(lines, onChain), mismatch, meta: checkStoreMatches(store, spec) };
    },
  });
  const data = st.data;
  const done = Boolean(data?.progress?.done) && !data?.mismatch && !data?.meta;
  const notMine = Boolean(account && data?.store && data.store.owner !== account.address);

  const startNext = () =>
    void tx.start(
      async (caller) => {
        const n = await planNextUpload(caller, creatorReads, w.storeId, local, spec);
        if (n.kind === "done") throw new PreflightError("Everything is already on chain — nothing left to upload.");
        return n.plan;
      },
      [ck.all()],
      () => {
        if (!auto) return;
        // After the hook releases its lock: re-read the chain, then prepare the next transaction (it still waits for your confirmation).
        setTimeout(async () => {
          const r = await st.refetch();
          if (r.data?.progress && !r.data.progress.done && !r.data.mismatch && !r.data.meta) startNext();
        }, 60);
      },
    );

  const createStore = () =>
    void tx.start((caller) => planNewStore(caller, spec), [ck.all()], (c) => {
      const ev = c.events.find((e) => e.type === "StoreCreated");
      const id = ev ? attr(ev, "store") : undefined;
      if (id && /^\d{1,10}$/.test(id)) {
        w.setStoreId(id);
        setNote(`Store #${id} created. Note this number: with it and the same files you can resume from any browser.`);
      } else {
        setNote("The store was created, but its number was not in the transaction's events. Find it in Adena's activity (StoreCreated) and enter it below.");
      }
    });

  const truncate = (keep: number) => void tx.start((caller) => planTruncate(caller, creatorReads, w.storeId, keep), [ck.all()]);

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 6" title="Upload to the chain">
        Progress is recorded on chain, so you can stop and resume any time, even from another browser, with the store number and the same files.
      </StepHeader>

      {blocked && (
        <Notice tone="warn" title={`Uploads are not live on ${chain.label} yet`}>
          Nothing can be signed from this step yet.
        </Notice>
      )}

      {!w.storeId ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
            <p className="font-semibold">1 · Create a draft store</p>
            <p className="text-sm text-ink-2">
              One transaction: the set&apos;s name ({spec.label ? `“${spec.label}”` : "—"}), {spec.traitTypes.length} trait type(s) and {spec.tiers.length} tier(s). A draft can
              still be changed (Truncate) until you seal it.
            </p>
            <button type="button" className="btn btn-primary self-start" disabled={tx.busy || blocked} onClick={createStore}>
              Create the store
            </button>
          </div>
          <form
            className="flex flex-col gap-2 rounded-xl border border-line p-4 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^[1-9]\d{0,9}$/.test(resume)) w.setStoreId(resume);
            }}
          >
            <div className="flex flex-1 flex-col gap-1">
              <label htmlFor="resume" className="text-sm font-medium">
                …or continue an existing store
              </label>
              <input id="resume" className="field" inputMode="numeric" value={resume} onChange={(e) => setResume(e.target.value.trim())} placeholder="Store number, e.g. 12" />
            </div>
            <button type="submit" className="btn btn-ghost btn-sm" disabled={!/^[1-9]\d{0,9}$/.test(resume)}>
              Continue store
            </button>
          </form>
        </div>
      ) : st.isPending ? (
        <Skeleton className="h-40" label="Reading the store from the chain" />
      ) : st.error ? (
        <ErrorState error={st.error} onRetry={() => void st.refetch()} compact />
      ) : !data?.store ? (
        <Notice tone="danger" title={`Store #${w.storeId} was not found on ${chain.label}`}>
          <button type="button" className="link" onClick={() => w.setStoreId("")}>
            Use another store
          </button>
        </Notice>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="pill">Store #{data.store.id}</span>
            <span className="pill">{data.store.sealed ? "Sealed" : "Draft"}</span>
            <span className="text-ink-2">
              owner <span className="font-mono">{shortAddress(data.store.owner)}</span>
            </span>
            {!data.store.sealed && (
              <button type="button" className="link ml-auto text-xs" onClick={() => w.setStoreId("")}>
                Use another store
              </button>
            )}
          </div>
          {notMine && <Notice tone="danger">This store belongs to {shortAddress(data.store.owner)}; connect that wallet to continue it.</Notice>}
          {data.meta && <Notice tone="danger">{data.meta}</Notice>}
          {data.mismatch && (
            <Notice tone="danger" title="The chain holds different records">
              <p>{data.mismatch.message}</p>
              {!data.store.sealed && (
                <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={tx.busy || blocked} onClick={() => truncate(data.mismatch!.keep)}>
                  Truncate the draft to {data.mismatch.keep} artwork(s) (storage refunded)
                </button>
              )}
            </Notice>
          )}
          {data.progress && (
            <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <Bar label={`Records declared: ${data.progress.declared} of ${data.progress.total}`} value={data.progress.declared} max={data.progress.total} />
              <Bar label={`Bytes on chain: ${fmtBytes(data.progress.bytesStored)} of ${fmtBytes(data.progress.bytesTotal)}`} value={data.progress.bytesStored} max={data.progress.bytesTotal} />
              <p className="text-xs text-muted">
                {done ? "Everything is on chain." : `${data.progress.txsLeft} transaction(s) left (each up to 4 calls and ~480 KiB).`}
              </p>
            </div>
          )}
          {data.store.sealed && !data.mismatch ? (
            <Notice tone="ok" title="This store is already sealed">
              <button
                type="button"
                className="btn btn-primary btn-sm mt-2"
                onClick={() => {
                  w.setSealed(true);
                  w.go("collection");
                }}
              >
                Continue to the collection
              </button>
            </Notice>
          ) : (
            !done && (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="btn btn-primary" disabled={tx.busy || blocked || notMine || Boolean(data.mismatch) || Boolean(data.meta)} onClick={startNext}>
                  {data.progress?.declared === 0 ? "Start the upload" : "Upload the next batch"}
                </button>
                <label className="flex items-center gap-2 text-xs text-ink-2">
                  <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                  Prepare the next transaction automatically (you still confirm each one)
                </label>
              </div>
            )
          )}
        </div>
      )}

      {note && <Notice>{note}</Notice>}
      <TxStatus tx={tx} />

      <NavButtons
        onBack={() => w.go("summary")}
        onNext={() => w.go(w.draft.artworks.some((a) => a.storage === "ipfs") ? "verify" : "seal")}
        nextDisabled={!done || Boolean(data?.store?.sealed)}
        nextLabel={w.draft.artworks.some((a) => a.storage === "ipfs") ? "Check IPFS files" : "Seal"}
      />
    </div>
  );
}
