import { TransportError } from "@/chain/errors";
import { seedOf, sha256Hex } from "@/chain/provenance";
import type { Collection, Engine, Provenance } from "@/chain/schemas";
import { chain } from "@/config/chain";
import { ENGINE_TWINS, type EngineTwin } from "./bundled";
import { encodeParams, parseParamsSchema, type ParamValues } from "./paramsSchema";

/**
 * Instant art with the chain as the source of truth.
 *
 * For engines this site ships a byte-identical copy of, the artwork is drawn
 * in the browser from the token's on-chain inputs (collection state and
 * params, the revealed salt → seed) and shown at once. The chain's own render
 * (`core.TokenURI` / `core.RenderWith`) is fetched in the background and
 * compared byte for byte: equal → "verified on chain"; different → the
 * chain's render replaces the local one, a warning is shown and logged.
 *
 * Which engines qualify is decided by the engine registry, never by name:
 * the collection's engine id (= adapter package path) must be one of the
 * bundled engines, and the fingerprint core stored at registration
 * (sha256 of Render(SampleInput())) must equal the bundled copy's own
 * fingerprint. Living engines (output depends on block height) never
 * qualify, and neither do tokens of engines whose token art needs collection
 * state the copy does not see (EngineTwin.tokenArt "chain": Pafta's map
 * placement, Katman's store kits) — their Studio samples still qualify.
 * Token art passes the token's id (EngineTwin.render's tokenId: Kilim v2,
 * Strata v2, Rubrica v2 and Cantiere v2 draw it), samples pass "0" like
 * core.RenderWith. The fingerprint covers the default params only, so a collection
 * with params additionally needs (see `bundledParamsOk`): the bundled
 * engine's own validator accepts them (only "" or the exact canonical
 * JSON), the registry's ParamsSchema is the bundled copy's byte for byte,
 * and re-encoding the values in that schema's order gives the same bytes.
 * Everything else keeps the plain chain render.
 */

export interface BundledEngine {
  render: EngineTwin["render"];
  traits: EngineTwin["traits"];
  validateParams(params: string): boolean;
  paramsSchema: string | null;
  /** Token art is the chain's (EngineTwin.tokenArt). */
  chainTokenArt: boolean;
}

/** Engines with a TypeScript port, keyed by registry id (adapter pkg path). */
const BUNDLED: Record<string, BundledEngine> = Object.fromEntries(
  Object.entries(ENGINE_TWINS).map(([id, t]) => [
    id,
    {
      render: t.render,
      traits: t.traits,
      validateParams: t.validateParams,
      paramsSchema: t.paramsSchema,
      chainTokenArt: t.tokenArt === "chain",
    } satisfies BundledEngine,
  ]),
);

export function isBundledEngine(engineID: string): boolean {
  return Object.hasOwn(BUNDLED, engineID);
}

/** p/engine/v1 SampleInput().Seed — the fixed input of every fingerprint. */
export function engineSampleSeed(): Promise<string> {
  return sha256Hex(`${chain.provenanceDomain}|engine-sample|v1`);
}

const fingerprints = new Map<string, Promise<string>>();

/** sha256 of the bundled copy's sample render (params "") — what core.VerifyEngine checks on chain. */
export function bundledFingerprint(engineID: string): Promise<string> {
  const engine = BUNDLED[engineID];
  if (!engine) return Promise.reject(new Error(`no bundled engine ${engineID}`));
  let fp = fingerprints.get(engineID);
  if (!fp) {
    fp = engineSampleSeed().then((seed) => sha256Hex(engine.render(seed, "")));
    fingerprints.set(engineID, fp);
  }
  return fp;
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** core.gno: a collection's params string is at most 1,024 bytes. */
const MAX_PARAMS_BYTES = 1024;

/**
 * Whether `params` are inputs the bundled copy renders exactly as the chain
 * engine at `engineID` does. Without a registry record only the copy's own
 * validator is checked (the record check follows in engineTrust).
 * - "": every bundled engine's default; covered by the fingerprint.
 * - otherwise: the copy's validator accepts the string (it accepts only the
 *   canonical JSON, like the Gno ValidateParams the chain ran at
 *   CreateCollection), the record's ParamsSchema equals the copy's byte for
 *   byte, and JSON → values → encodeParams(chain schema) gives the very same
 *   bytes back.
 */
export function bundledParamsOk(engineID: string, params: string, record?: Engine): boolean {
  const engine = BUNDLED[engineID];
  if (!engine || byteLength(params) > MAX_PARAMS_BYTES || !engine.validateParams(params)) return false;
  if (params === "" || !record) return true;
  if (engine.paramsSchema === null || record.manifest.paramsSchema !== engine.paramsSchema) return false;
  let values: unknown;
  try {
    values = JSON.parse(params);
  } catch {
    return false;
  }
  if (typeof values !== "object" || values === null || Array.isArray(values)) return false;
  return encodeParams(parseParamsSchema(record.manifest.paramsSchema), values as ParamValues) === params;
}

export type Trust = "trusted" | "untrusted" | "unknown";

/**
 * Whether the local copy may stand in (until confirmed) for the chain's
 * render of an engine with these params (a collection's tokens — use
 * "token" — or a sample's). "unknown" while the registry record or the local
 * fingerprint is still loading; a failed read is "untrusted" (plain chain
 * path). Tokens of an engine whose token art is the chain's are "untrusted".
 */
export function engineTrust(
  engineID: string,
  params: string,
  record: Engine | undefined,
  recordFailed: boolean,
  localFingerprint: string | undefined,
  use: "token" | "sample" = "sample",
): Trust {
  if (!isBundledEngine(engineID) || recordFailed || !bundledParamsOk(engineID, params)) return "untrusted";
  if (use === "token" && BUNDLED[engineID]!.chainTokenArt) return "untrusted";
  if (!record || localFingerprint === undefined) return "unknown";
  if (record.id !== engineID || record.manifest.living) return "untrusted";
  if (!/^[0-9a-f]{64}$/.test(record.fingerprint) || record.fingerprint !== localFingerprint) return "untrusted";
  if (!bundledParamsOk(engineID, params, record)) return "untrusted";
  return "trusted";
}

/** The copy's render, or null when it refuses the params or exceeds the engine's size cap. */
function renderBundled(engine: BundledEngine, seed: string, params: string, maxSvgBytes: number, tokenId = "0"): string | null {
  if (!engine.validateParams(params)) return null;
  let svg: string;
  try {
    svg = engine.render(seed, params, tokenId);
  } catch {
    return null;
  }
  return byteLength(svg) <= maxSvgBytes ? svg : null;
}

/** safe.XMLEscape (p/safe/v1/text.gno). */
export function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

/** core's neutral placeholder (r/core/tokens.gno placeholderSVG): same for every token of a collection. */
export function placeholderSvg(name: string, label: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">` +
    `<rect width="512" height="512" fill="#111"/>` +
    `<text x="256" y="236" fill="#ddd" font-family="monospace" font-size="24" text-anchor="middle">` +
    xmlEscape(name) +
    `</text>` +
    `<text x="256" y="286" fill="#888" font-family="monospace" font-size="18" text-anchor="middle">` +
    xmlEscape(label) +
    `</text></svg>`
  );
}

