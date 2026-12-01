// Writes out/_csp.conf for nginx (`include`) from the chain profile and the
// exported HTML: connect-src comes from deploy/chains/<id>.json, and every
// inline <script> Next emitted is allowed by its sha256 hash instead of
// 'unsafe-inline'. Run after `next build`.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
// Same selection as src/config/chain.ts (PROFILE_ID): file deploy/chains/<id>.json.
const profileId = process.env.NEXT_PUBLIC_PROFILE || process.env.NEXT_PUBLIC_CHAIN_ID || "onyx-1";
if (!/^[a-z0-9.-]+$/.test(profileId)) throw new Error(`bad profile id "${profileId}"`);
const profile = JSON.parse(readFileSync(path.join(root, "..", "deploy", "chains", `${profileId}.json`), "utf8"));

// IPFS gateways (uploaded collections, design §12.3/§12.4): fetched with
// fetch() only, so they go into connect-src and never into img-src; the bytes
// are sha256-checked against the chain and shown as blob:/data: URLs.
// "subdomain" gateways serve https://<cid>.ipfs.<host>/, hence the wildcard.
function gatewaySources(list = []) {
  return list.map((g) => {
    const u = new URL(g.url);
    return g.style === "subdomain" ? `${u.protocol}//*.ipfs.${u.host}` : u.origin;
  });
}

const origins = [
  ...new Set([
    ...[...profile.rpc, ...profile.indexer].map((u) => new URL(u).origin),
    ...gatewaySources(profile.ipfsGateways),
    // Pinning APIs the creator wizard may upload to (the creator's own key, in memory).
    ...(profile.pinningApis ?? []).map((u) => new URL(u).origin),
  ]),
];

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return htmlFiles(p);
    return name.endsWith(".html") ? [p] : [];
  });
}

const hashes = new Set();
const inline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
for (const file of htmlFiles(out)) {
  for (const m of readFileSync(file, "utf8").matchAll(inline)) {
    if (m[1]) hashes.add(`'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  }
}

const policy = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].sort().join(" ")}`.trim(),
  // React writes style attributes (progress bars, curve animation lengths).
  "style-src 'self' 'unsafe-inline'",
  // Artwork is data: (SVG, on-chain raster) or blob: (verified raster bytes)
  // built by this site; no external images, so no IP leak to creators.
  // sinopia4 media (core.TokenURI data:<mime>;base64 PNG/WebP/JPEG/SVG) needs
  // nothing more: the data URI is decoded with atob (no fetch of data:, so
  // connect-src stays chain-only), sha256/header-checked, and shown as
  // blob: (raster) or a sanitized SVG data: URI; ipfs:// URIs are never
  // used as a src, their bytes come through the connect-src gateways.
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${origins.join(" ")}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

writeFileSync(path.join(out, "_csp.conf"), `add_header Content-Security-Policy "${policy}" always;\n`);
console.log(`csp (${profileId}): ${hashes.size} inline script hashes, connect-src ${origins.length} origins -> out/_csp.conf`);
