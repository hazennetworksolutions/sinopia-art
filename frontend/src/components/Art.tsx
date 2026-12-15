"use client";

import { useMemo } from "react";
import { isOwnBlobUrl } from "@/chain/ipfs";
import { safeArtUri, safeSvgUri } from "@/chain/sanitize";
import { formatBytes, MIME_LABEL } from "@/chain/upload";
import type { UploadArtState } from "@/data/art";
import type { ArtCheck } from "@/engines/localArt";
import { Skeleton } from "./states";
import { useHydrated } from "./useHydrated";

/**
 * Artwork display. Chain output is untrusted: it is decoded, rebuilt by the
 * whitelist sanitizer and shown only through <img>, where no script runs.
 * Uploaded raster art arrives as a blob: URL this site created from bytes
 * that matched their on-chain sha256 (chain/ipfs.ts); any other blob: or
 * remote URL is refused, so a gateway URL can never reach <img src>.
 */

function Rejected({ label }: { label: string }) {
  return (
    <div role="img" aria-label={`${label} — artwork not shown`} className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6 text-muted">
        <path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span className="text-xs text-muted">Artwork failed the safety check and is not shown.</span>
    </div>
  );
}

/** Element Timing hook (performance measurement of first art); not in React's typings. */
const ART_TIMING = { elementtiming: "art" } as Record<string, string>;

export const ART_CHECK_TEXT: Record<ArtCheck, string> = {
  chain: "Artwork read from the chain",
  local: "Drawn in your browser from on-chain inputs; checking it against the chain’s own render…",
  match: "Verified on chain: byte-identical to the chain’s own render",
  mismatch: "The chain’s render differed from this site’s copy of the engine, so the chain’s artwork is shown",
  unverified: "Drawn in your browser from on-chain inputs; the chain could not be reached to verify it yet",
};

