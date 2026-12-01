#!/usr/bin/env node
// Compares what the chain returned for a collection's tokens with this site's TypeScript twin of
// the engine (the same code localArt.ts uses for instant art). Used by scripts/e2e-onyx.sh engine.
//   node scripts/twin-check.mjs <engine> <params> --validate     # exit 0 iff the twin accepts params
//   node scripts/twin-check.mjs <engine> <params> <tokens.json>  # exit 0 iff every token matches
// tokens.json: [{"tid": "1", "seed": "<64 hex>", "svg_b64": "<base64 of the SVG in core.TokenURI>",
//                "traits": [{"trait_type": …, "value": …}] (core.TokenTraits),
//                optional per engine:
//                "cid", "salt"   Pafta (reveal-mode Final collection): core.Salt(cid); the token is placed on the map
//                "state": {"mintHeight", "lastMoveHeight", "moves"} (core.TokenState) and "height" (the block
//                               height TokenURI was read at): Cinar (living; compare at that height)}, …]
// Token ids reach the art of Kilim v2, Strata v2, Rubrica v2 and Cantiere v2 (core passes Input.TokenID = tid).
// Katman: the demo kit (store 0) only; a store kit needs the kit loader (docs/engines/integration-2026-11.md).
// Needs Node >= 22.18 / 23.6 (runs the .ts twins with built-in type stripping). Reads nothing secret.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// The twins import "@/…" (tsconfig paths) and extensionless relative modules, as the Next build allows.
const SRC = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    let s = spec;
    if (s.startsWith("@/")) s = new URL(s.slice(2), SRC).href;
    if ((s.startsWith("file:") || s.startsWith(".")) && !/\.[cm]?[jt]s$/.test(s)) s += ".ts";
    return next(s, ctx);
  },
});

const list = (types, t) => types.map((k) => ({ trait_type: k, value: String(t[k]) }));
// genesis.gno Traits() order (includes Score, which GENESIS_TRAIT_TYPES / TraitString leave out)
const GENESIS_CHAIN = ["Palette", "Shape", "Ground", "Frame", "Finish", "Aura", "Elements", "Symmetry", "Score", "Rarity"];

