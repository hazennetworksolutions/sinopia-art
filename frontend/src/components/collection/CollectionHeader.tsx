"use client";

import Link from "next/link";
import { endedEmpty } from "@/chain/drops";
import { formatGnot, formatInt } from "@/chain/format";
import { isSoulbound, type Collection } from "@/chain/schemas";
import { chain, gnowebUrl } from "@/config/chain";
import { formatBytes, storeIdOf } from "@/chain/upload";
import { isUploadCollection, useEngine, useFloor, useStorageBadge, useUploadStore } from "@/data/hooks";
import { Address } from "../Address";
import { EngineStatus, FairnessBadge, isOperatorDrop, OperatorDropBadge, SoulboundBadge, StatePill } from "../Badges";
import { ShareButtons } from "../Share";
import { shareTagline } from "../shareText";
import { SafeText } from "../SafeText";
import { StorageBadge } from "../StorageBadge";

export function CollectionHeader({ c }: { c: Collection }) {
  const { data: engine } = useEngine(c.engineID);
  const { data: floor } = useFloor(c.state === "final" ? c.id : "");
  const upload = isUploadCollection(c);
  const badge = useStorageBadge(c);
  const store = useUploadStore(upload ? badge.status.data?.store || storeIdOf(c.params) : null);
  const s = store.data;
  const storeDetail = s
    ? [s.onchainN ? `${s.onchainN} file${s.onchainN === 1 ? "" : "s"} on chain (${formatBytes(s.onchainBytes)})` : "", s.ipfsN ? `${s.ipfsN} on IPFS` : ""]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  const stats = [
    { label: "Minted", value: `${formatInt(c.minted)} / ${formatInt(c.maxSupply)}` },
    { label: "Floor", value: floor != null ? formatGnot(floor) : "—" },
    { label: "Royalty", value: `${(c.royaltyBps / 100).toFixed(c.royaltyBps % 100 ? 2 : 0)}%` },
  ];
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <StatePill state={c.state} minted={c.minted} />
        {!endedEmpty(c) && <FairnessBadge badge={c.badge} />}
        {isOperatorDrop(c.id) && <OperatorDropBadge />}
        {isSoulbound(c) && <SoulboundBadge />}
        <StorageBadge
          kind={badge.kind}
          detail={storeDetail}
          counts={s ? { onchain: s.onchainN, ipfs: s.ipfsN } : undefined}
          unreviewed={engine ? engine.status !== "reviewed" : false}
        />
        <span className="pill">#{c.id}</span>
        <span className="ml-auto">
          <ShareButtons path={`/collection/?c=${c.id}`} text={`${c.name} on Sinopia: ${shareTagline(c)}`} />
        </span>
      </div>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        <SafeText value={c.name} /> <span className="font-mono text-lg text-muted">{c.symbol}</span>
      </h1>
      <p className="max-w-2xl text-ink-2">
        <SafeText value={c.description} />
      </p>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-2">
        <span>
          by <Address address={c.creator} />
        </span>
        <span className="flex items-center gap-2">
          engine{" "}
          <Link className="link" href={`/studio/?engine=${encodeURIComponent(c.engineID)}`}>
            {engine ? <SafeText value={engine.manifest.name} /> : "…"}
          </Link>
          {engine && <EngineStatus engine={engine} />}
        </span>
        <a className="link" href={gnowebUrl(`${chain.realms.gallery}:c/${c.id}`)} target="_blank" rel="noopener noreferrer">
          View on gno.land
        </a>
      </div>
      <dl className="grid grid-cols-3 gap-3 sm:max-w-lg">
        {stats.map((s) => (
          <div key={s.label} className="panel px-4 py-3">
            <dt className="eyebrow">{s.label}</dt>
            <dd className="mt-1 font-mono">{s.value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}
