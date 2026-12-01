import { chain, type IpfsGateway } from "@/config/chain";
import { cidFromDigest, CODEC_DAG_PB, rawCidOf } from "../cid";
import { fetchVerified, gatewayHost, type MediaResult, type MediaSpec } from "../ipfs";
import { sha256Hex } from "../provenance";
import { ArtworkSchema, UploadStoreSchema, type Artwork, type SetComposition, type Trait, type UploadStore } from "../schemas";
import { slotEndsOf } from "../perm";
import type { Mime, StorageBadgeKind } from "../upload";
import { encodePng } from "./png";

/**
 * MOCK DATA — three uploaded collections with real bytes, so mock mode runs
 * the same sha256 + header verification, CID grammar and Feistel assignment
 * as the live site:
 *   store 3 "Tessere": on-chain SVG + PNG, collection #6 minting (pre-reveal, D8);
 *   store 4 "Vetri":   mixed IPFS + on-chain, collection #7 Final;
 *   store 5 "Smalti":  every file on IPFS, collection #10 minting (fixed price),
 *                      reveals a few blocks after it sells out (realms.mock).
 * The mock gateways serve the IPFS files; gateway A serves tampered bytes for
 * one file (fallback to B is visible) and nobody serves "Sea Glass"
 * (the "not reachable" state).
 */

export const MOCK_UPLOAD_ENGINE_ID = chain.uploadEngine ?? `${chain.namespace}/engines/upload`;

interface Spec {
  title: string;
  tier: string;
  traits: string[];
  editions: number;
  kind: "chain" | "ipfs";
  unixfs?: boolean;
  art: () => { mime: Mime; bytes: Uint8Array };
}

export interface MockArtwork {
  index: number;
  title: string;
  tier: string;
  traits: string[];
  editions: number;
  slotEnd: number;
  kind: "chain" | "ipfs";
  mime: Mime;
  bytes: Uint8Array;
  sha256: string;
  cid: string;
}

export interface MockStore {
  id: string;
  owner: string;
  label: string;
  traitTypes: string[];
  tiers: string[];
  sealedHeight: number;
  artworks: MockArtwork[];
  slotEnds: number[];
}

// ---- art generators ---------------------------------------------------------

type RGB = [number, number, number];
const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as RGB;

