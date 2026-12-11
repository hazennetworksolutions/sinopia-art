import type { Trait } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { CANTIERE_PARAMS_SCHEMA, CANTIERE_TRAIT_TYPES, cantiereSvg, cantiereTraits, validateCantiereParams } from "./cantiere";
import { CANTIEREV2_PARAMS_SCHEMA, cantiereV2Svg, cantiereV2TraitList, validateCantiereV2Params } from "./cantierev2";
import { EBRU_PARAMS_SCHEMA, ebruSvg, ebruTraitList, validateEbruParams } from "./ebru";
import { genesisSvg, genesisTraits } from "./genesis";
import { GIORNATE_PARAMS_SCHEMA, giornateSvg, giornateTraits, validateGiornateParams } from "./giornate";
import { GIORNATEV2_PARAMS_SCHEMA, giornatev2Svg, giornatev2Traits, validateGiornatev2Params } from "./giornatev2";
import { KATMAN_PARAMS_SCHEMA, katmanSvg, katmanTraits, parseKatmanParams, validateKatmanParams } from "./katman";
import { KILIM_PARAMS_SCHEMA, kilimSvg, kilimTraitList, validateKilimParams } from "./kilim";
import { KILIMV2_PARAMS_SCHEMA, kilimV2Svg, kilimV2TraitList, validateKilimV2Params } from "./kilimv2";
import { PAFTA_PARAMS_SCHEMA, paftaSvg, paftaTraitList, validatePaftaParams } from "./pafta";
import { RUBRICA_PARAMS_SCHEMA, RUBRICA_TRAIT_TYPES, rubricaSvg, rubricaTraits, validateParams as rubricaValidate } from "./rubrica";
import { RUBRICAV2_PARAMS_SCHEMA, rubricaV2Svg, rubricaV2TraitList, validateRubricaV2Params } from "./rubricav2";
import { SIMA_PARAMS_SCHEMA, simaSvg, simaTraitList, validateSimaParams } from "./sima";
import { STRATA_PARAMS_SCHEMA, strataSvg, strataTraitList, validateStrataParams } from "./strata";
import { STRATAV2_PARAMS_SCHEMA, strataV2Svg, strataV2TraitList, validateStrataV2Params } from "./stratav2";

/**
 * The engines this site ships a byte-identical TypeScript copy of, keyed by
 * registry id (= the adapter realm's package path in the current r/ set).
 *
 * Identity only: nothing here is shown as the engine's name, description,
 * author or fee — the site reads those from the chain (core.Engine). Whether
 * a copy may stand in for the chain's render is decided in localArt.ts
 * (registry id + on-chain fingerprint + the engine's own params validator),
 * never by a name.
 *
 * Not here: Cinar (engines/cinar.ts). It is a living engine — its art reads
 * the token's mint/last-move heights, transfer count and the current block
 * height — so neither a token nor a Studio sample is a function of (seed,
 * params, token id); engineTrust refuses living records anyway, and the site
 * shows the chain's TokenURI / RenderWith. Its twin is for a later "today"
 * view and time slider (core.TokenState + height, verified against
 * core.RenderWithInput at the same height; docs/engines/cinar.md).
 */

/** Registry id of one of the platform's own engine adapters (`r/…/engines/<name>`). */
export const platformEngineId = (name: string) => `${chain.namespace}/engines/${name}`;

/** Engine id of the platform's own genesis engine adaptor realm. */
export const GENESIS_ENGINE_ID = platformEngineId("genesis");

export interface EngineTwin {
  /**
   * Manifest.ParamsSchema of the Gno engine, byte for byte; null for an
   * engine without params (genesis accepts only "").
   */
  paramsSchema: string | null;
  /** The Gno engine's ValidateParams: true only for "" or its exact canonical JSON. */
  validateParams(params: string): boolean;
  /**
   * Render(Input{Seed: seed, Params: params, TokenID: tokenId}); throws on
   * params the validator refuses. tokenId defaults to "0", the TokenID core
   * passes for RenderWith (Studio, collection covers) and for the
   * fingerprint (SampleInput); token art passes the token's id. Engines whose
   * art does not read the token id ignore it.
   */
  render(seed: string, params: string, tokenId?: string): string;
  /** Traits(Input{…}) in core's shape; never renders. Throws on refused params. */
  traits(seed: string, params: string): Trait[];
  /**
   * "chain": a token's core.TokenURI is not render(seed, params, tid) —
   * it needs collection state this copy does not see (Pafta places each
   * token on the collection's map at the reveal; Katman draws from an
   * asset-store kit). Only Studio / RenderWith samples are drawn locally;
   * token art always comes from the chain. Unset: render() is the token art.
   */
  tokenArt?: "chain";
}

/**
 * genesis.gno Traits() order. Unlike GENESIS_TRAIT_TYPES (the TraitString of
 * the golden vectors) it includes Score, which core.TokenTraits returns.
 */
export const GENESIS_CHAIN_TRAIT_TYPES = ["Palette", "Shape", "Ground", "Frame", "Finish", "Aura", "Elements", "Symmetry", "Score", "Rarity"] as const;

const asTraits = <K extends string>(types: readonly K[], t: Record<K, string | number>): Trait[] =>
  types.map((k) => ({ trait_type: k, value: String(t[k]) }));

