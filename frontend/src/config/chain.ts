import { z } from "zod";
import gnoland1 from "../../../deploy/chains/gnoland-1.json";
import onyx1 from "../../../deploy/chains/onyx-1.json";
import onyx1Sinopia4 from "../../../deploy/chains/onyx-1.sinopia4.json";

/**
 * Build-time chain profile. The JSON files in platform/deploy/chains are the
 * single source of truth for chain id, endpoints and realm paths; nothing in
 * the frontend hard-codes any of them. Add a chain by adding its JSON file
 * and one line to `PROFILES`; the key is the file name without ".json"
 * (scripts/csp.mjs reads the same file).
 *
 * A build serves exactly one core (docs/mainnet-plan.md §4.4): `onyx-1` is
 * the sinopia3 site (until 2026-11-28), `onyx-1.sinopia4` the live core since the switch
 * (R9, deploy.yml sets it). Select with NEXT_PUBLIC_PROFILE
 * (falls back to NEXT_PUBLIC_CHAIN_ID, then "onyx-1").
 */
export const PROFILES: Record<string, unknown> = {
  "gnoland-1": gnoland1,
  "onyx-1": onyx1,
  "onyx-1.sinopia4": onyx1Sinopia4,
};

const url = z.url({ protocol: /^https$/ });
const pkgPath = z.string().regex(/^gno\.land\/[pr]\/[a-z0-9_/.-]+$/);

export const ChainProfileSchema = z.object({
  chainId: z.string().min(1),
  label: z.string().min(1),
  rpc: z.array(url).min(1),
  indexer: z.array(url).min(1),
  gnoweb: url,
  namespace: pkgPath,
  pkgNamespace: pkgPath,
  realms: z.object({
    core: pkgPath,
    mint: pkgPath,
    market: pkgPath,
    reader: pkgPath,
    gallery: pkgPath,
    // Uploaded collections (docs/uploaded-collections.md §13). Optional, so a
    // profile without them simply has no upload views.
    assets: pkgPath.optional(),
    upload: pkgPath.optional(),
  }),
  gasPrice: z.string().regex(/^\d+ugnot\/\d+gas$/),
  // Optional fields with defaults, so older profiles stay valid.
  users: pkgPath.default("gno.land/r/sys/users"),
  avgBlockMs: z.number().int().positive().default(3540),
  // Sets MsgCall.max_deposit from the measured storage deposits (see
  // chain/msgs.ts). Without it the chain may lock up to its DefaultDeposit
  // (100 GNOT on onyx-1) per message. Kill switch only, keep it on.
  maxDeposit: z.boolean().default(true),
  // Hash domain prefix used by the realms' provenance scheme. Defaults to the
  // last namespace segment (the platform slug); the provenance JSON may also
  // carry it explicitly, which wins.
  provenanceDomain: z.string().regex(/^[a-z0-9-]+$/).optional(),
  // core.ListingDeposit(): the deposit return a buyer attaches on top of the
  // price and the market pays to the seller (the chain refunds the listing's
  // freed storage deposit to the buyer). market/v1 pins it into each listing
  // at List (code review L2), so a Buy sends the listing's own value; this one only
  // previews a new listing.
  listingDepositUgnot: z.number().int().nonnegative().default(0),
  // core.ListingDepositCap: planBuy and the allowlist accept a listing's
  // pinned deposit return only within 0..this (admin op listing.deposit is
  // capped on chain at the same value).
  listingDepositMaxUgnot: z.number().int().nonnegative().default(5_000_000),
  // --- site ---------------------------------------------------------------------
  // Canonical origin of the site this profile is built for: canonical links, Open
  // Graph, sitemap and robots.txt. Mainnet = https://sinopia.land, Onyx = testnet.
  siteUrl: z.string().url().default("https://testnet.sinopia.land"),
  // false: every page carries noindex and the sitemap is empty (a test network's
  // site stays reachable but leaves search results to the mainnet site).
  searchIndex: z.boolean().default(true),
  // --- uploaded collections -------------------------------------------------
  // Engine id of the platform upload adapter: the only engine trusted for
  // upload views and storage badges (§9). Collections of any other engine are
  // "computed". No collection can carry this id before the adapter is
  // deployed and registered, so listing it early is harmless.
  uploadEngine: pkgPath.optional(),
  // p/…/sinopia/media/v1 (CID grammar, CheckImage, Permute); informational.
  mediaPkg: pkgPath.optional(),
  // false until assets/v1 + engines/upload are deployed and registered: the
  // creator wizard stays off; collector views work either way.
  uploadsDeployed: z.boolean().default(false),
  // Collection ids the platform made for its own testing (E2E, QA). Explore
  // hides them behind a toggle and they are never picked as the current drop;
  // their pages stay reachable by link.
  testCollections: z.array(z.string().regex(/^\d+$/)).default([]),
  // Collection ids whose creator key and beacon key are both held by the
  // platform operator (showcase and test drops). Their "2/2" badge assumes no
  // collusion between two keys of the same party, so the site labels them
  // "Sinopia drop" (config key name kept as operatorDrops).
  operatorDrops: z.array(z.string().regex(/^\d+$/)).default([]),
  // The platform engines the home hero draws from, by adapter name
  // (`<namespace>/engines/<name>`), one per tile in order and repeated to fill
  // the grid. Each needs a bundled TypeScript copy (first frame, fallback);
  // the chain's RenderWith replaces it.
  heroEngines: z.array(z.string().regex(/^[a-z0-9]+$/)).min(1).default(["genesis"]),
  // Mainnet ships each engine's latest version under its plain name: an
  // adapter name served by another bundled copy, with the exact string
  // replacements the mainnet deploy applied to that engine's SVG output, e.g.
  // {"kilim": {"twin": "kilimv2", "replace": [["<title>Kilim, Niyet: ", "<title>Kilim: "]]}}.
  engineAliases: z
    .record(
      z.string().regex(/^[a-z0-9]+$/),
      z.object({
        twin: z.string().regex(/^[a-z0-9]+$/),
        replace: z.array(z.tuple([z.string().min(1), z.string()])).default([]),
      }),
    )
    .default({}),
  // Ordered IPFS gateways (§12.2/§12.3). "path": https://host/ipfs/<cid>;
  // "subdomain": https://<cid>.ipfs.host/ (dweb.link, w3s.link redirect path
  // requests there). trustless: raw blocks only (?format=raw), so UnixFS
  // files are not fetched from it.
  ipfsGateways: z
    .array(
      z.object({
        url: url,
        style: z.enum(["path", "subdomain"]).default("path"),
        trustless: z.boolean().default(false),
      }),
    )
    .default([]),
  // Pinning API origins the creator wizard may call (connect-src only).
  pinningApis: z.array(url).default([]),
  // vm storage_price (ugnot per byte) for deposit estimates (code review L2: re-measure if it changes).
  storagePriceUgnot: z.number().int().positive().default(100),
  // core.Version() of the core this profile points at ("sinopia-core/4").
  // Absent = sinopia3, which has no Version() read. Selects the core-API
  // adapter (chain/coreApi.ts): argument orders, new reads, schemas.
  coreVersion: z.string().regex(/^sinopia-core\/\d{1,3}$/).optional(),
});

