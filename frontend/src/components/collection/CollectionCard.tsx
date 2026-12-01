"use client";

import Link from "next/link";
import { endedEmpty } from "@/chain/drops";
import { formatGnot, formatInt } from "@/chain/format";
import { isSoulbound, type Collection } from "@/chain/schemas";
import { svgToDataUri } from "@/chain/sanitize";
import { useEngineSampleView, useTokenArtView } from "@/data/art";
import { isUploadCollection, useEngine, useFloor, useStorageBadge } from "@/data/hooks";
import { placeholderSvg } from "@/engines/localArt";
import { ChainArt } from "../Art";
import { FairnessBadge, SoulboundBadge, StatePill } from "../Badges";
import { SafeText } from "../SafeText";
import { StorageBadge } from "../StorageBadge";
import { useInView } from "../useInView";

/**
 * Cover = token #1 once revealed, otherwise a sample from the collection's
 * engine. Uploaded collections show core's neutral placeholder until the
 * reveal (D8: no artwork before Final).
 */
function Cover({ c, visible }: { c: Collection; visible: boolean }) {
  const revealed = c.state === "final" && c.minted > 0;
  const upload = isUploadCollection(c);
  const art = useTokenArtView(c, "1", { enabled: visible && revealed });
  const sample = useEngineSampleView(c.engineID, c.params, "sample", { enabled: visible && !revealed && !upload });
  if (revealed) return <ChainArt uri={art.uri} check={art.check} upload={art.upload} label={`${c.name} #1`} />;
  if (upload) return <ChainArt uri={svgToDataUri(placeholderSvg(c.name, "Unrevealed"))} label={`${c.name}, artworks shown after the reveal`} />;
  return <ChainArt uri={sample.uri} check={sample.check} label={`Engine sample for ${c.name}`} />;
}

export function CollectionCard({ c, eager = false }: { c: Collection; eager?: boolean }) {
  const [ref, visible] = useInView<HTMLAnchorElement>("300px", eager);
  const { data: engine } = useEngine(visible ? c.engineID : undefined);
  const { data: floor } = useFloor(visible && c.state === "final" ? c.id : "");
  const storage = useStorageBadge(c);
  return (
    <Link ref={ref} href={`/collection/?c=${c.id}`} className="panel group flex flex-col gap-3 p-3 transition-colors hover:border-line-strong">
      <Cover c={c} visible={visible} />
      <div className="flex flex-col gap-2 px-1 pb-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold group-hover:text-accent">
            <SafeText value={c.name} />
          </h3>
          <StatePill state={c.state} minted={c.minted} />
        </div>
        <p className="text-xs text-muted">
          {engine ? <SafeText value={engine.manifest.name} /> : "…"} engine · {formatInt(c.minted)}/{formatInt(c.maxSupply)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap gap-1.5">
            {!endedEmpty(c) && <FairnessBadge badge={c.badge} />}
            {isSoulbound(c) && <SoulboundBadge />}
            <StorageBadge kind={storage.kind} inert unreviewed={engine ? engine.status !== "reviewed" : false} />
          </span>
          {floor != null && <span className="font-mono text-xs text-ink-2">floor {formatGnot(floor)}</span>}
        </div>
      </div>
    </Link>
  );
}
