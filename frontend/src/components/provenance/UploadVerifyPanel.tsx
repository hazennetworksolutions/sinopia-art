"use client";

import { useState } from "react";
import { describeError } from "@/chain/errors";
import type { VerifiedMedia } from "@/chain/ipfs";
import { assignToken, permKey } from "@/chain/perm";
import { realms } from "@/chain/realms";
import { answeredHost, endpointHost, rpcEndpointCount } from "@/chain/rpc";
import type { Artwork, Collection, RevealedArtwork } from "@/chain/schemas";
import type { StepStatus, VerifyStep } from "@/chain/verify";
import { storeIdOf, UPLOAD_PAGE } from "@/chain/upload";
import { useReducedMotion } from "../useReducedMotion";

/**
 * "Verify assignment" for uploaded collections (design §13): recomputes,
 * from a second RPC node, salt → K → slot → artwork → sha256 and compares
 * each step with what the adapter reported and what this page displays.
 * Replaces the generative re-render check, which does not apply here (the
 * adapter's RenderWith only yields its card).
 */

const ICON: Record<StepStatus, { path: string; cls: string; label: string }> = {
  pending: { path: "M8 8h.01", cls: "text-muted", label: "Waiting" },
  running: { path: "M8 2a6 6 0 1 0 6 6", cls: "text-accent animate-spin", label: "Checking" },
  ok: { path: "m3.5 8.5 3 3 6-7", cls: "text-ok", label: "Passed" },
  fail: { path: "M4 4l8 8M12 4l-8 8", cls: "text-danger", label: "Failed" },
  skip: { path: "M3 8h10", cls: "text-muted", label: "Skipped" },
};

const short = (h: string) => (h.length > 20 ? `${h.slice(0, 10)}…${h.slice(-8)}` : h);

export interface UploadToken {
  tid: string;
  artwork: RevealedArtwork | undefined;
  displayed: VerifiedMedia | undefined;
}

function planned(withToken: boolean): VerifyStep[] {
  const steps: VerifyStep[] = [
    { id: "salt", title: "Read the final salt from an independent node", status: "pending" },
    { id: "store", title: "Read the sealed artwork store and its slot table", status: "pending" },
  ];
  if (withToken) {
    steps.push(
      { id: "key", title: "Permutation key K = sha256(domain | collection | salt)", status: "pending" },
      { id: "slot", title: "Token’s slot recomputed with the 4-round Feistel shuffle", status: "pending" },
      { id: "artwork", title: "Slot maps to the same artwork and edition the adapter reports", status: "pending" },
      { id: "hash", title: "Artwork record’s sha256 equals the token’s", status: "pending" },
      { id: "bytes", title: "Displayed file hashes to that sha256", status: "pending" },
    );
  }
  return steps;
}

async function allArtworks(storeID: string, endpoint: number, total: number): Promise<Artwork[]> {
  const out: Artwork[] = [];
  for (let off = 0; off < total; off += UPLOAD_PAGE.artworks) out.push(...(await realms.storeArtworks(storeID, off, UPLOAD_PAGE.artworks, { endpoint })));
  return out;
}

