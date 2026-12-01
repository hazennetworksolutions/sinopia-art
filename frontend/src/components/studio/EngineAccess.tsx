"use client";

import { useState, type ReactNode } from "react";
import { bpsText, classifyRefusal, licenceFeeBps, parseLicenceFee, parseMaxCollections, POLICY_EXPLAINER, POLICY_LABEL, refusalMessage } from "@/chain/access";
import { planGrantLicence, planRevokeLicence, planSetEnginePolicy } from "@/chain/actions";
import { isAddress } from "@/chain/gnoValue";
import { EnginePolicy as EnginePolicyEnum, type Engine, type EnginePolicy } from "@/chain/schemas";
import { useCreateRefusal, useLicence, useLicences } from "@/data/hooks";
import { qk } from "@/data/keys";
import { useTx } from "@/data/useTx";
import { useWallet } from "@/wallet/WalletContext";
import { Address } from "../Address";
import { EnginePolicyBadge } from "../Badges";
import { TxStatus } from "../TxStatus";

/**
 * Engine access policy in Studio (sinopia4 core, I-19;
 * docs/mainnet/engine-access-policy.md). Core judges who may create in
 * CreateCollection; these panels only read core.CreateRefusal / Licence(s)
 * to say so before anyone starts, and give the engine's author the three
 * author-only calls. Rendered only when the engine JSON carries a policy
 * (sinopia4 profiles).
 */

function Note({ tone, title, children }: { tone: "ok" | "warn" | "danger" | "info"; title?: string; children: ReactNode }) {
  const cls =
    tone === "danger" ? "border-danger/50 bg-danger-soft" : tone === "warn" ? "border-accent/50 bg-accent-soft" : tone === "ok" ? "border-ok/50 bg-ok-soft" : "border-line bg-panel";
  return (
    <div role="status" className={`rounded-lg border p-3 text-sm ${cls}`}>
      {title && <p className={`font-semibold ${tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : "text-ink"}`}>{title}</p>}
      <div className="text-ink-2">{children}</div>
    </div>
  );
}

/**
 * "Can I create a collection with this engine and these params?" — for every
 * visitor. Without a wallet only the policy is shown (nothing is blocked).
 */
