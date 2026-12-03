import { svgFixHint, svgProblem } from "@/chain/assertSvg";
import { sha256Hex } from "@/chain/provenance";
import { MAX_SVG_BYTES, sanitizeSvg, svgToDataUri } from "@/chain/sanitize";
import { checkImage, isImageError, type Mime } from "@/chain/upload";
import { bytesToBase64, LIMITS, MIME_TYPES, rawCidFromSha256, type MimeKey, type StorageKind } from "@/chain/uploadTx";
import { hasMetadata, mimeMatches, sniffKind, stripMetadata } from "./image";

/**
 * One dropped file, checked and hashed in the browser (§12.5 step 3): magic
 * vs reported type, the chain's header rules (chain/upload.checkImage =
 * media.CheckImage: magic + dims ≤ 4096), the chain's SVG allowlist
 * (chain/assertSvg = safe.AssertSVG), optional metadata strip, then sha256
 * and (≤ 1 MiB) the raw-leaf CIDv1. Nothing is uploaded here.
 */

export interface LocalFile {
  /** Stable key in this session (sha256 of the bytes as hashed). */
  key: string;
  name: string;
  mime: MimeKey;
  size: number;
  width: number;
  height: number;
  bytes: Uint8Array;
  sha256: string;
  /** Raw-leaf CIDv1 when size ≤ 1 MiB, else "". */
  rawCid: string;
  /** SVG allowlist result (null = accepted). Raster: always null. */
  svgError: string | null;
  svgHint: string | null;
  /**
   * Why the site could never display this SVG from IPFS (the display rule of
   * chain/ipfs.ts: ≤ MAX_SVG_BYTES and accepted by sanitizeSvg), null = it can.
   * Raster: always null. (upload review L3)
   */
  displayError: string | null;
  /** The file still carries EXIF/XMP/text metadata (strip not applied). */
  metadata: boolean;
  stripped: number;
  /** data: URI for the preview (the artist's own file; SVG sanitized), or null if too large to preview. */
  preview: string | null;
  warnings: string[];
}

export type FileResult = { ok: true; file: LocalFile } | { ok: false; name: string; error: string };

const PREVIEW_MAX_BYTES = 4 * 1024 * 1024;
export const toMime = (m: MimeKey): Mime => MIME_TYPES[m] as Mime;

/**
 * Safe, meaning-preserving clean-ups for SVG exports: drops a BOM, the XML
 * declaration, DOCTYPE and comments, and trims surrounding whitespace. The
 * result is hashed and checked again like any other file.
 */
