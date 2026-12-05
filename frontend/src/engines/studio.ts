import { chain } from "@/config/chain";
import { sha256Hex } from "@/chain/provenance";
import type { Engine, Trait } from "@/chain/schemas";
import { ENGINE_TWINS, GENESIS_CHAIN_TRAIT_TYPES, GENESIS_ENGINE_ID } from "./bundled";

export { GENESIS_ENGINE_ID, platformEngineId } from "./bundled";

const SHORT_ENGINE = /^[a-z][a-z0-9]{0,31}$/;

/**
 * Studio's ?engine= value: a full engine id, or the short name of a platform
 * engine ("giornatev2"), which keeps shared links short. Anything else is
 * passed through and matched against the registry as an id.
 */
export function engineFromParam(param: string): string {
  return SHORT_ENGINE.test(param) ? `${chain.namespace}/engines/${param}` : param;
}

/** The ?engine= value for an engine id: the short name for platform engines, else the full id. */
export function engineParamFor(id: string): string {
  const prefix = `${chain.namespace}/engines/`;
  const rest = id.startsWith(prefix) ? id.slice(prefix.length) : "";
  return SHORT_ENGINE.test(rest) ? rest : id;
}

/**
 * What this site knows about the genesis engine without asking the chain.
 * Studio falls back to it (clearly labelled) when the engine registry can
 * not be read, so the local preview still works before the realms deploy.
 * The other bundled engines have no such record: their name, description,
 * author and fee are only ever shown as the chain reports them.
 */
export const GENESIS_LOCAL_RECORD: Engine = {
  id: GENESIS_ENGINE_ID,
  pkgPath: `${chain.pkgNamespace}/art/genesis/v1`,
  manifest: {
    name: "Genesis",
    version: "1.0.0",
    description:
      "Radial compositions from ten weighted layers — palette, shape, ground, frame, finish, aura, element count and symmetry. 1,254,400 trait combinations with score-based rarity.",
    license: "CC-BY-NC-4.0",
    author: /g1[02-9ac-hj-np-z]{38}/.exec(chain.namespace)?.[0] ?? "",
    paramsSchema: "{}",
    traitTypes: [...GENESIS_CHAIN_TRAIT_TYPES],
    living: false,
    maxSVGBytes: 65536,
    feeBps: 0, // engines/genesis config.gno AuthorFeeBps (decision §6-4)
    kind: "svg",
    maxMediaBytes: 0,
  },
  status: "unverified",
  claimed: false,
  fingerprint: "",
  effectiveFeeBps: 0,
  mutable: false,
  collections: 0,
  registeredHeight: 0,
  reservation: "",
  priority: 0,
  supersededBy: null,
  deprecatedBy: null,
};

/** Sample seed i for Studio previews — same formula as p/engine/v1 SampleSeed. */
export function studioSeed(i: number): Promise<string> {
  return sha256Hex(`${chain.provenanceDomain}|sample|v1|${i}`);
}

export interface LocalEngine {
  /** core.RenderWith's art (tokenId "0"); the mock passes a token's id for its TokenURI. */
  svg(seed: string, params: string, tokenId?: string): string;
  traits(seed: string, params: string): Trait[];
  /** The engine's own ValidateParams ("" or its exact canonical JSON). */
  validateParams(params: string): boolean;
  /** Manifest.ParamsSchema of the bundled copy (null: no params). */
  paramsSchema: string | null;
}

/**
 * Engines that have a TypeScript port for instant, clearly-labelled local
 * previews (Studio) and local trait distributions. Same table as
 * localArt.ts BUNDLED (engines/bundled.ts).
 */
// Null prototype: ids come from the chain, so "__proto__" or "constructor"
// must look up nothing rather than Object.prototype members.
export const LOCAL_ENGINES: Record<string, LocalEngine | undefined> = Object.assign(
  Object.create(null) as Record<string, LocalEngine | undefined>,
  Object.fromEntries(
    Object.entries(ENGINE_TWINS).map(([id, t]) => [
      id,
      { svg: t.render, traits: t.traits, validateParams: t.validateParams, paramsSchema: t.paramsSchema } satisfies LocalEngine,
    ]),
  ),
);

/**
 * Whether Studio may draw `params` with the local copy: the copy's own
 * validator accepts them, and for a params engine the registry's
 * ParamsSchema is the copy's byte for byte (else the form could produce
 * values the copy does not know).
 */
export function localPreviewable(local: LocalEngine, record: Engine, params: string): boolean {
  if (!local.validateParams(params)) return false;
  return local.paramsSchema === null || record.manifest.paramsSchema === local.paramsSchema;
}
