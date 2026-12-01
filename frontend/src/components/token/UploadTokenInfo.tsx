"use client";

import { gnoString } from "@/chain/gnoValue";
import { qevalUrl } from "@/chain/rpc";
import type { RevealedArtwork, Trait } from "@/chain/schemas";
import { editionLabel, formatBytes, MIME_LABEL } from "@/chain/upload";
import { chain } from "@/config/chain";
import type { UploadArtState } from "@/data/art";
import { SafeText } from "../SafeText";
import { StorageBadge } from "../StorageBadge";
import { TierChip } from "../TierChip";

/**
 * Traits of an uploaded token with the store's real type names (§8). The
 * adapter already writes Tier, the creator's traits, Edition and Storage;
 * any of the three fixed rows it left out is filled from the record.
 */
export function uploadTraitRows(a: RevealedArtwork): Trait[] {
  const has = (t: string) => a.traits.some((x) => x.trait_type === t);
  const rows: Trait[] = [];
  if (a.tier && !has("Tier")) rows.push({ trait_type: "Tier", value: a.tier });
  rows.push(...a.traits);
  const ed = editionLabel(a.edition, a.editions);
  if (ed && !has("Edition")) rows.push({ trait_type: "Edition", value: ed });
  if (!has("Storage")) rows.push({ trait_type: "Storage", value: a.kind === "chain" ? "On-chain" : "IPFS" });
  return rows;
}

/** upload review I6 (sinopia4 `mimeVerified`): whether the chain checked the file type or the creator declared it. */
export function mimeNote(verified: boolean | undefined): string {
  if (verified === undefined) return "";
  return verified ? " File type checked by the chain." : " File type declared by the creator (IPFS).";
}

/** Title, edition, per-token storage and the creator tier, under the token number. */
export function UploadTokenHeading({ artwork, final }: { artwork: RevealedArtwork | undefined; final: boolean }) {
  if (!final) return <p className="text-sm text-muted">The artwork of this token is shown after the reveal.</p>;
  if (!artwork) return null;
  const ed = editionLabel(artwork.edition, artwork.editions);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-lg">
        {artwork.title ? <SafeText value={artwork.title} /> : <>Artwork #{artwork.artwork + 1}</>}
        {ed && <span className="ml-2 font-mono text-sm text-muted">edition {ed}</span>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <StorageBadge
          kind={artwork.kind === "chain" ? "onchain" : "ipfs"}
          detail={`This file: ${MIME_LABEL[artwork.mime]}, ${formatBytes(artwork.size)}.${mimeNote(artwork.mimeVerified)}`}
        />
        {artwork.tier && <TierChip source="creator" tier={artwork.tier} />}
      </div>
    </div>
  );
}

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

/** The line under the artwork: what was verified, where the bytes came from, raw queries. */
export function UploadArtCaption({ cid, tid, state, gateways }: { cid: string; tid: string; state: UploadArtState | undefined; gateways: string[] }) {
  const a = state?.artwork;
  const upload = chain.realms.upload;
  let text: React.ReactNode;
  let tone = "";
  switch (state?.phase) {
    case undefined:
    case "placeholder":
      text = "Core’s placeholder: uploaded artworks are shown only after the reveal.";
      break;
    case "loading":
      text = a?.kind === "ipfs" ? `Fetching from IPFS (${gateways.join(", ")}) and checking the sha256…` : "Reading the file from the chain…";
      break;
    case "verified":
      text =
        a?.kind === "chain" ? (
          <>Stored on chain · sha256 {short(a.sha256)} recomputed in your browser</>
        ) : (
          <>
            IPFS · availability verified now via <span className="font-mono">{state.source}</span> · sha256 {a ? short(a.sha256) : ""} matches the chain
            <span className="text-muted"> (a live check by this site, not a chain claim)</span>
          </>
        );
      tone = "text-ok";
      break;
    case "unavailable":
      text = "IPFS · not reachable from the configured gateways right now. The chain still holds the file’s sha256 and CID.";
      break;
    case "mismatch":
      text = `A source served bytes that do not match the on-chain sha256 (${state.detail ?? ""}).`;
      tone = "text-danger";
      break;
    case "invalid":
      text = `The file is not a valid image of its declared type (${state.detail ?? ""}).`;
      tone = "text-danger";
      break;
  }
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <span className={tone} aria-live="polite">
        {text}
      </span>
      {a?.kind === "ipfs" && a.cid && <span className="break-all font-mono">ipfs://{a.cid}</span>}
      {upload && (
        <a className="link" href={qevalUrl(upload, `TokenArtwork(${gnoString(cid)}, ${gnoString(tid)})`)} target="_blank" rel="noopener noreferrer">
          raw query
        </a>
      )}
    </p>
  );
}

/** Privacy note (D9): only the platform's configured gateways ever see the visitor's IP. */
export function GatewayPrivacyNote({ gateways }: { gateways: string[] }) {
  return (
    <p className="text-xs text-muted">
      Fetched from {gateways.join(", ")}, which see your IP address; every byte is checked against the chain.
    </p>
  );
}