export function UploadVerifyPanel({ collection: c, token }: { collection: Collection; token?: UploadToken }) {
  const reduced = useReducedMotion();
  const [steps, setSteps] = useState<VerifyStep[] | null>(null);
  const [result, setResult] = useState<"ok" | "fail" | "error" | null>(null);
  const [errorText, setErrorText] = useState("");
  const endpoint = Math.max(0, rpcEndpointCount() - 1);

  const run = async () => {
    setSteps(planned(Boolean(token)));
    setResult(null);
    let failed = false;
    const set = (id: string, status: StepStatus, detail?: string) => {
      if (status === "fail") failed = true;
      setSteps((prev) => prev?.map((s) => (s.id === id ? { ...s, status, detail } : s)) ?? null);
    };
    const beat = () => new Promise((r) => setTimeout(r, reduced ? 0 : 220));
    try {
      set("salt", "running");
      await beat();
      const prov = await realms.provenance(c.id, { endpoint });
      if (!prov.salt) {
        set("salt", "fail", "no final salt yet: the assignment does not exist before Final");
        throw new Error("not final");
      }
      set("salt", "ok", `salt ${short(prov.salt)}`);

      set("store", "running");
      await beat();
      const storeID = storeIdOf(c.params);
      if (!storeID) {
        set("store", "fail", `collection params are not "store:<id>"`);
        throw new Error("no store");
      }
      const store = await realms.uploadStore(storeID);
      const records = await allArtworks(storeID, endpoint, store.artworks);
      const slotEnds = records.map((r) => r.slotEnd);
      const sorted = slotEnds.every((v, i) => i === 0 || v > slotEnds[i - 1]!);
      const okStore = store.sealed && records.length === store.artworks && sorted && (slotEnds.at(-1) ?? 0) === c.maxSupply;
      set(
        "store",
        okStore ? "ok" : "fail",
        `store #${storeID}: ${store.sealed ? "sealed" : "NOT sealed"}, ${records.length} artworks, ${slotEnds.at(-1) ?? 0} slots for supply ${c.maxSupply}`,
      );

      if (token) {
        const a = token.artwork;
        set("key", "running");
        await beat();
        const key = await permKey(c.id, prov.salt);
        set("key", "ok", `K ${short(key)}`);

        set("slot", "running");
        await beat();
        const hit = await assignToken(c.id, prov.salt, Number(token.tid), slotEnds);
        if (!a) {
          set("slot", "fail", "the adapter returned no artwork for this token");
        } else {
          set("slot", hit.slot === a.slot ? "ok" : "fail", `slot ${hit.slot} (${hit.mode})${hit.slot === a.slot ? "" : `, adapter says ${a.slot}`}`);
        }

        set("artwork", "running");
        await beat();
        const same = a && hit.index === a.artwork && hit.edition === a.edition;
        set("artwork", same ? "ok" : "fail", `artwork #${hit.index + 1}, edition ${hit.edition}/${hit.editions}`);

        set("hash", "running");
        const rec = records[hit.index];
        set("hash", rec && a && rec.sha256 === a.sha256 ? "ok" : "fail", rec ? `record sha256 ${short(rec.sha256)}` : "record missing");

        if (token.displayed) {
          set("bytes", rec && token.displayed.sha256 === rec.sha256 ? "ok" : "fail", `shown file ${short(token.displayed.sha256)}`);
        } else {
          set("bytes", "skip", "the file is not displayed (still loading or not reachable)");
        }
      }
      setResult(failed ? "fail" : "ok");
    } catch (err) {
      if (failed) {
        setResult("fail");
      } else {
        setErrorText(describeError(err).detail);
        setResult("error");
      }
      setSteps((prev) => prev?.map((s) => (s.status === "running" ? { ...s, status: "fail" } : s.status === "pending" ? { ...s, status: "skip" } : s)) ?? null);
    }
  };

  const running = steps !== null && result === null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void run()} disabled={running || c.state !== "final"}>
          {running ? "Recomputing…" : steps ? "Run again" : token ? "Verify assignment" : "Verify the artwork set"}
        </button>
        <p className="text-xs text-muted">
          {c.state !== "final"
            ? "Available after the reveal: the assignment depends on the final salt."
            : realms.mode === "mock"
              ? "Mock mode: reads the simulated chain; the hashing and shuffle are real."
              : <>Reads from <span className="font-mono">{answeredHost(endpoint) ?? endpointHost(endpoint)}</span> and recomputes the shuffle in your browser.</>}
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
      {result === "ok" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok">Every check passed. This token’s artwork follows from the revealed salt and the sealed set.</p>}
      {result === "fail" && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">At least one check failed. Treat this item with caution.</p>}
      {result === "error" && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">Verification could not finish: {errorText}</p>}
    </div>
  );
}
