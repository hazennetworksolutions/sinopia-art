import { sniffMime } from "@/chain/upload";
import type { MimeKey } from "@/chain/uploadTx";

/**
 * File-type sniffing for friendly messages and the optional metadata strip
 * (EXIF/GPS/XMP/IPTC/text chunks) before hashing. The chain's own header
 * rules (magic + dims ≤ 4096, media.CheckImage) come from chain/upload.ts
 * `checkImage`. Only headers are parsed; pixels are never decoded here.
 */

const u16be = (b: Uint8Array, o: number) => (b[o]! << 8) | b[o + 1]!;
const u32be = (b: Uint8Array, o: number) => ((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]!;
const u32le = (b: Uint8Array, o: number) => b[o]! + (b[o + 1]! << 8) + (b[o + 2]! << 16) + ((b[o + 3]! << 24) >>> 0);
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));

/**
 * Looser than the chain (and `sniffMime`): also recognizes an SVG behind an
 * XML prologue, comments or a doctype, so the Files step can say what to fix
 * (svgProblem / svgFixHint) instead of "unknown file type".
 */
export function isSvgText(b: Uint8Array): boolean {
  const head = new TextDecoder().decode(b.subarray(0, 512)).replace(/^﻿/, "").trimStart();
  return /^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head);
}

/**
 * What the bytes are (D5 types), or a plain-language reason. Magic bytes come
 * from chain/upload.ts `sniffMime` (the media.CheckImage port, vector-tested
 * against Gno); header checks are chain/upload.checkImage.
 */
export function sniffKind(b: Uint8Array): MimeKey | { error: string } {
  const m = sniffMime(b);
  if (m === "image/png") return "png";
  if (m === "image/jpeg") return "jpeg";
  if (m === "image/webp") return "webp";
  if (m === "image/svg+xml") return "svg";
  if (m === "image/gif") return { error: "GIF is not supported yet (PNG, WebP, JPEG or SVG)." };
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp") return { error: "AVIF/HEIC is not supported yet (PNG, WebP, JPEG or SVG)." };
  if (isSvgText(b)) return "svg";
  return { error: "Unknown file type. Use PNG, WebP, JPEG or SVG." };
}

/** Browser-reported type vs. what the bytes are. */
export function mimeMatches(reported: string, sniffed: MimeKey): boolean {
  if (!reported) return true;
  const r = reported.toLowerCase();
  return (
    (sniffed === "png" && r === "image/png") ||
    (sniffed === "jpeg" && (r === "image/jpeg" || r === "image/jpg" || r === "image/pjpeg")) ||
    (sniffed === "webp" && r === "image/webp") ||
    (sniffed === "svg" && (r === "image/svg+xml" || r === "text/xml" || r === "application/xml"))
  );
}

// ---------------------------------------------------------------------------
// Metadata strip. Removes only metadata containers; image data, color
// profiles (ICC) and the Adobe APP14 color-transform marker are kept.

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function stripJpeg(b: Uint8Array): { bytes: Uint8Array; removed: number } {
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let removed = 0;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1]!;
    if (m === 0xda) break; // start of scan: the rest is image data
    const len = u16be(b, i + 2);
    if (len < 2 || i + 2 + len > b.length) break;
    const seg = b.subarray(i, i + 2 + len);
    const drop = m === 0xe1 /* Exif / XMP */ || m === 0xed /* IPTC / Photoshop */ || m === 0xfe /* comment */ || (m >= 0xe3 && m <= 0xec) || m === 0xef;
    if (drop) removed++;
    else keep.push(seg);
    i += 2 + len;
  }
  keep.push(b.subarray(i));
  return { bytes: concat(keep), removed };
}

const PNG_DROP = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function stripPng(b: Uint8Array): { bytes: Uint8Array; removed: number } {
  const keep: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let removed = 0;
  while (i + 12 <= b.length) {
    const len = u32be(b, i);
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (end > b.length) break;
    if (PNG_DROP.has(type)) removed++;
    else keep.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  if (i < b.length) keep.push(b.subarray(i));
  return { bytes: concat(keep), removed };
}

function stripWebp(b: Uint8Array): { bytes: Uint8Array; removed: number } {
  const chunks: Uint8Array[] = [];
  let i = 12;
  let removed = 0;
  let vp8x: Uint8Array | null = null;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = u32le(b, i + 4);
    const end = i + 8 + len + (len & 1);
    if (end > b.length) return { bytes: b, removed: 0 }; // malformed: leave untouched
    if (type === "EXIF" || type === "XMP ") removed++;
    else {
      const c = b.slice(i, end);
      if (type === "VP8X") vp8x = c;
      chunks.push(c);
    }
    i = end;
  }
  if (removed === 0) return { bytes: b, removed: 0 };
  if (vp8x) vp8x[8] = vp8x[8]! & ~(0x08 | 0x04); // clear EXIF and XMP flags
  const body = concat(chunks);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  const size = 4 + body.length;
  head[4] = size & 0xff;
  head[5] = (size >>> 8) & 0xff;
  head[6] = (size >>> 16) & 0xff;
  head[7] = (size >>> 24) & 0xff;
  return { bytes: concat([head, body]), removed };
}

/** Drops metadata segments/chunks; returns the original bytes when there is nothing to strip. */
export function stripMetadata(mime: MimeKey, b: Uint8Array): { bytes: Uint8Array; removed: number } {
  if (mime === "jpeg") return stripJpeg(b);
  if (mime === "png") return stripPng(b);
  if (mime === "webp") return stripWebp(b);
  return { bytes: b, removed: 0 };
}

/** Whether the file carries metadata the strip would remove (EXIF may hold GPS). */
export function hasMetadata(mime: MimeKey, b: Uint8Array): boolean {
  return stripMetadata(mime, b).removed > 0;
}
