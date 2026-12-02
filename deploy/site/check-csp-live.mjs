// Live site (through the CDN): is the sha256 of every inline <script> in the CSP header?
// If the CDN rewrites the HTML (script loaders, minification, injection) the hashes no longer match and pages break.
// Usage: node check-csp-live.mjs <host>
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const host = process.argv[2];
if (!host) { console.error("usage: node check-csp-live.mjs <host>"); process.exit(2); }
const inline = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g; // same as scripts/csp.mjs
const hashOf = (s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
let bad = 0;
// Source lists too: img-src has no remote origin ('self' data: blob:), and connect-src is exactly the chain
// profile's RPC + indexer + IPFS gateway + pinning API origins (the same rule as frontend/scripts/csp.mjs).
const profileId = process.env.NEXT_PUBLIC_PROFILE || process.env.NEXT_PUBLIC_CHAIN_ID || "onyx-1"; // the same choice as frontend/src/config/chain.ts
const profile = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "chains", `${profileId}.json`), "utf8"));
const gw = (profile.ipfsGateways ?? []).map((g) => { const u = new URL(g.url); return g.style === "subdomain" ? `${u.protocol}//*.ipfs.${u.host}` : u.origin; });
const wantConnect = new Set(["'self'", ...[...profile.rpc, ...profile.indexer].map((u) => new URL(u).origin), ...gw, ...(profile.pinningApis ?? []).map((u) => new URL(u).origin)]);
const directive = (csp, name) => (csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name + " ")) ?? "").split(/\s+/).slice(1);
for (const p of ["/", "/explore/", "/collection/", "/token/", "/mint/", "/studio/", "/create/"]) {
  const r = await fetch(`https://${host}${p}`, { headers: { "cache-control": "no-cache" } });
  const csp = r.headers.get("content-security-policy") ?? "";
  if (r.status !== 200 || !csp) { console.log(`::error::${p}: kod ${r.status}, CSP ${csp ? "var" : "YOK"}`); bad++; continue; }
  const img = directive(csp, "img-src");
  if (img.join(" ") !== "'self' data: blob:") { console.log(`::error::${p}: img-src "${img.join(" ")}" (beklenen: 'self' data: blob:)`); bad++; }
  const conn = new Set(directive(csp, "connect-src"));
  const extra = [...conn].filter((o) => !wantConnect.has(o));
  const missing = [...wantConnect].filter((o) => !conn.has(o));
  if (extra.length || missing.length) { console.log(`::error::${p}: connect-src fazla [${extra.join(" ")}] eksik [${missing.join(" ")}]`); bad++; }
  const html = await r.text();
  let n = 0;
  for (const m of html.matchAll(inline)) {
    if (!m[1]) continue;
    n++;
    if (!csp.includes(hashOf(m[1]))) { console.log(`::error::${p}: inline script hash missing from the CSP ${hashOf(m[1])}`); bad++; }
  }
  if (/cloudflareinsights|rocket-loader/.test(html)) console.log(`::warning::${p}: Cloudflare HTML'e script eklemis (CSP engeller)`);
  console.log(`OK   ${p}: ${n} inline scripts checked`);
}
process.exit(bad ? 1 : 0);