export function tidySvg(text: string): string {
  return text
    .replace(/^﻿/, "")
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

export async function inspectBytes(name: string, reportedType: string, input: Uint8Array, opts: { strip: boolean; tidy?: boolean }): Promise<FileResult> {
  if (input.length === 0) return { ok: false, name, error: "The file is empty." };
  if (input.length > LIMITS.maxIpfsBytes) return { ok: false, name, error: `Files are at most ${LIMITS.maxIpfsBytes / 1024 / 1024} MiB.` };
  const kind = sniffKind(input);
  if (typeof kind !== "string") return { ok: false, name, error: kind.error };
  const warnings: string[] = [];
  if (!mimeMatches(reportedType, kind)) warnings.push(`The browser says “${reportedType}”, the bytes are ${kind.toUpperCase()}; the bytes win.`);

  let bytes = input;
  let stripped = 0;
  if (kind === "svg" && opts.tidy) {
    bytes = new TextEncoder().encode(tidySvg(new TextDecoder().decode(input)));
  } else if (opts.strip) {
    const r = stripMetadata(kind, input);
    bytes = r.bytes;
    stripped = r.removed;
  }

  let width = 0;
  let height = 0;
  let svgError: string | null = null;
  if (kind === "svg") {
    // The allowlist without the on-chain size cap: the cap depends on the storage choice (storageIssue).
    svgError = svgProblem(bytes, Number.MAX_SAFE_INTEGER);
  } else {
    try {
      ({ width, height } = checkImage(toMime(kind), bytes));
    } catch (e) {
      if (isImageError(e)) return { ok: false, name, error: `${e.message.replace(/^image: /, "")}. ${/dimensions/.test(e.message) ? `Resize it to at most ${LIMITS.maxDim}×${LIMITS.maxDim} px.` : "The file looks damaged."}` };
      throw e;
    }
  }
  const metadata = kind !== "svg" && hasMetadata(kind, bytes);
  const sha256 = await sha256Hex(bytes);
  let preview: string | null = null;
  let displayError: string | null = null;
  if (kind === "svg") {
    const san = sanitizeSvg(new TextDecoder().decode(bytes));
    preview = san.ok ? svgToDataUri(san.svg) : null;
    displayError = svgDisplayError(bytes.length, san);
  } else if (bytes.length <= PREVIEW_MAX_BYTES) {
    preview = `data:${MIME_TYPES[kind]};base64,${bytesToBase64(bytes)}`;
  }
  return {
    ok: true,
    file: {
      key: sha256,
      name,
      mime: kind,
      size: bytes.length,
      width,
      height,
      bytes,
      sha256,
      rawCid: bytes.length <= LIMITS.maxIpfsRawBytes ? rawCidFromSha256(sha256) : "",
      svgError,
      svgHint: svgError ? (svgFixHint(svgError) ?? hintFallback(svgError)) : null,
      displayError,
      metadata,
      stripped,
      preview,
      warnings,
    },
  };
}

function hintFallback(error: string): string {
  if (/must start with <svg/.test(error)) return "Remove anything before <svg (XML declaration, comments, blank lines) and after </svg>. “Apply safe fixes” does this.";
  if (/attribute (\w+:\w+|data-[\w-]+|on\w+) is not allowed/.test(error)) return "Editor metadata (data-…, inkscape:…) and event handlers are not allowed: export as a plain or optimized SVG.";
  if (/references must stay inside/.test(error)) return "Only references inside the file (#id, url(#id)) are allowed — no external links.";
  return "Export the SVG again as a plain/optimized SVG (e.g. with SVGO) and retry.";
}

export async function inspectFile(f: File, opts: { strip: boolean; tidy?: boolean }): Promise<FileResult> {
  try {
    return await inspectBytes(f.name, f.type, new Uint8Array(await f.arrayBuffer()), opts);
  } catch {
    return { ok: false, name: f.name, error: "The file could not be read." };
  }
}

/** The display rule for SVGs fetched from IPFS (chain/ipfs.ts → sanitizeSvg), as a reason or null. */
export function svgDisplayError(size: number, san: ReturnType<typeof sanitizeSvg>): string | null {
  if (size > MAX_SVG_BYTES) return `this site displays IPFS SVGs of at most ${MAX_SVG_BYTES.toLocaleString("en-US")} bytes (this one: ${size.toLocaleString("en-US")})`;
  if (!san.ok) return `this site's SVG sanitizer refuses it (${san.reason})`;
  return null;
}

/** Why this file can not be stored with this storage choice, or null. */
export function storageIssue(f: Pick<LocalFile, "mime" | "size" | "svgError"> & { displayError?: string | null }, storage: StorageKind): string | null {
  if (storage === "chain") {
    if (f.mime === "svg" && f.size > LIMITS.maxSvgBytes) return `On-chain SVGs are at most ${LIMITS.maxSvgBytes.toLocaleString("en-US")} bytes (this one: ${f.size.toLocaleString("en-US")}).`;
    if (f.mime !== "svg" && f.size > LIMITS.maxRasterBytes) return `On-chain images are at most ${LIMITS.maxRasterBytes.toLocaleString("en-US")} bytes (this one: ${f.size.toLocaleString("en-US")}). Compress it or use IPFS.`;
    if (f.mime === "svg" && f.svgError) return `The chain refuses this SVG: ${f.svgError.replace(/^svg: /, "")}.`;
    // On-chain art is shown through the same sanitizer (render budget included), so refuse what it would never show.
    if (f.mime === "svg" && f.displayError) return `This SVG can not be shown on this site: ${f.displayError}. Simplify it (fewer nested <use> copies, smaller filters).`;
    return null;
  }
  if (f.size > LIMITS.maxIpfsBytes) return `IPFS files are at most ${LIMITS.maxIpfsBytes / 1024 / 1024} MiB.`;
  // IPFS SVGs are sanitized on display (D5): one the display would refuse could never be shown after the reveal
  // (every token of it a red "Not a valid image"), so the wizard refuses it here (upload review L3).
  if (f.mime === "svg" && f.displayError) return `This SVG can not be shown from IPFS: ${f.displayError}. Simplify or optimize it (e.g. SVGO), or store it on chain if it fits.`;
  return null;
}

/** Which storage a file gets by default under a set-wide choice. */
export function defaultStorageFor(f: Pick<LocalFile, "mime" | "size" | "svgError"> & { displayError?: string | null }, mode: "chain" | "ipfs" | "mixed"): StorageKind {
  if (mode === "ipfs") return "ipfs";
  if (mode === "chain") return "chain";
  return storageIssue(f, "chain") ? "ipfs" : "chain";
}