/** Small corner mark for art drawn locally: pending, verified, or replaced by the chain's render. */
function CheckMark({ check }: { check: ArtCheck }) {
  if (check === "chain") return null;
  const tone = check === "match" ? "text-ok" : check === "mismatch" ? "text-danger" : "text-muted";
  return (
    <span
      role="img"
      aria-label={ART_CHECK_TEXT[check]}
      title={ART_CHECK_TEXT[check]}
      className={`absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-raised/85 ${tone}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3">
        {check === "match" ? (
          <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        ) : check === "mismatch" ? (
          <path d="M8 2 1.5 14h13L8 2Zm0 5v3m0 2v.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        ) : check === "local" ? (
          <circle cx="8" cy="8" r="3" fill="currentColor" />
        ) : (
          <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.2" />
        )}
      </svg>
    </span>
  );
}

/** What an <img> may show: sanitized SVG data URIs and this site's own verified blob: URLs. */
function displayable(uri: string): { src: string; raster: boolean } | null {
  if (uri.startsWith("blob:")) return isOwnBlobUrl(uri) ? { src: uri, raster: true } : null;
  const svg = safeArtUri(uri);
  return svg ? { src: svg, raster: false } : null;
}

const UPLOAD_TEXT: Record<"mismatch" | "invalid" | "unavailable", { title: string; body: string }> = {
  mismatch: { title: "File does not match the chain", body: "The bytes served for this artwork do not hash to its on-chain sha256, so they are not shown." },
  invalid: { title: "Not a valid image", body: "The file matches its hash but is not a valid image of the declared type, so it is not shown." },
  unavailable: { title: "Not reachable right now", body: "None of the configured IPFS gateways delivered this file. The chain still holds its sha256 and CID." },
};

function UploadProblem({ state, label }: { state: UploadArtState; label: string }) {
  const kind = state.phase as "mismatch" | "invalid" | "unavailable";
  const text = UPLOAD_TEXT[kind];
  const red = kind !== "unavailable";
  return (
    <div role="img" aria-label={`${label} — ${text.title}`} className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
      <svg aria-hidden="true" viewBox="0 0 24 24" className={`h-6 w-6 ${red ? "text-danger" : "text-muted"}`}>
        {red ? (
          <path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : (
          <path d="M4 15a4 4 0 0 1 1-7.9A6 6 0 0 1 16.5 6 4.5 4.5 0 0 1 19 15M8 19l8-8M16 19l-8-8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        )}
      </svg>
      <span className={`text-xs font-semibold ${red ? "text-danger" : "text-ink-2"}`}>{text.title}</span>
      <span className="max-w-[16rem] text-xs text-muted">{text.body}</span>
    </div>
  );
}

/** Corner mark for verified uploaded files: hash-checked in this browser. */
function UploadMark({ state }: { state: UploadArtState }) {
  const m = state.media;
  if (!m) return null;
  const where = state.storage === "chain" ? "stored on chain" : state.source === "cache" ? "IPFS, from this browser’s verified cache" : `IPFS via ${state.source}`;
  const text = `${MIME_LABEL[m.mime]} · ${formatBytes(m.size)} · ${where} · sha256 matches the chain`;
  return (
    <span
      role="img"
      aria-label={text}
      title={text}
      className="absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-raised/85 text-ok"
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3">
        <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

interface ChainArtProps {
  /** data:image/svg+xml;base64 URI: the chain's, or a local render of the same bytes. */
  uri: string | undefined;
  label: string;
  loading?: boolean;
  className?: string;
  /** Where the shown artwork came from (local art only; omitted = plain chain read). */
  check?: ArtCheck;
  /** Uploaded collections: verification state of the file (useTokenArtView().upload). */
  upload?: UploadArtState;
  /** A short line shown on the placeholder while the art loads (large views only). */
  loadingNote?: string;
}

export function ChainArt({ uri, label, loading, className = "", check = "chain", upload, loadingNote }: ChainArtProps) {
  const hydrated = useHydrated();
  const safe = useMemo(() => (hydrated && uri ? displayable(uri) : null), [hydrated, uri]);
  const shown = Boolean(uri && !loading && hydrated && safe);
  const problem = upload && (upload.phase === "mismatch" || upload.phase === "invalid" || upload.phase === "unavailable");
  return (
    <div
      className={`art-frame relative ${className}`}
      data-art-check={shown ? check : undefined}
      data-upload={upload?.phase}
    >
      {problem && hydrated ? (
        <UploadProblem state={upload} label={label} />
      ) : !uri || loading || !hydrated ? (
        <>
          <Skeleton className="h-full w-full" label={`Loading ${label}`} />
          {loadingNote && (
            <p className="absolute inset-x-0 bottom-4 px-4 text-center font-mono text-xs tracking-wide text-muted">{loadingNote}</p>
          )}
        </>
      ) : safe ? (
        // eslint-disable-next-line @next/next/no-img-element -- data:/own blob: URI, static export
        <img src={safe.src} alt={label} className={`anim-fade ${safe.raster || upload ? "object-contain!" : ""}`} decoding="async" {...ART_TIMING} />
      ) : (
        <Rejected label={label} />
      )}
      {shown && !upload && <CheckMark check={check} />}
      {shown && upload?.phase === "verified" && <UploadMark state={upload} />}
    </div>
  );
}

interface SvgArtProps {
  svg: string | undefined;
  label: string;
  className?: string;
}

/** For SVG text (local previews, RenderWith output). Same sanitizer path. */
export function SvgArt({ svg, label, className = "" }: SvgArtProps) {
  const hydrated = useHydrated();
  const safe = useMemo(() => (hydrated && svg !== undefined ? safeSvgUri(svg) : undefined), [hydrated, svg]);
  return (
    <div className={`art-frame ${className}`}>
      {safe === undefined ? (
        <Skeleton className="h-full w-full" label={`Loading ${label}`} />
      ) : safe ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URI, static export
        <img src={safe} alt={label} className="anim-fade" decoding="async" {...ART_TIMING} />
      ) : (
        <Rejected label={label} />
      )}
    </div>
  );
}
