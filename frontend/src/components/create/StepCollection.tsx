"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { attr } from "@/chain/indexer";
import { formatGnot } from "@/chain/format";
import { hasCore4Reads } from "@/chain/coreApi";
import { checkCollectionSpec, checkGenerativeSpec, CORE, planCreateBind, planCreateGenerative, uploadEngineId, uploadsDeployed } from "@/chain/uploadTx";
import { useEngine } from "@/data/hooks";
import { SafeText } from "../SafeText";
import { MOCK_MODE } from "@/config/chain";
import { useWallet } from "@/wallet/WalletContext";
import { TxStatus } from "../TxStatus";
import { CreateAccessNotice, useCreateGate } from "./CreateAccess";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads, Labeled, NavButtons, Notice, StepHeader } from "./ui";
import { stepNumber, useWizard, type Wizard } from "./WizardContext";

export function StepCollection() {
  const w = useWizard();
  return w.kind === "generative" ? <GenerativeCollection w={w} /> : <UploadCollection w={w} />;
}

/** Name, symbol, description, royalty and the soulbound switch: the same for both kinds. */
function CollectionFields({ w }: { w: Wizard }) {
  const c = w.collection;
  const set = (p: Partial<typeof c>) => w.setCollection({ ...c, ...p });
  return (
    <>
      <Labeled id="c-name" label="Collection name" hint="1–64 bytes, shown everywhere.">
        <input id="c-name" className="field" maxLength={64} value={c.name} onChange={(e) => set({ name: e.target.value })} />
      </Labeled>
      <Labeled id="c-symbol" label="Symbol" hint="1–11 of A–Z a–z 0–9 _ -">
        <input id="c-symbol" className="field" maxLength={11} value={c.symbol} onChange={(e) => set({ symbol: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") })} />
      </Labeled>
      <div className="md:col-span-2">
        <Labeled id="c-desc" label="Description" hint="Up to 1,024 bytes of plain text.">
          <textarea id="c-desc" className="field min-h-24 py-2" maxLength={1024} value={c.description} onChange={(e) => set({ description: e.target.value })} />
        </Labeled>
      </div>
      <Labeled
        id="c-roy"
        label="Royalty on resales (%)"
        hint={c.soulbound ? "0%: a non-transferable collection is never resold." : `0–${CORE.royaltyCapBps / 100}%, paid to you on every market sale.`}
      >
        <input
          id="c-roy"
          type="number"
          min={0}
          max={CORE.royaltyCapBps / 100}
          step={0.5}
          className="field"
          disabled={Boolean(c.soulbound)}
          value={c.royaltyBps / 100}
          onChange={(e) => set({ royaltyBps: Math.max(0, Math.min(CORE.royaltyCapBps, Math.round(Number(e.target.value) * 100) || 0)) })}
        />
      </Labeled>
      {hasCore4Reads() && (
        <label htmlFor="c-soulbound" className="flex items-start gap-2 text-sm md:col-span-2">
          <input
            id="c-soulbound"
            type="checkbox"
            className="mt-1"
            checked={Boolean(c.soulbound)}
            onChange={(e) => set(e.target.checked ? { soulbound: true, royaltyBps: 0 } : { soulbound: false })}
          />
          <span>
            <span className="font-medium">Non-transferable (soulbound)</span>
            <span className="block text-xs text-muted">
              For badges, attendance and membership: tokens stay with the wallet that minted them — no transfers, no market, no royalty. Owners may burn
              theirs after the reveal. Fixed forever at creation.
            </span>
          </span>
        </label>
      )}
    </>
  );
}

/** Resume a created collection by its number; `matches` says whether it is the one this wizard is making. */
function ResumeForm({ w, matches, what }: { w: Wizard; matches: (col: NonNullable<Awaited<ReturnType<typeof creatorReads.collection>>>) => boolean; what: string }) {
  const { account } = useWallet();
  const [resume, setResume] = useState("");
  const [resumeErr, setResumeErr] = useState<string | null>(null);
  const continueExisting = async () => {
    setResumeErr(null);
    const col = await creatorReads.collection(resume);
    if (!col) return setResumeErr(`Collection #${resume} does not exist.`);
    if (account && col.creator !== account.address) return setResumeErr("That collection belongs to another wallet.");
    if (!matches(col)) return setResumeErr(`Collection #${resume} is not made from ${what}.`);
    w.setCollection({ ...w.collection, name: col.name, symbol: col.symbol, description: col.description, royaltyBps: col.royaltyBps, soulbound: col.soulbound === true });
    if (w.kind === "generative") w.setGen({ ...w.gen, maxSupply: col.maxSupply });
    w.setCid(col.id);
  };
  return (
    <>
      <form
        className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void continueExisting();
        }}
      >
        <Labeled id="c-resume" label="Already created it?">
          <input id="c-resume" className="field" inputMode="numeric" value={resume} onChange={(e) => setResume(e.target.value.trim())} placeholder="Collection number" />
        </Labeled>
        <button type="submit" className="btn btn-ghost btn-sm" disabled={!/^[1-9]\d{0,8}$/.test(resume)}>
          Continue collection
        </button>
      </form>
      {resumeErr && <p className="text-sm text-danger">{resumeErr}</p>}
    </>
  );
}

function GenerativeCollection({ w }: { w: Wizard }) {
  const tx = useCreatorTx();
  const c = w.collection;
  const g = w.gen;
  const engine = useEngine(g.engineID || undefined);
  const fees = useQuery({ queryKey: ck.fees(), queryFn: () => creatorReads.fees(), staleTime: 60_000 });
  const err = checkCollectionSpec(c) ?? checkGenerativeSpec(g);
  const gate = useCreateGate(g.engineID, g.params);
  const feeBps = engine.data?.effectiveFeeBps ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow={`Step ${stepNumber("generative", "collection")}`} title="Create the collection">
        One transaction creates a Draft collection that draws with{" "}
        <span className="font-medium">{engine.data ? <SafeText value={engine.data.manifest.name} /> : "the chosen engine"}</span>
        {g.params ? " and your parameters" : ""}. Sale phases and the launch come next.
      </StepHeader>

      {w.cid ? (
        <Notice tone="ok" title={`Collection #${w.cid}`}>
          The Draft collection exists on chain with {g.maxSupply.toLocaleString("en-US")} tokens. Next: its sale phases and launch.
        </Notice>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <CollectionFields w={w} />
            <Labeled id="c-supply" label="Supply (tokens)" hint={`1–${CORE.maxSupply.toLocaleString("en-US")}. Fixed at creation; unsold tokens are never minted.`}>
              <input
                id="c-supply"
                type="number"
                min={1}
                max={CORE.maxSupply}
                className="field"
                value={g.maxSupply}
                onChange={(e) => w.setGen({ ...g, maxSupply: Math.max(0, Math.min(CORE.maxSupply, Math.floor(Number(e.target.value)) || 0)) })}
              />
            </Labeled>
          </div>
          {err && (c.name || c.symbol) && <p className="text-sm text-danger">{err}</p>}
          <CreateAccessNotice gate={gate} />
          <p className="text-xs text-muted">
            Sales are paid to this wallet (100%); royalties too.
            {feeBps > 0 && ` The engine's author receives ${feeBps / 100}% of each sale unless you are the author.`} Create fee{" "}
            {fees.data ? formatGnot(BigInt(fees.data.createFee)) : "…"}, refunded above the fee.
          </p>
          <button
            type="button"
            className="btn btn-primary self-start"
            disabled={Boolean(err) || tx.busy || Boolean(gate.blocked)}
            onClick={() =>
              void tx.start((caller) => planCreateGenerative(caller, creatorReads, g, c), [ck.all()], (done) => {
                const ev = done.events.find((e) => e.type === "CollectionCreated");
                const fromEvent = ev ? attr(ev, "cid") : undefined;
                const planned = (done.plan as { expectedCid?: string }).expectedCid;
                const cid = fromEvent && /^\d{1,9}$/.test(fromEvent) ? fromEvent : planned;
                if (cid) w.setCid(cid);
              })
            }
          >
            Create collection
          </button>
          <TxStatus tx={tx} />
          <ResumeForm w={w} what="this engine and these parameters" matches={(col) => col.engineID === g.engineID && col.params === g.params} />
        </>
      )}

      <NavButtons onBack={() => w.go("engine")} onNext={w.cid ? () => w.go("launch") : undefined} nextLabel="Sale & launch" />
    </div>
  );
}