// svg(seed, params, token) / traits(seed, params, token); token = one tokens.json entry (or undefined)
const TWINS = {
  async genesis() {
    const m = await import("../src/engines/genesis.ts");
    return { validate: (p) => p === "", svg: (s) => m.genesisSvg(s), traits: (s) => list(GENESIS_CHAIN, m.genesisTraits(s)) };
  },
  async kilim() {
    const m = await import("../src/engines/kilim.ts");
    return { validate: m.validateKilimParams, svg: (s, p) => m.kilimSvg(s, p), traits: (s, p) => m.kilimTraitList(s, p) };
  },
  async strata() {
    const m = await import("../src/engines/strata.ts");
    return { validate: m.validateStrataParams, svg: (s, p) => m.strataSvg(s, p), traits: (s, p) => m.strataTraitList(s, p) };
  },
  async rubrica() {
    const m = await import("../src/engines/rubrica.ts");
    return { validate: (p) => m.validateParams(p) === null, svg: (s, p) => m.rubricaSvg(s, p), traits: (s, p) => list(m.RUBRICA_TRAIT_TYPES, m.rubricaTraits(s, p)) };
  },
  async cantiere() {
    const m = await import("../src/engines/cantiere.ts");
    return { validate: m.validateCantiereParams, svg: (s, p) => m.cantiereSvg(s, p), traits: (s, p) => list(m.CANTIERE_TRAIT_TYPES, m.cantiereTraits(s, p)) };
  },
  async giornate() {
    const m = await import("../src/engines/giornate.ts");
    return { validate: m.validateGiornateParams, svg: (s, p) => m.giornateSvg(s, p), traits: (s, p) => m.giornateTraits(s, p) };
  },
  async kilimv2() {
    const m = await import("../src/engines/kilimv2.ts");
    return { validate: m.validateKilimV2Params, svg: (s, p, t) => m.kilimV2Svg(s, p, t?.tid ?? "0"), traits: (s, p) => m.kilimV2TraitList(s, p) };
  },
  async stratav2() {
    const m = await import("../src/engines/stratav2.ts");
    return { validate: m.validateStrataV2Params, svg: (s, p, t) => m.strataV2Svg(s, p, t?.tid ?? "0"), traits: (s, p) => m.strataV2TraitList(s, p) };
  },
  async rubricav2() {
    const m = await import("../src/engines/rubricav2.ts");
    return { validate: m.validateRubricaV2Params, svg: (s, p, t) => m.rubricaV2Svg(s, p, t?.tid ?? "0"), traits: (s, p) => m.rubricaV2TraitList(s, p) };
  },
  async cantierev2() {
    const m = await import("../src/engines/cantierev2.ts");
    return { validate: m.validateCantiereV2Params, svg: (s, p, t) => m.cantiereV2Svg(s, p, t?.tid ?? "0"), traits: (s, p) => m.cantiereV2TraitList(s, p) };
  },
  async giornatev2() {
    const m = await import("../src/engines/giornatev2.ts");
    return { validate: m.validateGiornatev2Params, svg: (s, p) => m.giornatev2Svg(s, p), traits: (s, p) => m.giornatev2Traits(s, p) };
  },
  async sima() {
    const m = await import("../src/engines/sima.ts");
    return { validate: m.validateSimaParams, svg: (s, p) => m.simaSvg(s, p), traits: (s, p) => m.simaTraitList(s, p) };
  },
  async ebru() {
    const m = await import("../src/engines/ebru.ts");
    return { validate: m.validateEbruParams, svg: (s, p) => m.ebruSvg(s, p), traits: (s, p) => m.ebruTraitList(s, p) };
  },
  async cinar() {
    // living: the token's TokenState and the height the chain rendered at are inputs (RenderWithInput)
    const m = await import("../src/engines/cinar.ts");
    const input = (s, p, t) => {
      if (!t?.state || t.height === undefined) throw new Error(`token ${t?.tid}: cinar needs "state" (core.TokenState) and "height"`);
      return { seed: s, params: p, collectionId: t.cid ?? "0", tokenId: t.tid, mintHeight: t.state.mintHeight, lastMoveHeight: t.state.lastMoveHeight, moves: t.state.moves, height: t.height };
    };
    return { validate: m.validateCinarParams, svg: (s, p, t) => m.cinarSvg(input(s, p, t)), traits: (s, p, t) => m.cinarTraitList(input(s, p, t)) };
  },
  async pafta() {
    // a reveal-mode Final collection places every token on its map (cid + core.Salt); otherwise the standalone sheet
    const m = await import("../src/engines/pafta.ts");
    const place = (t) => (t?.cid && t?.salt ? m.paftaPlacement(t.cid, Number(t.tid), t.salt) : null);
    return {
      validate: m.validatePaftaParams,
      svg: async (s, p, t) => {
        const pl = await place(t);
        return pl ? m.paftaSheetSvg(s, p, pl) : m.paftaSvg(s, p);
      },
      traits: async (s, p, t) => {
        const pl = await place(t);
        return m.paftaTraitList(s, p, pl ?? undefined);
      },
    };
  },
  async katman() {
    const m = await import("../src/engines/katman.ts");
    const demo = (p) => m.validateKatmanParams(p) && m.parseKatmanParams(p).store === 0;
    return { validate: demo, svg: (s, p) => m.katmanSvg(s, p), traits: (s, p) => m.katmanTraits(s, p) };
  },
};

const [name, params, arg] = process.argv.slice(2);
if (!name || params === undefined || !arg || !Object.hasOwn(TWINS, name)) {
  console.error(`usage: twin-check.mjs <${Object.keys(TWINS).join("|")}> <params> (--validate | tokens.json)`);
  process.exit(2);
}
const twin = await TWINS[name]();
if (!twin.validate(params)) {
  console.log(`twin: ${name} refuses params ${JSON.stringify(params)} (must be "" or the canonical JSON${name === "katman" ? "; store kits need the kit loader" : ""})`);
  process.exit(1);
}
if (arg === "--validate") {
  console.log(`twin: ${name} accepts params ${JSON.stringify(params)}`);
  process.exit(0);
}

const sha = (b) => createHash("sha256").update(b).digest("hex");
const tokens = JSON.parse(readFileSync(arg, "utf8"));
let bad = 0;
for (const t of tokens) {
  const chainSvg = Buffer.from(t.svg_b64, "base64");
  const localSvg = Buffer.from(await twin.svg(t.seed, params, t), "utf8");
  const svgOk = chainSvg.equals(localSvg);
  const localTraits = (await twin.traits(t.seed, params, t)).map((x) => ({ trait_type: x.trait_type, value: String(x.value) }));
  const traitsOk = JSON.stringify(localTraits) === JSON.stringify(t.traits);
  if (!svgOk || !traitsOk) bad++;
  console.log(
    `token ${t.tid}: svg ${svgOk ? "OK" : "MISMATCH"} (chain ${chainSvg.length} B ${sha(chainSvg).slice(0, 16)}…, twin ${localSvg.length} B ${sha(localSvg).slice(0, 16)}…), ` +
      `traits ${traitsOk ? "OK" : `MISMATCH chain ${JSON.stringify(t.traits)} twin ${JSON.stringify(localTraits)}`}`,
  );
}
console.log(`twin check ${name}: ${tokens.length - bad}/${tokens.length} tokens match`);
process.exit(bad === 0 && tokens.length > 0 ? 0 : 1);