/** Mosaic tile SVG (allowlisted elements only, well under the 16 KiB on-chain cap). */
function tileSvg(ground: RGB, ink: RGB, accent: RGB, motif: number): Uint8Array {
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`, `<rect width="512" height="512" fill="${hex(ground)}"/>`];
  const n = 6;
  const s = 512 / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cx = x * s + s / 2;
      const cy = y * s + s / 2;
      const c = (x + y + motif) % 3 === 0 ? accent : ink;
      if (motif % 3 === 0) parts.push(`<circle cx="${cx}" cy="${cy}" r="${(s * 0.36).toFixed(1)}" fill="none" stroke="${hex(c)}" stroke-width="6"/>`);
      else if (motif % 3 === 1) parts.push(`<polygon points="${cx},${cy - s * 0.4} ${cx + s * 0.4},${cy} ${cx},${cy + s * 0.4} ${cx - s * 0.4},${cy}" fill="${hex(c)}" opacity="0.85"/>`);
      else parts.push(`<rect x="${x * s + 8}" y="${y * s + 8}" width="${s - 16}" height="${s - 16}" rx="10" fill="${hex(c)}" opacity="${((x * y) % 4) * 0.2 + 0.3}"/>`);
    }
  }
  parts.push(`<rect x="12" y="12" width="488" height="488" fill="none" stroke="${hex(ink)}" stroke-width="4"/></svg>`);
  return new TextEncoder().encode(parts.join(""));
}

/** Soft glass / glaze raster (PNG), 128 px. */
function glassPng(a: RGB, b: RGB, seed: number): Uint8Array {
  const size = 128;
  return encodePng(size, size, (x, y) => {
    const dx = x / size - 0.35 - (seed % 3) * 0.1;
    const dy = y / size - 0.4;
    const r = Math.sqrt(dx * dx + dy * dy);
    const wave = 0.5 + 0.5 * Math.sin((x + seed * 13) / 9) * Math.cos((y - seed * 7) / 11);
    const t = Math.min(1, r * 1.4 * 0.75 + wave * 0.25);
    const c = mix(a, b, t);
    const glint = r < 0.07 ? 60 : 0;
    return [Math.min(255, c[0] + glint), Math.min(255, c[1] + glint), Math.min(255, c[2] + glint)];
  });
}

const svgArt = (g: RGB, i: RGB, a: RGB, m: number) => () => ({ mime: "image/svg+xml" as const, bytes: tileSvg(g, i, a, m) });
const pngArt = (a: RGB, b: RGB, s: number) => () => ({ mime: "image/png" as const, bytes: glassPng(a, b, s) });

const TERRACOTTA: RGB = [178, 84, 52];
const LAPIS: RGB = [38, 64, 139];
const OCHRE: RGB = [204, 153, 51];
const BONE: RGB = [238, 228, 210];
const VERDIGRIS: RGB = [67, 160, 140];
const UMBER: RGB = [99, 66, 41];
const GOLD: RGB = [212, 175, 55];
const NIGHT: RGB = [16, 20, 40];
const SINOPIA: RGB = [160, 40, 30];

const TESSERE: Spec[] = [
  { title: "Terracotta Grid", tier: "Common", traits: ["Matte", "Grid"], editions: 8, kind: "chain", art: svgArt(BONE, TERRACOTTA, UMBER, 2) },
  { title: "Lapis Weave", tier: "Common", traits: ["Matte", "Weave"], editions: 8, kind: "chain", art: svgArt(BONE, LAPIS, OCHRE, 1) },
  { title: "Ochre Fan", tier: "Uncommon", traits: ["Gloss", "Fan"], editions: 6, kind: "chain", art: svgArt(OCHRE, UMBER, BONE, 0) },
  { title: "Verdigris Knot", tier: "Uncommon", traits: ["Gloss", "Knot"], editions: 6, kind: "chain", art: pngArt(VERDIGRIS, NIGHT, 1) },
  { title: "Cinnabar Star", tier: "Rare", traits: ["Crackle", "Star"], editions: 4, kind: "chain", art: svgArt(SINOPIA, BONE, GOLD, 1) },
  { title: "Umber Lattice", tier: "Rare", traits: ["Crackle", "Grid"], editions: 3, kind: "chain", art: pngArt(UMBER, OCHRE, 2) },
  { title: "Malachite Rose", tier: "Epic", traits: ["Gloss", "Rose"], editions: 2, kind: "chain", art: svgArt(VERDIGRIS, NIGHT, BONE, 0) },
  { title: "Gold Leaf", tier: "Epic", traits: ["Leaf", "Fan"], editions: 1, kind: "chain", art: pngArt(GOLD, UMBER, 3) },
  { title: "Sinopia Red", tier: "Legendary", traits: ["Leaf", "Star"], editions: 1, kind: "chain", art: svgArt(SINOPIA, GOLD, BONE, 2) },
  { title: "Lapis Night", tier: "Legendary", traits: ["Leaf", "Weave"], editions: 1, kind: "chain", art: svgArt(NIGHT, LAPIS, GOLD, 1) },
];

const VETRI: Spec[] = [
  { title: "Murano Blue", tier: "Common", traits: ["Blue", "Clear"], editions: 5, kind: "ipfs", art: pngArt([40, 90, 200], [10, 20, 60], 0) },
  { title: "Amber Drop", tier: "Common", traits: ["Amber", "Clear"], editions: 5, kind: "ipfs", art: pngArt([230, 150, 40], [90, 40, 10], 1) },
  { title: "Smoke", tier: "Rare", traits: ["Grey", "Frosted"], editions: 3, kind: "ipfs", unixfs: true, art: pngArt([180, 180, 190], [40, 40, 50], 2) },
  { title: "Cobalt Swirl", tier: "Rare", traits: ["Blue", "Frosted"], editions: 3, kind: "chain", art: pngArt([20, 50, 170], [200, 220, 255], 3) },
  { title: "Opal", tier: "Legendary", traits: ["White", "Iridescent"], editions: 1, kind: "chain", art: svgArt([240, 236, 245], [150, 120, 200], [90, 200, 190], 0) },
  { title: "Sea Glass", tier: "Legendary", traits: ["Green", "Frosted"], editions: 1, kind: "ipfs", art: pngArt([120, 200, 170], [20, 60, 50], 4) },
];

/** Kiln enamels: every file on IPFS (raw CIDs, one UnixFS root), PNG and SVG. */
const SMALTI: Spec[] = [
  { title: "Celadon Pool", tier: "Common", traits: ["Green", "Glossy"], editions: 8, kind: "ipfs", art: pngArt([150, 196, 170], [30, 70, 60], 5) },
  { title: "Ash Glaze", tier: "Common", traits: ["Grey", "Matte"], editions: 6, kind: "ipfs", art: svgArt([214, 208, 198], [92, 88, 84], [168, 120, 80], 2) },
  { title: "Oxblood", tier: "Rare", traits: ["Red", "Glossy"], editions: 4, kind: "ipfs", art: pngArt([150, 24, 30], [40, 8, 10], 6) },
  { title: "Tenmoku", tier: "Rare", traits: ["Brown", "Crackle"], editions: 3, kind: "ipfs", unixfs: true, art: pngArt([110, 60, 30], [20, 12, 8], 7) },
  { title: "Cobalt Bloom", tier: "Epic", traits: ["Blue", "Crackle"], editions: 2, kind: "ipfs", art: svgArt([232, 236, 245], [30, 60, 160], [200, 160, 60], 0) },
  { title: "Kiln Gold", tier: "Legendary", traits: ["Gold", "Lustre"], editions: 1, kind: "ipfs", art: pngArt([230, 190, 70], [90, 50, 10], 8) },
];

async function build(id: string, owner: string, label: string, traitTypes: string[], tiers: string[], specs: Spec[], sealedHeight: number): Promise<MockStore> {
  const slotEnds = slotEndsOf(specs.map((s) => s.editions));
  const artworks = await Promise.all(
    specs.map(async (s, index) => {
      const { mime, bytes } = s.art();
      const { cid: raw, sha256 } = await rawCidOf(bytes);
      // A UnixFS root digest is not the file's sha256; the mock derives a stable stand-in.
      const cid = s.kind === "chain" ? "" : s.unixfs ? cidFromDigest(CODEC_DAG_PB, await sha256Hex(`mock unixfs root ${sha256}`)) : raw;
      return { index, title: s.title, tier: s.tier, traits: s.traits, editions: s.editions, slotEnd: slotEnds[index]!, kind: s.kind, mime, bytes, sha256, cid };
    }),
  );
  return { id, owner, label, traitTypes, tiers, sealedHeight, artworks, slotEnds };
}

let built: Promise<Map<string, MockStore>> | null = null;

export function mockStores(owners: { tessere: string; vetri: string; smalti: string }, h0: number): Promise<Map<string, MockStore>> {
  built ??= Promise.all([
    build("3", owners.tessere, "Tessere — glazed tiles", ["Glaze", "Pattern"], ["Common", "Uncommon", "Rare", "Epic", "Legendary"], TESSERE, h0 - 2_400),
    build("4", owners.vetri, "Vetri — studio glass", ["Colour", "Finish"], ["Common", "Rare", "Legendary"], VETRI, h0 - 70_000),
    build("5", owners.smalti, "Smalti — kiln enamels", ["Colour", "Surface"], ["Common", "Rare", "Epic", "Legendary"], SMALTI, h0 - 1_800),
  ]).then((list) => new Map(list.map((s) => [s.id, s])));
  return built;
}

// ---- views as the realms would return them --------------------------------

export function badgeOf(s: MockStore): StorageBadgeKind {
  const on = s.artworks.filter((a) => a.kind === "chain").length;
  const ipfs = s.artworks.length - on;
  return ipfs === 0 ? "onchain" : on === 0 ? "ipfs" : "mixed";
}

/** assets.Store JSON as the realm writes it (sealed mock stores), through the live schema. */
export function storeView(s: MockStore): UploadStore {
  const chainArt = s.artworks.filter((a) => a.kind === "chain");
  const onchainBytes = chainArt.reduce((n, a) => n + a.bytes.length, 0);
  return UploadStoreSchema.parse({
    id: s.id, owner: s.owner, label: s.label, state: "sealed", createdHeight: s.sealedHeight, sealedHeight: s.sealedHeight,
    artworks: s.artworks.length, slots: s.slotEnds.at(-1) ?? 0,
    onchainN: chainArt.length, ipfsN: s.artworks.length - chainArt.length, onchainBytes,
    received: onchainBytes, complete: true, nextUpload: -1,
    badge: badgeOf(s), traitTypes: s.traitTypes, tiers: s.tiers,
  });
}

export function traitList(s: MockStore, a: MockArtwork): Trait[] {
  return s.traitTypes.map((t, i) => ({ trait_type: t, value: a.traits[i] ?? "" })).filter((t) => t.value !== "");
}

/** One assets.Artworks item as the realm writes it, through the live schema. */
export function artworkView(s: MockStore, a: MockArtwork): Artwork {
  return ArtworkSchema.parse({
    index: a.index, kind: a.kind, mime: a.mime, mimeType: a.mime, size: a.bytes.length, have: a.bytes.length, complete: true,
    editions: a.editions, slotStart: a.slotEnd - a.editions, slotEnd: a.slotEnd,
    sha256: a.sha256, digest: "", cid: a.cid, title: a.title, tier: a.tier, traits: traitList(s, a),
  });
}

export function composition(s: MockStore): SetComposition {
  const slots = s.slotEnds.at(-1) ?? 0;
  const tiers = s.tiers.map((name) => {
    const arts = s.artworks.filter((a) => a.tier === name);
    return { name, slots: arts.reduce((n, a) => n + a.editions, 0), artworks: arts.length };
  });
  const traits: Record<string, Record<string, number>> = {};
  s.traitTypes.forEach((t, i) => {
    const byValue: Record<string, number> = (traits[t] = {});
    for (const a of s.artworks) {
      const v = a.traits[i];
      if (v) byValue[v] = (byValue[v] ?? 0) + a.editions;
    }
  });
  return { store: s.id, sealed: true, slots, artworks: s.artworks.length, tiers, untiered: { artworks: 0, slots: 0 }, traits };
}

export function dataUriOf(a: MockArtwork): string {
  let bin = "";
  for (const b of a.bytes) bin += String.fromCharCode(b);
  return `data:${a.mime};base64,${btoa(bin)}`;
}

/** The certificate SVG core.TokenURI returns for raster / IPFS tokens (§10.1). */
export function certificateSvg(collection: string, tid: string, a: MockArtwork): string {
  const esc = (t: string) => t.replace(/[<&>"']/g, "");
  const where = a.kind === "chain" ? `${a.mime.slice(6).toUpperCase()} · ${(a.bytes.length / 1024).toFixed(1)} KB · stored on-chain` : `IPFS · ${a.cid.slice(0, 14)}…`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#111"/>` +
    `<rect x="24" y="24" width="464" height="464" fill="none" stroke="#444" stroke-width="2"/>` +
    `<text x="256" y="190" fill="#ddd" font-family="monospace" font-size="22" text-anchor="middle">${esc(collection)} #${tid}</text>` +
    `<text x="256" y="236" fill="#ccc" font-family="monospace" font-size="18" text-anchor="middle">${esc(a.title)}</text>` +
    `<text x="256" y="276" fill="#c9a" font-family="monospace" font-size="16" text-anchor="middle">${esc(a.tier)} — creator tier</text>` +
    `<text x="256" y="316" fill="#888" font-family="monospace" font-size="14" text-anchor="middle">${esc(where)}</text>` +
    `<text x="256" y="346" fill="#888" font-family="monospace" font-size="14" text-anchor="middle">sha256 ${a.sha256.slice(0, 12)}…</text></svg>`
  );
}

