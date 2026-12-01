import { checkArtworkSet, checkStoreSpec, normalizeCid, type ArtworkLine, type StorageKind, type StoreSpec } from "@/chain/uploadTx";
import { storageIssue, type LocalFile } from "./files";

/**
 * The wizard's local model: files in artwork order, storage per file, the
 * creator's trait table, tiers and editions. Pure functions only; the
 * chain (not this model) is the source of truth once uploading starts.
 */

export type StorageMode = "chain" | "ipfs" | "mixed";

export interface DraftArtwork {
  file: LocalFile;
  storage: StorageKind;
  /** CIDv1 for IPFS artworks: the locally computed raw CID (≤ 1 MiB) until a pasted or pinned one replaces it; "" for larger files until then. */
  ipfsCid: string;
  title: string;
  tier: string;
  editions: number;
  /** Aligned with Draft.traitTypes. */
  values: string[];
}

export interface Draft {
  storageMode: StorageMode;
  label: string;
  traitTypes: string[];
  tiers: string[];
  artworks: DraftArtwork[];
}

export const EMPTY_DRAFT: Draft = { storageMode: "chain", label: "", traitTypes: [], tiers: [], artworks: [] };

export const DEFAULT_TIERS = ["Common", "Uncommon", "Rare", "Epic", "Legendary"];

export function titleFromName(name: string): string {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ").replace(/[|\u0000-\u001f\u007f]/g, "").trim();
  return base.length > 64 ? base.slice(0, 64).trim() : base;
}

export function storeSpecOf(d: Draft): StoreSpec {
  return { label: d.label.trim(), traitTypes: d.traitTypes, tiers: d.tiers };
}

export function lineOfArtwork(a: DraftArtwork, traitTypes: string[]): ArtworkLine {
  return {
    kind: a.storage,
    mime: a.file.mime,
    size: a.file.size,
    sha256: a.file.sha256,
    cid: a.storage === "ipfs" ? a.ipfsCid : "",
    editions: a.editions,
    tier: a.tier,
    title: a.title,
    values: traitTypes.map((_, i) => a.values[i] ?? ""),
  };
}

export const linesOf = (d: Draft) => d.artworks.map((a) => lineOfArtwork(a, d.traitTypes));

/** Every problem that blocks the summary, in reading order. */
export function draftProblems(d: Draft): string[] {
  const out: string[] = [];
  const spec = checkStoreSpec(storeSpecOf(d));
  if (spec) out.push(spec);
  d.artworks.forEach((a, i) => {
    const s = storageIssue(a.file, a.storage);
    if (s) out.push(`Artwork #${i + 1} (${a.file.name}): ${s}`);
    if (a.storage === "ipfs" && !a.ipfsCid) out.push(`Artwork #${i + 1} (${a.file.name}): needs a CID — paste it, or pin the file below.`);
  });
  if (out.length === 0) {
    const set = checkArtworkSet(linesOf(d), storeSpecOf(d));
    if (set) out.push(set);
  }
  return out;
}

export function slotsOf(d: Draft): number {
  return d.artworks.reduce((s, a) => s + a.editions, 0);
}

export interface CompositionRow {
  tier: string;
  slots: number;
  artworks: number;
}

/** Slots per tier over the planned set, highest tier first (the "drop table", §8 / D8). */
export function composition(d: Draft): CompositionRow[] {
  const rows = new Map<string, CompositionRow>();
  const order = [...d.tiers].reverse();
  for (const t of order) rows.set(t, { tier: t, slots: 0, artworks: 0 });
  for (const a of d.artworks) {
    const key = a.tier || "";
    const r = rows.get(key) ?? { tier: key, slots: 0, artworks: 0 };
    r.slots += a.editions;
    r.artworks += 1;
    rows.set(key, r);
  }
  return [...rows.values()].filter((r) => r.artworks > 0 || r.tier !== "");
}

// ---------------------------------------------------------------------------
// Pasted / pinned CIDs.

/** Sets an artwork's IPFS CID after checking it against the file (raw CIDs must be the file's sha256). */
export function acceptCid(a: DraftArtwork, input: string): { ok: true; cid: string } | { ok: false; error: string } {
  const p = normalizeCid(input);
  if ("error" in p) return { ok: false, error: p.error };
  if (p.codec === 0x55 && p.digestHex !== a.file.sha256) {
    return { ok: false, error: "This raw CID is for different bytes than your file (its hash differs). Check the file, or whether metadata was stripped after pinning." };
  }
  if (p.codec === 0x55 && a.file.size > 1024 * 1024) return { ok: false, error: "A raw-block CID holds at most 1 MiB." };
  return { ok: true, cid: p.cid };
}

// ---------------------------------------------------------------------------
// CSV import: header row; a "file" (or "filename"/"name") or "index" column
// picks the artwork; "title", "tier", "editions" are fixed columns; every
// other column is a trait type.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") q = true;
    else if (c === "," || c === ";" || c === "\t") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

const FILE_COLS = ["file", "filename", "name", "image"];
const FIXED = new Set([...FILE_COLS, "index", "#", "title", "tier", "editions", "edition", "rarity"]);