export function CreateAccess({ engine, params }: { engine: Engine; params: string }) {
  const { account } = useWallet();
  const me = account?.address ?? null;
  const policy = engine.policy;
  const refusal = useCreateRefusal(policy ? engine.id : undefined, me, params);
  const licence = useLicence(policy === "licensed" ? engine.id : undefined, me);
  if (!policy) return null;
  const isAuthor = me === engine.manifest.author;
  const r = refusal.data != null ? classifyRefusal(refusal.data) : null;
  const why = r ? refusalMessage(r) : null;
  const l = licence.data;

  return (
    <div className="panel flex flex-col gap-3 p-4" aria-labelledby="access-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id="access-title" className="eyebrow">
          Who may create with it
        </p>
        <EnginePolicyBadge policy={policy} />
      </div>
      <p className="text-xs text-muted">
        {POLICY_EXPLAINER[policy]} Checked once, at creation; later policy changes never affect existing collections. Params identical to another
        creator&apos;s are always refused (empty params are exempt).
      </p>
      {!me ? (
        <p className="text-xs text-muted">Connect a wallet to check whether you may create with this engine.</p>
      ) : refusal.isPending ? (
        <p className="text-xs text-muted">Checking with core…</p>
      ) : refusal.error ? (
        <p className="text-xs text-danger">Could not read core.CreateRefusal; core still judges at creation.</p>
      ) : why ? (
        <Note tone="danger" title="You cannot create with this engine now">
          {why}
        </Note>
      ) : (
        <Note tone="ok" title={isAuthor ? "You are the author" : "You may create with this engine and these params"}>
          {isAuthor
            ? "Every policy allows the author; your own collections pay no engine fee."
            : l && policy === "licensed"
              ? `Your licence: ${l.used} of ${l.maxCollections} collections used; engine fee ${bpsText(licenceFeeBps(l, engine.manifest.feeBps))} of each sale${
                  l.feeBps !== -1 ? ` (licence fee, instead of the manifest's ${bpsText(engine.manifest.feeBps)})` : " (the manifest fee)"
                }, fixed into each collection at creation and capped by the platform at Launch.`
              : `Engine fee ${bpsText(engine.manifest.feeBps)} of each sale goes to the author.`}
        </Note>
      )}
    </div>
  );
}

const PAGE = 20;

/** Policy and licences of an engine, for its author's wallet only. */
export function LicencePanel({ engine }: { engine: Engine }) {
  const { account } = useWallet();
  const tx = useTx();
  const [policy, setPolicy] = useState<EnginePolicy | "">("");
  const [holder, setHolder] = useState("");
  const [maxText, setMaxText] = useState("1");
  const [feeText, setFeeText] = useState("");
  const [offset, setOffset] = useState(0);
  const isAuthor = Boolean(account && engine.policy && account.address === engine.manifest.author);
  const list = useLicences(engine.id, offset, PAGE, isAuthor);
  if (!isAuthor || !engine.policy) return null;

  const id = engine.id;
  const invalidate = [qk.access(id), qk.engines(), qk.engine(id)];
  const retired = engine.status === "deprecated" || engine.status === "superseded";
  const nextPolicy = policy || engine.policy;
  const max = parseMaxCollections(maxText);
  const fee = parseLicenceFee(feeText);
  const holderOk = isAddress(holder.trim()) && holder.trim() !== account!.address;
  const rows = list.data ?? [];

  return (
    <div className="panel flex flex-col gap-4 p-4" aria-labelledby="licences-title">
      <div>
        <p id="licences-title" className="eyebrow">
          Your engine: access
        </p>
        <p className="mt-1 text-xs text-muted">
          Only you (the manifest author) can change these. {engine.licences ?? 0} live licence{engine.licences === 1 ? "" : "s"}. Licences count only while the
          policy is “licensed”.
        </p>
      </div>
      {retired && <Note tone="warn">This engine is {engine.status}: its policy and licences can no longer change; revoking still works.</Note>}

      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!tx.busy && nextPolicy !== engine.policy) void tx.start((caller) => planSetEnginePolicy(caller, id, nextPolicy), invalidate);
        }}
      >
        <label htmlFor="policy" className="text-sm">
          Policy
        </label>
        <div className="flex gap-2">
          <select id="policy" className="field min-w-0" value={nextPolicy} onChange={(e) => setPolicy(e.target.value as EnginePolicy)} disabled={retired}>
            {EnginePolicyEnum.options.map((p) => (
              <option key={p} value={p}>
                {POLICY_LABEL[p]}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary btn-sm" disabled={retired || tx.busy || nextPolicy === engine.policy}>
            Set
          </button>
        </div>
      </form>

      <form
        className="flex flex-col gap-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!tx.busy && holderOk && max !== null && fee !== null) {
            void tx.start((caller) => planGrantLicence(caller, id, holder.trim(), max, fee), invalidate);
          }
        }}
      >
        <p className="text-sm font-medium">Grant or update a licence</p>
        <label htmlFor="lic-holder" className="text-xs text-muted">
          Creator address
        </label>
        <input
          id="lic-holder"
          className="field font-mono text-xs"
          autoComplete="off"
          placeholder="g1…"
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
          aria-invalid={holder !== "" && !holderOk}
          disabled={retired}
        />
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="lic-max" className="text-xs text-muted">
              Max collections (1–1,000)
            </label>
            <input id="lic-max" className="field" inputMode="numeric" value={maxText} onChange={(e) => setMaxText(e.target.value)} aria-invalid={max === null} disabled={retired} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="lic-fee" className="text-xs text-muted">
              Engine fee % (blank = {bpsText(engine.manifest.feeBps)})
            </label>
            <input
              id="lic-fee"
              className="field"
              inputMode="decimal"
              placeholder="manifest fee"
              value={feeText}
              onChange={(e) => setFeeText(e.target.value)}
              aria-invalid={fee === null}
              disabled={retired}
            />
          </div>
        </div>
        <p className="text-xs text-muted">
          Fee 0–5%. Granting again updates the maximum and fee and keeps the used count. The fee is fixed into each of the holder’s collections when it is created.
        </p>
        <button type="submit" className="btn btn-ghost btn-sm self-start" disabled={retired || tx.busy || !holderOk || max === null || fee === null}>
          Grant licence
        </button>
      </form>

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <p className="text-sm font-medium">Licences</p>
        {list.isPending ? (
          <p className="text-xs text-muted">Loading…</p>
        ) : list.error ? (
          <p className="text-xs text-danger">Could not read core.Licences.</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-muted">{offset === 0 ? "No licences yet." : "No more licences."}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((l) => (
              <li key={l.holder} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="min-w-0">
                  <Address address={l.holder} />
                  <span className="ml-2 font-mono text-muted">
                    {l.used}/{l.maxCollections} · fee {l.feeBps === -1 ? `${bpsText(engine.manifest.feeBps)} (manifest)` : bpsText(l.feeBps)} · block {l.grantedHeight}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={tx.busy}
                  onClick={() => void tx.start((caller) => planRevokeLicence(caller, id, l.holder), invalidate)}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
        {(offset > 0 || rows.length === PAGE) && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))}>
              Previous
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={rows.length < PAGE} onClick={() => setOffset((o) => o + PAGE)}>
              Next
            </button>
          </div>
        )}
      </div>
      <TxStatus tx={tx} />
    </div>
  );
}
