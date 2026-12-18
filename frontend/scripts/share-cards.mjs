// Share cards: for every token of a Final collection, writes out/s/<cid>/<tid>/index.html
// (Open Graph / X card tags, then a redirect to /token/?c=<cid>&t=<tid>) and card.png
// (1200x630: the token's own core.TokenURI image on a blurred copy of itself, with the logo).
// The site is a static export, so a per-token preview has to be built here. Run after
// `next build` and before csp.mjs. A read error skips that token; the Share button then
// falls back to the plain token URL (it checks that the card page exists).
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");

/** Reads one value through the profile's RPC list, falling back to the next node on an error. */
async function qeval(rpcs, core, expr) {
  const data = Buffer.from(`${core}.${expr}`).toString("base64");
  let last;
  for (const rpc of rpcs) {
    try {
      const u = `${rpc.replace(/\/$/, "")}/abci_query?path=${encodeURIComponent('"vm/qeval"')}&data=${encodeURIComponent(data)}`;
      const res = await fetch(u, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const r = (await res.json()).result.response.ResponseBase;
      if (r.Error) throw new Error("query error");
      return Buffer.from(r.Data, "base64").toString("utf8");
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** The string value of a qeval result `("…" string)`, the first result when there are several (string, error). */
export function gnoString(v) {
  const m = /^\("((?:[^"\\]|\\.)*)" string\)/s.exec(v.trim());
  if (!m) throw new Error("not a string result");
  return JSON.parse(`"${m[1]}"`);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Width and height of PNG, JPEG or WebP bytes; null when unknown. */
export function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
    return null;
  }
  if (b.length > 30 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const k = b.toString("ascii", 12, 16);
    if (k === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === "VP8L") { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
    if (k === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

/** The artwork box on the card: the image's own aspect, at most 520x560, centred in the left zone. */
export function artBox(size) {
  const r = size && size.w > 0 && size.h > 0 ? size.w / size.h : 3 / 4;
  let w = 520, h = w / r;
  if (h > 560) { h = 560; w = h * r; }
  return { x: Math.round(330 - w / 2), y: Math.round(315 - h / 2), w: Math.round(w), h: Math.round(h) };
}

/** The 1200x630 card as SVG: the artwork (any data: image) in front of a blurred, tinted copy of itself. */
export function cardSvg(dataUri, logo, box = artBox(null)) {
  const img = esc(dataUri);
  const { x, y, w, h } = box;
  const logoUri = `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630">
<defs><filter id="bl" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="34"/></filter>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="14"/><feOffset dy="12"/><feComponentTransfer><feFuncA type="linear" slope=".35"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<clipPath id="ac"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/></clipPath></defs>
<rect width="1200" height="630" fill="#f3e9d6"/>
<image href="${img}" x="-60" y="-60" width="1320" height="750" preserveAspectRatio="xMidYMid slice" filter="url(#bl)" opacity=".55"/>
<rect width="1200" height="630" fill="#f3e9d6" opacity=".45"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#fbf7ef" filter="url(#sh)"/>
<g clip-path="url(#ac)"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fbf7ef"/><image href="${img}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/></g>
<rect x="640" y="230" width="460" height="170" rx="22" fill="#fbf7ef" opacity=".94"/>
<image href="${logoUri}" x="700" y="268" width="340" height="87"/>
<rect x="830" y="376" width="80" height="3" fill="#9a4325"/>
</svg>`;
}

export function pageHtml({ site, title, description, pageUrl, imageUrl, tokenPath, alt }) {
  const t = esc(title), d = esc(description), a = esc(alt);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${t}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(site + tokenPath)}">
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Sinopia">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:image" content="${esc(imageUrl)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${a}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${esc(imageUrl)}">
<meta name="twitter:image:alt" content="${a}">
<meta http-equiv="refresh" content="0; url=${esc(tokenPath)}">
</head><body><p><a href="${esc(tokenPath)}">${t}</a></p></body></html>
`;
}

async function main() {
  if (process.env.NEXT_PUBLIC_MOCK === "1" || process.env.SHARE_CARDS === "0") {
    console.log("share-cards: skipped (mock build or SHARE_CARDS=0)");
    return;
  }
  // Same selection as src/config/chain.ts and csp.mjs.
  const profileId = process.env.NEXT_PUBLIC_PROFILE || process.env.NEXT_PUBLIC_CHAIN_ID || "onyx-1";
  if (!/^[a-z0-9.-]+$/.test(profileId)) throw new Error(`bad profile id "${profileId}"`);
  const profile = JSON.parse(readFileSync(path.join(root, "..", "deploy", "chains", `${profileId}.json`), "utf8"));
  const site = String(profile.siteUrl || "").replace(/\/$/, "");
  const rpcs = (Array.isArray(profile.rpc) ? profile.rpc : [profile.rpc]).filter(Boolean);
  const q = (expr) => qeval(rpcs, profile.realms.core, expr);
  const lockup = readFileSync(path.join(import.meta.dirname, "share-card-lockup.svg"));
  let cols;
  try {
    cols = JSON.parse(gnoString(await q("Collections(0, 100)")));
  } catch (e) {
    console.warn(`share-cards: collections unreadable (${e.message}); no cards written`);
    return;
  }
  let n = 0, skipped = 0;
  for (const c of cols.filter((x) => x.state === "final")) {
    const cid = String(c.cid);
    for (let tid = 1; tid <= Number(c.minted); tid++) {
      try {
        const uri = gnoString(await q(`TokenURI("${cid}", "${tid}")`));
        if (!/^data:image\/(svg\+xml|png|webp|jpeg);base64,/.test(uri)) throw new Error("not a data: image");
        let rarity = "";
        try {
          const traits = JSON.parse(gnoString(await q(`TokenTraits("${cid}", "${tid}")`)));
          rarity = traits.find((x) => x.trait_type === "Rarity")?.value ?? "";
        } catch {
          /* traits are optional on the card */
        }
        // An SVG artwork is drawn on its own first (840 px wide) and placed as PNG: resvg can
        // abort on some filters (feDisplacementMap) when the SVG is nested as a scaled image.
        let art = uri, bytes = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
        if (uri.startsWith("data:image/svg+xml;base64,")) {
          bytes = Buffer.from(new Resvg(bytes, { fitTo: { mode: "width", value: 840 } }).render().asPng());
          art = `data:image/png;base64,${bytes.toString("base64")}`;
        }
        const png = new Resvg(cardSvg(art, lockup, artBox(imageSize(bytes))), { fitTo: { mode: "width", value: 1200 } }).render().asPng();
        const dir = path.join(out, "s", cid, String(tid));
        mkdirSync(dir, { recursive: true });
        writeFileSync(path.join(dir, "card.png"), png);
        const title = `${c.name} #${tid}${rarity ? ` · ${rarity}` : ""}`;
        writeFileSync(path.join(dir, "index.html"), pageHtml({
          site,
          title,
          description: "Drawn by the chain on Gno.land. Recompute it from the chain on Sinopia.",
          pageUrl: `${site}/s/${cid}/${tid}/`,
          imageUrl: `${site}/s/${cid}/${tid}/card.png`,
          tokenPath: `/token/?c=${cid}&t=${tid}`,
          alt: `${title}: the artwork as core.TokenURI returns it`,
        }));
        n++;
      } catch (e) {
        skipped++;
        console.warn(`share-cards: c=${cid} t=${tid} skipped (${e.message})`);
      }
    }
  }
  console.log(`share-cards (${profileId}): ${n} cards written, ${skipped} skipped -> out/s/`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