/** Core API generation a profile speaks: 3 = sinopia3 (live), 4 = sinopia4 (docs/mainnet/wp-c-api.md). */
export type CoreApiVersion = 3 | 4;

export type ChainProfile = z.infer<typeof ChainProfileSchema> & { provenanceDomain: string; coreApi: CoreApiVersion };
export type IpfsGateway = ChainProfile["ipfsGateways"][number];

/** Validates a profile and derives `provenanceDomain` and `coreApi`. Unknown core versions fail the build. */
export function parseProfile(raw: unknown): ChainProfile {
  const parsed = ChainProfileSchema.parse(raw);
  const slug = parsed.namespace.split("/").pop() ?? "";
  const v = parsed.coreVersion ? Number(parsed.coreVersion.split("/")[1]) : 3;
  if (v !== 3 && v !== 4) throw new Error(`Unsupported coreVersion "${parsed.coreVersion}" (this site speaks sinopia-core/3 and /4)`);
  return { ...parsed, provenanceDomain: parsed.provenanceDomain ?? slug, coreApi: v };
}

/** The profile id this build was configured with (a key of PROFILES). */
export const PROFILE_ID = process.env.NEXT_PUBLIC_PROFILE || process.env.NEXT_PUBLIC_CHAIN_ID || "onyx-1";

function loadProfile(): ChainProfile {
  const raw = PROFILES[PROFILE_ID];
  if (!raw) {
    throw new Error(`Unknown chain profile "${PROFILE_ID}" (NEXT_PUBLIC_PROFILE / NEXT_PUBLIC_CHAIN_ID). Known: ${Object.keys(PROFILES).join(", ")}`);
  }
  return parseProfile(raw);
}

export const chain: ChainProfile = loadProfile();

/** True when every screen should be served by the mock realm adapter. */
export const MOCK_MODE = process.env.NEXT_PUBLIC_MOCK === "1";

/** Fee rate parsed from "1ugnot/1000gas": ugnot per `gas` units. */
export function parseGasPrice(s: string): { ugnot: number; gas: number } {
  const m = /^(\d+)ugnot\/(\d+)gas$/.exec(s);
  if (!m) throw new Error(`bad gas price "${s}"`);
  return { ugnot: Number(m[1]), gas: Number(m[2]) };
}

export function gnowebUrl(pathOrPkg: string): string {
  const p = pathOrPkg.replace(/^gno\.land/, "");
  return `${chain.gnoweb}${p.startsWith("/") ? p : `/${p}`}`;
}