function UploadCollection({ w }: { w: Wizard }) {
  const tx = useCreatorTx();
  const { account } = useWallet();
  const c = w.collection;
  const [resume, setResume] = useState("");
  const [resumeErr, setResumeErr] = useState<string | null>(null);
  const store = useQuery({ queryKey: ck.store(w.storeId), queryFn: () => creatorReads.store(w.storeId), enabled: Boolean(w.storeId) });
  const fees = useQuery({ queryKey: ck.fees(), queryFn: () => creatorReads.fees(), staleTime: 60_000 });
  const status = useQuery({ queryKey: ck.collection(w.cid), queryFn: () => creatorReads.status(w.cid), enabled: Boolean(w.cid) });
  const err = checkCollectionSpec(c);
  const gate = useCreateGate(uploadEngineId(), `store:${w.storeId}`);
  const blocked = (!MOCK_MODE && !uploadsDeployed()) || Boolean(gate.blocked);
  const set = (p: Partial<typeof c>) => w.setCollection({ ...c, ...p });

  const continueExisting = async () => {
    setResumeErr(null);
    const col = await creatorReads.collection(resume);
    if (!col) return setResumeErr(`Collection #${resume} does not exist.`);
    if (account && col.creator !== account.address) return setResumeErr("That collection belongs to another wallet.");
    if (col.engineID !== uploadEngineId() || col.params !== `store:${w.storeId}`) return setResumeErr(`Collection #${resume} is not made from store #${w.storeId}.`);
    w.setCollection({ ...c, name: col.name, symbol: col.symbol, description: col.description, royaltyBps: col.royaltyBps, soulbound: col.soulbound === true });
    w.setCid(col.id);
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 9" title="Create the collection">
        One transaction creates a Draft collection with one token per slot of store #{w.storeId} and binds the sealed store to it. Sale phases and the launch
        come next.
      </StepHeader>

      {w.cid ? (
        <Notice tone={status.data?.ready ? "ok" : "warn"} title={`Collection #${w.cid}`}>
          {status.isPending
            ? "Checking that the store is bound…"
            : status.data?.ready
              ? "The sealed set is bound and the supply matches: ready for its sale."
              : `Not ready: ${status.data?.reason || "unknown"}. Do not launch it until this is fixed.`}
        </Notice>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Labeled id="c-name" label="Collection name" hint="1–64 bytes, shown everywhere.">
              <input id="c-name" className="field" maxLength={64} value={c.name} onChange={(e) => set({ name: e.target.value })} />
            </Labeled>
            <Labeled id="c-symbol" label="Symbol" hint="1–11 of A–Z a–z 0–9 _ -">
              <input id="c-symbol" className="field" maxLength={11} value={c.symbol} onChange={(e) => set({ symbol: e.target.value.replace(/[^A-Za-z0-9_-]/g, "") })} />
            </Labeled>
            <div className="md:col-span-2">
              <Labeled id="c-desc" label="Description" hint="Up to 1,024 bytes of plain text.">
                <textarea id="c-desc" className="field min-h-24 py-2" maxLength={1024} value={c.description} onChange={(e) => set({ description: e.target.value })} />
              </Labeled>
            </div>
            <Labeled
              id="c-roy"
              label="Royalty on resales (%)"
              hint={c.soulbound ? "0%: a non-transferable collection is never resold." : `0–${CORE.royaltyCapBps / 100}%, paid to you on every market sale.`}
            >
              <input
                id="c-roy"
                type="number"
                min={0}
                max={CORE.royaltyCapBps / 100}
                step={0.5}
                className="field"
                disabled={Boolean(c.soulbound)}
                value={c.royaltyBps / 100}
                onChange={(e) => set({ royaltyBps: Math.max(0, Math.min(CORE.royaltyCapBps, Math.round(Number(e.target.value) * 100) || 0)) })}
              />
            </Labeled>
            {hasCore4Reads() && (
              <label htmlFor="c-soulbound" className="flex items-start gap-2 text-sm md:col-span-2">
                <input
                  id="c-soulbound"
                  type="checkbox"
                  className="mt-1"
                  checked={Boolean(c.soulbound)}
                  onChange={(e) => set(e.target.checked ? { soulbound: true, royaltyBps: 0 } : { soulbound: false })}
                />
                <span>
                  <span className="font-medium">Non-transferable (soulbound)</span>
                  <span className="block text-xs text-muted">
                    For badges, attendance and membership: tokens stay with the wallet that minted them — no transfers, no market, no royalty. Owners may burn
                    theirs after the reveal. Fixed forever at creation.
                  </span>
                </span>
              </label>
            )}
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Supply</span>
              <span className="font-mono">{store.data ? store.data.slots.toLocaleString("en-US") : "…"} tokens</span>
              <span className="text-xs text-muted">Fixed by the sealed store (one token per edition).</span>
            </div>
          </div>
          {err && (c.name || c.symbol) && <p className="text-sm text-danger">{err}</p>}
          <CreateAccessNotice gate={gate} />
          <p className="text-xs text-muted">
            Sales are paid to this wallet (100%); royalties too. Create fee {fees.data ? formatGnot(BigInt(fees.data.createFee)) : "…"}, refunded above
            the fee.
          </p>
          <button
            type="button"
            className="btn btn-primary self-start"
            disabled={Boolean(err) || tx.busy || blocked}
            onClick={() =>
              void tx.start((caller) => planCreateBind(caller, creatorReads, w.storeId, c), [ck.all()], (done) => {
                const ev = done.events.find((e) => e.type === "CollectionCreated");
                const fromEvent = ev ? attr(ev, "cid") : undefined;
                const planned = (done.plan as { expectedCid?: string }).expectedCid;
                const cid = fromEvent && /^\d{1,9}$/.test(fromEvent) ? fromEvent : planned;
                if (cid) w.setCid(cid);
              })
            }
          >
            Create collection + bind store
          </button>
          <TxStatus tx={tx} />

          <form
            className="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void continueExisting();
            }}
          >
            <Labeled id="c-resume" label="Already created it?">
              <input id="c-resume" className="field" inputMode="numeric" value={resume} onChange={(e) => setResume(e.target.value.trim())} placeholder="Collection number" />
            </Labeled>
            <button type="submit" className="btn btn-ghost btn-sm" disabled={!/^[1-9]\d{0,8}$/.test(resume)}>
              Continue collection
            </button>
          </form>
          {resumeErr && <p className="text-sm text-danger">{resumeErr}</p>}
        </>
      )}

      <NavButtons onBack={() => w.go("seal")} onNext={w.cid ? () => w.go("launch") : undefined} nextDisabled={!status.data?.ready} nextLabel="Sale & launch" />
    </div>
  );
}