// ---- mock IPFS gateways -----------------------------------------------------

export const MOCK_GATEWAYS: IpfsGateway[] = [
  { url: "https://gw-a.mock.invalid", style: "path", trustless: false },
  { url: "https://gw-b.mock.invalid", style: "subdomain", trustless: false },
];

const delay = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });

function mockGatewayFetch(stores: Map<string, MockStore>) {
  return async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    const cid = u.pathname.startsWith("/ipfs/") ? u.pathname.slice(6) : u.hostname.split(".")[0]!;
    const art = [...stores.values()].flatMap((s) => s.artworks).find((a) => a.cid === cid);
    await delay(250 + (cid.charCodeAt(cid.length - 1) % 7) * 90, init?.signal);
    if (!art || art.title === "Sea Glass") return new Response("not found", { status: 504 });
    if (u.hostname === "gw-a.mock.invalid" && art.title === "Amber Drop") {
      const evil = art.bytes.slice();
      evil[evil.length - 20] = evil[evil.length - 20]! ^ 0x5a;
      return new Response(evil as BodyInit, { status: 200 });
    }
    return new Response(art.bytes as BodyInit, { status: 200 });
  };
}

export async function mockFetchMedia(stores: Promise<Map<string, MockStore>>, spec: MediaSpec, opts?: { signal?: AbortSignal; priority?: number }): Promise<MediaResult> {
  return fetchVerified(spec, { gateways: MOCK_GATEWAYS, fetch: mockGatewayFetch(await stores), cache: false, signal: opts?.signal, priority: opts?.priority });
}

export const mockGatewayHosts = () => MOCK_GATEWAYS.map(gatewayHost);