export const ENGINE_TWINS: Record<string, EngineTwin> = {
  [GENESIS_ENGINE_ID]: {
    paramsSchema: null,
    validateParams: (p) => p === "",
    render: (seed) => genesisSvg(seed),
    traits: (seed) => asTraits(GENESIS_CHAIN_TRAIT_TYPES, genesisTraits(seed)),
  },
  [platformEngineId("kilim")]: {
    paramsSchema: KILIM_PARAMS_SCHEMA,
    validateParams: validateKilimParams,
    render: (seed, params) => kilimSvg(seed, params),
    traits: (seed, params) => kilimTraitList(seed, params),
  },
  [platformEngineId("strata")]: {
    paramsSchema: STRATA_PARAMS_SCHEMA,
    validateParams: validateStrataParams,
    render: (seed, params) => strataSvg(seed, params),
    traits: (seed, params) => strataTraitList(seed, params),
  },
  [platformEngineId("rubrica")]: {
    paramsSchema: RUBRICA_PARAMS_SCHEMA,
    validateParams: (p) => rubricaValidate(p) === null,
    render: (seed, params) => rubricaSvg(seed, params),
    traits: (seed, params) => asTraits(RUBRICA_TRAIT_TYPES, rubricaTraits(seed, params)),
  },
  [platformEngineId("cantiere")]: {
    paramsSchema: CANTIERE_PARAMS_SCHEMA,
    validateParams: validateCantiereParams,
    render: (seed, params) => cantiereSvg(seed, params),
    traits: (seed, params) => {
      const t = cantiereTraits(seed, params);
      return asTraits(CANTIERE_TRAIT_TYPES, t as unknown as Record<(typeof CANTIERE_TRAIT_TYPES)[number], string | number>);
    },
  },
  [platformEngineId("giornate")]: {
    paramsSchema: GIORNATE_PARAMS_SCHEMA,
    validateParams: validateGiornateParams,
    render: (seed, params) => giornateSvg(seed, params),
    traits: (seed, params) => giornateTraits(seed, params),
  },
  // v2 signature engines and the new engines (docs/engines/integration-2026-11.md)
  [platformEngineId("kilimv2")]: {
    paramsSchema: KILIMV2_PARAMS_SCHEMA,
    validateParams: validateKilimV2Params,
    render: (seed, params, tokenId = "0") => kilimV2Svg(seed, params, tokenId), // the künye: token number in binary
    traits: (seed, params) => kilimV2TraitList(seed, params),
  },
  [platformEngineId("stratav2")]: {
    paramsSchema: STRATAV2_PARAMS_SCHEMA,
    validateParams: validateStrataV2Params,
    render: (seed, params, tokenId = "0") => strataV2Svg(seed, params, tokenId), // "Section n"
    traits: (seed, params) => strataV2TraitList(seed, params),
  },
  [platformEngineId("rubricav2")]: {
    paramsSchema: RUBRICAV2_PARAMS_SCHEMA,
    validateParams: validateRubricaV2Params,
    render: (seed, params, tokenId = "0") => rubricaV2Svg(seed, params, tokenId), // the folio
    traits: (seed, params) => rubricaV2TraitList(seed, params),
  },
  [platformEngineId("cantierev2")]: {
    paramsSchema: CANTIEREV2_PARAMS_SCHEMA,
    validateParams: validateCantiereV2Params,
    render: (seed, params, tokenId = "0") => cantiereV2Svg(seed, params, tokenId), // title block "TAV. n"
    traits: (seed, params) => cantiereV2TraitList(seed, params),
  },
  [platformEngineId("giornatev2")]: {
    paramsSchema: GIORNATEV2_PARAMS_SCHEMA,
    validateParams: validateGiornatev2Params,
    render: (seed, params) => giornatev2Svg(seed, params),
    traits: (seed, params) => giornatev2Traits(seed, params),
  },
  [platformEngineId("sima")]: {
    paramsSchema: SIMA_PARAMS_SCHEMA,
    validateParams: validateSimaParams,
    render: (seed, params) => simaSvg(seed, params),
    traits: (seed, params) => simaTraitList(seed, params),
  },
  [platformEngineId("ebru")]: {
    paramsSchema: EBRU_PARAMS_SCHEMA,
    validateParams: validateEbruParams,
    render: (seed, params) => ebruSvg(seed, params),
    traits: (seed, params) => ebruTraitList(seed, params),
  },
  [platformEngineId("pafta")]: {
    // Studio / RenderWith only: a reveal-mode collection places each token on its map after Final
    paramsSchema: PAFTA_PARAMS_SCHEMA,
    validateParams: validatePaftaParams,
    render: (seed, params) => paftaSvg(seed, params),
    traits: (seed, params) => paftaTraitList(seed, params),
    tokenArt: "chain",
  },
  [platformEngineId("katman")]: {
    // the built-in demo kit (store 0) only; a store kit's parts live in assets/v1 (kit loader: follow-up)
    paramsSchema: KATMAN_PARAMS_SCHEMA,
    validateParams: (p) => validateKatmanParams(p) && parseKatmanParams(p).store === 0,
    render: (seed, params) => katmanSvg(seed, params),
    traits: (seed, params) => katmanTraits(seed, params),
    tokenArt: "chain",
  },
};

/** The twin with each replacement applied once to its SVG, in order (the deploy's in-art edits). */
export function aliasTwin(src: EngineTwin, replace: readonly (readonly [string, string])[]): EngineTwin {
  if (replace.length === 0) return src;
  return {
    ...src,
    render: (seed, params, tokenId) => replace.reduce((svg, [from, to]) => svg.replace(from, () => to), src.render(seed, params, tokenId)),
  };
}

// Profile engineAliases (mainnet): an adapter name served by another twin.
for (const [name, alias] of Object.entries(chain.engineAliases)) {
  const src = ENGINE_TWINS[platformEngineId(alias.twin)];
  if (!src) throw new Error(`engineAliases.${name}: no bundled engine ${alias.twin}`);
  ENGINE_TWINS[platformEngineId(name)] = aliasTwin(src, alias.replace);
}
