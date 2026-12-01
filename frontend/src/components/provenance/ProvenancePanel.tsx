"use client";

import { BADGE_EXPLAINER } from "@/chain/provenance";
import { chain } from "@/config/chain";
import type { Collection } from "@/chain/schemas";
import { isUploadCollection, useEngine, useProvenance } from "@/data/hooks";
import { Address } from "../Address";
import { FairnessBadge, isOperatorDrop, OPERATOR_DROP_EXPLAINER } from "../Badges";
import { ErrorState, Skeleton } from "../states";
import { UploadVerifyPanel, type UploadToken } from "./UploadVerifyPanel";
import { VerifyPanel } from "./VerifyPanel";

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="break-all font-mono text-xs text-ink-2">{value ?? <span className="text-muted">not revealed</span>}</dd>
    </div>
  );
}

export function ProvenancePanel({
  collection,
  token,
  uploadToken,
}: {
  collection: Collection;
  token?: { tid: string; displayedUri: string };
  /** Uploaded collections: the token's adapter record and the verified file on screen. */
  uploadToken?: UploadToken;
}) {
  const prov = useProvenance(collection.id);
  const engine = useEngine(collection.engineID);

  if (prov.isPending) return <Skeleton className="h-64" label="Loading provenance" />;
  if (prov.error) return <ErrorState error={prov.error} onRetry={() => void prov.refetch()} compact />;
  const p = prov.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <FairnessBadge badge={p.badge} />
        <p className="text-sm text-ink-2">{BADGE_EXPLAINER[p.badge]}</p>
      </div>
      {isOperatorDrop(collection.id) && <p className="text-sm text-ink-2">Operator drop: {OPERATOR_DROP_EXPLAINER}</p>}
      {p.mode === "open" ? (
        <dl className="divide-y divide-line">
          <Row label="Mode" value="open — no commitments, no secrets, no creator reserve" />
          <Row label="Salt rule" value={`sha256("${p.domain ?? chain.provenanceDomain}|open|v1|${p.chainId}|${p.cid}")`} />
          <Row label="Salt" value={p.salt} />
        </dl>
      ) : (
        <dl className="divide-y divide-line">
          <Row label="Creator commit" value={p.creatorCommit} />
          <Row label="Creator secret" value={p.creatorSecret} />
          <Row label="Beacon commit" value={p.beaconCommit} />
          <Row label="Beacon secret" value={p.beaconSecret} />
          <Row label="Mint entropy" value={p.entropy} />
          <Row label="Salt" value={p.salt} />
        </dl>
      )}
      {p.reserves.length > 0 && (
        <div>
          <p className="eyebrow">Creator reserve</p>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {p.reserves.map((r) => (
              <li key={`${r.to}-${r.height}`}>
                {r.n} tokens to <Address address={r.to} /> at block <span className="font-mono">{r.height}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isUploadCollection(collection) ? (
        <UploadVerifyPanel collection={collection} token={uploadToken} />
      ) : (
        <VerifyPanel collection={collection} engine={engine.data} token={token} />
      )}
    </div>
  );
}