/**
 * What `core.TokenURI(cid, tid)` should return, as SVG text — or null when
 * this site cannot say (unknown engine, salt not loaded, token out of range,
 * output over the engine's size cap, an engine whose token art is the
 * chain's). Before Final every token is core's
 * placeholder; engine art needs the revealed salt, so nothing secret is
 * ever needed or kept here.
 */
export async function localTokenSvg(
  c: Collection,
  tid: string,
  provenance: Provenance | undefined,
  maxSvgBytes: number,
): Promise<string | null> {
  if (!/^[1-9]\d{0,5}$/.test(tid) || Number(tid) > c.minted) return null;
  if (c.state !== "final") return placeholderSvg(c.name, "Unrevealed");
  const engine = BUNDLED[c.engineID];
  if (!engine || engine.chainTokenArt) return null;
  if (!provenance?.salt || provenance.cid !== c.id || provenance.chainId !== chain.chainId) return null;
  if (!engine.validateParams(c.params)) return null;
  const seed = await seedOf(provenance.domain ?? chain.provenanceDomain, c.id, tid, provenance.salt);
  return renderBundled(engine, seed, c.params, maxSvgBytes, tid);
}

/** What `core.RenderWith(engineID, params, seed)` should return, as SVG text (TokenID "0", like core). */
export function localSampleSvg(engineID: string, params: string, seed: string, maxSvgBytes: number): string | null {
  const engine = BUNDLED[engineID];
  return engine ? renderBundled(engine, seed, params, maxSvgBytes) : null;
}

/**
 * - `chain`: no local copy; this is the chain's render (or still loading).
 * - `local`: local render on screen, chain confirmation pending.
 * - `match`: the chain's render is byte-identical to the local one.
 * - `mismatch`: they differ; the chain's render is shown.
 * - `unverified`: local render shown, the chain could not be reached.
 */
export type ArtCheck = "chain" | "local" | "match" | "mismatch" | "unverified";

export interface ArtView {
  uri: string | undefined;
  check: ArtCheck;
  error: unknown;
}

/**
 * Picks what to show. `local` and `chainUri` are both
 * `data:image/svg+xml;base64,…`; equal strings ⇔ identical bytes. The chain
 * always wins: a different answer replaces the local render, and a chain
 * error other than "no node answered" (e.g. the token does not exist)
 * replaces it too.
 */
export function reconcileArt(local: string | null | undefined, chainUri: string | undefined, chainError: unknown): ArtView {
  if (chainUri !== undefined) {
    if (local == null) return { uri: chainUri, check: "chain", error: null };
    return chainUri === local ? { uri: local, check: "match", error: null } : { uri: chainUri, check: "mismatch", error: null };
  }
  if (chainError) {
    if (local != null && chainError instanceof TransportError) return { uri: local, check: "unverified", error: null };
    return { uri: undefined, check: "chain", error: chainError };
  }
  return local != null ? { uri: local, check: "local", error: null } : { uri: undefined, check: "chain", error: null };
}

const reported = new Set<string>();

/** Logs a local/chain disagreement once per artwork (console only; nothing leaves the browser). */
export function reportArtMismatch(key: string, local: string, chainUri: string): boolean {
  if (reported.has(key)) return false;
  reported.add(key);
  console.warn(
    `[art] chain render differs from this site's engine copy for ${key}; showing the chain's render.`,
    { localBytes: local.length, chainBytes: chainUri.length },
  );
  return true;
}
