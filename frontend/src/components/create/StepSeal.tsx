"use client";

import { useState } from "react";
import { planSeal, uploadsDeployed } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { TxStatus } from "../TxStatus";
import { composition, linesOf, slotsOf } from "./lib/draft";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads, NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

export function StepSeal() {
  const w = useWizard();
  const tx = useCreatorTx();
  const [typed, setTyped] = useState("");
  const phrase = `seal ${w.storeId}`;
  const lines = linesOf(w.draft);
  const ok = typed.trim().toLowerCase() === phrase;
  const blocked = !MOCK_MODE && !uploadsDeployed();
  const slots = slotsOf(w.draft);

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 8" title={`Seal store #${w.storeId}`}>
        Sealing freezes the set forever. Only a sealed store can be bound to a collection.
      </StepHeader>

      <div className="rounded-xl border border-line p-4 text-sm">
        <p className="font-semibold">What gets frozen</p>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-ink-2">
          <li>
            {lines.length} artwork(s) in this order, {slots.toLocaleString("en-US")} token slot(s) (editions summed)
          </li>
          <li>Tiers (creator-assigned): {composition(w.draft).map((r) => `${r.slots} ${r.tier || "no tier"}`).join(" · ") || "none"}</li>
          <li>Titles, trait values and each file&apos;s sha256 / CID</li>
        </ul>
      </div>

      <Notice tone="danger" title="This can not be undone">
        No one — you, the platform or an admin — can change, add or remove an artwork after sealing. If something is wrong, go back: a draft can still be truncated and
        fixed (its storage is refunded).
      </Notice>

      <div className="flex flex-col gap-1">
        <label htmlFor="seal-confirm" className="text-sm font-medium">
          Type <span className="font-mono">{phrase}</span> to confirm
        </label>
        <input id="seal-confirm" className="field max-w-xs" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
      </div>

      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={!ok || tx.busy || blocked || w.sealed}
        onClick={() =>
          void tx.start(
            (caller) => planSeal(caller, creatorReads, w.storeId, lines, (sha) => Boolean(w.verified[sha]?.ok)),
            [ck.all()],
            () => {
              w.setSealed(true);
              w.go("collection");
            },
          )
        }
      >
        {w.sealed ? "Sealed" : "Seal the store"}
      </button>
      <TxStatus tx={tx} />

      <NavButtons onBack={() => w.go(lines.some((l) => l.kind === "ipfs") ? "verify" : "upload")} onNext={w.sealed ? () => w.go("collection") : undefined} nextLabel="Collection" />
    </div>
  );
}