export interface CsvResult {
  draft: Draft;
  matched: number;
  unmatched: string[];
  errors: string[];
}

export function applyCsv(d: Draft, text: string): CsvResult {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (rows.length < 2) return { draft: d, matched: 0, unmatched: [], errors: ["The CSV needs a header row and at least one data row."] };
  const header = rows[0]!.map((h) => h.trim());
  const low = header.map((h) => h.toLowerCase());
  const fileCol = low.findIndex((h) => FILE_COLS.includes(h));
  const idxCol = low.findIndex((h) => h === "index" || h === "#");
  if (fileCol < 0 && idxCol < 0) return { draft: d, matched: 0, unmatched: [], errors: ['Add a "file" column (the file names) or an "index" column (1, 2, 3 …).'] };
  const col = (n: string) => low.indexOf(n);
  const titleCol = col("title");
  const tierCol = col("tier") >= 0 ? col("tier") : col("rarity");
  const edCol = col("editions") >= 0 ? col("editions") : col("edition");
  const traitCols = header.map((h, i) => ({ h, i })).filter((x) => !FIXED.has(low[x.i]!) && x.h !== "");

  const traitTypes = [...d.traitTypes];
  for (const t of traitCols) if (!traitTypes.includes(t.h)) traitTypes.push(t.h);
  const tiers = [...d.tiers];
  const byName = new Map(d.artworks.map((a, i) => [a.file.name.toLowerCase(), i]));
  const artworks = d.artworks.map((a) => ({ ...a, values: traitTypes.map((_, k) => a.values[k] ?? "") }));
  let matched = 0;
  const unmatched: string[] = [];

  for (const [r, cells] of rows.slice(1).entries()) {
    let i: number | undefined;
    if (fileCol >= 0 && cells[fileCol]) i = byName.get(cells[fileCol]!.toLowerCase());
    if (i === undefined && idxCol >= 0 && /^\d+$/.test(cells[idxCol] ?? "")) {
      const n = Number(cells[idxCol]) - 1;
      if (n >= 0 && n < artworks.length) i = n;
    }
    if (i === undefined) {
      unmatched.push(cells[fileCol] ?? cells[idxCol] ?? `row ${r + 2}`);
      continue;
    }
    const a = artworks[i]!;
    matched++;
    if (titleCol >= 0 && cells[titleCol] !== undefined && cells[titleCol] !== "") a.title = cells[titleCol]!;
    if (tierCol >= 0 && cells[tierCol]) {
      const t = cells[tierCol]!;
      if (!tiers.includes(t)) tiers.push(t);
      a.tier = t;
    }
    if (edCol >= 0 && cells[edCol]) {
      const n = Number(cells[edCol]);
      if (Number.isSafeInteger(n) && n >= 1) a.editions = n;
      else errors.push(`Row ${r + 2}: editions “${cells[edCol]}” is not a whole number ≥ 1.`);
    }
    for (const t of traitCols) {
      const k = traitTypes.indexOf(t.h);
      a.values[k] = cells[t.i] ?? "";
    }
  }
  return { draft: { ...d, traitTypes, tiers, artworks }, matched, unmatched, errors };
}

/** CSV of the current table (round-trips through applyCsv). */
export function toCsv(d: Draft): string {
  const esc = (s: string) => (/[",;\n\r\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = ["file", "title", "tier", "editions", ...d.traitTypes];
  const body = d.artworks.map((a) => [a.file.name, a.title, a.tier, String(a.editions), ...d.traitTypes.map((_, k) => a.values[k] ?? "")]);
  return [head, ...body].map((r) => r.map(esc).join(",")).join("\n");
}

// ---------------------------------------------------------------------------
// Table edits.

export function renameTraitType(d: Draft, from: number, name: string): Draft {
  const traitTypes = d.traitTypes.map((t, i) => (i === from ? name : t));
  return { ...d, traitTypes };
}

export function addTraitType(d: Draft, name: string): Draft {
  return { ...d, traitTypes: [...d.traitTypes, name], artworks: d.artworks.map((a) => ({ ...a, values: [...a.values, ""] })) };
}

export function removeTraitType(d: Draft, k: number): Draft {
  return {
    ...d,
    traitTypes: d.traitTypes.filter((_, i) => i !== k),
    artworks: d.artworks.map((a) => ({ ...a, values: a.values.filter((_, i) => i !== k) })),
  };
}

export function setTiers(d: Draft, tiers: string[]): Draft {
  return { ...d, tiers, artworks: d.artworks.map((a) => (a.tier && !tiers.includes(a.tier) ? { ...a, tier: "" } : a)) };
}

export function moveArtwork(d: Draft, from: number, to: number): Draft {
  if (to < 0 || to >= d.artworks.length) return d;
  const artworks = [...d.artworks];
  const [a] = artworks.splice(from, 1);
  artworks.splice(to, 0, a!);
  return { ...d, artworks };
}

export function setStorageMode(d: Draft, mode: StorageMode): Draft {
  return {
    ...d,
    storageMode: mode,
    artworks: d.artworks.map((a) => ({ ...a, storage: mode === "mixed" ? a.storage : mode, ipfsCid: a.ipfsCid || a.file.rawCid })),
  };
}
