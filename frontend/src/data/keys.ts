import { chain } from "@/config/chain";

/**
 * Every query key is scoped by chain and core realm, so a build pointed at a
 * different chain or a redeployed core can never read another's cache
 * (old frontend bug B11).
 */
const scope = [chain.chainId, chain.realms.core] as const;

export const qk = {
  all: () => [...scope] as const,
  height: () => [...scope, "height"] as const,
  fees: () => [...scope, "fees"] as const,
  username: (addr: string) => [...scope, "username", addr] as const,
  collections: (offset: number, limit: number) => [...scope, "collections", offset, limit] as const,
  collection: (cid: string) => [...scope, "collection", cid] as const,
  cards: (cid: string) => [...scope, "cards", cid] as const,
  heldCount: (cid: string, owner: string) => [...scope, "held", cid, owner] as const,
  owned: (cid: string, owner: string, balance: number) => [...scope, "owned", cid, owner, balance] as const,
  traitCounts: (cid: string) => [...scope, "traitCounts", cid] as const,
  tokenPart: (cid: string, tid: string, part: string) => [...scope, "token", cid, tid, part] as const,
  provenance: (cid: string) => [...scope, "provenance", cid] as const,
  engines: () => [...scope, "engines"] as const,
  engine: (id: string) => [...scope, "engine", id] as const,
  engineFiles: (pkg: string) => [...scope, "engineFiles", pkg] as const,
  engineFile: (pkg: string, file: string) => [...scope, "engineFile", pkg, file] as const,
  studioTraits: (engineID: string, params: string, from: number, n: number) =>
    [...scope, "studioTraits", engineID, params, from, n] as const,
  renderWith: (engineID: string, params: string, seed: string) => [...scope, "renderWith", engineID, params, seed] as const,
  // engine access policy (sinopia4): everything of one engine under one prefix, invalidated together
  access: (engineID: string) => [...scope, "access", engineID] as const,
  enginePolicy: (engineID: string) => [...scope, "access", engineID, "policy"] as const,
  licence: (engineID: string, holder: string) => [...scope, "access", engineID, "licence", holder] as const,
  licences: (engineID: string, offset: number, limit: number) => [...scope, "access", engineID, "licences", offset, limit] as const,
  createRefusal: (engineID: string, creator: string, params: string) => [...scope, "access", engineID, "refusal", creator, params] as const,
  phases: (cid: string) => [...scope, "phases", cid] as const,
  eligible: (cid: string, addr: string) => [...scope, "eligible", cid, addr] as const,
  mintedBy: (cid: string, addr: string) => [...scope, "mintedBy", cid, addr] as const,
  floor: (cid: string) => [...scope, "floor", cid] as const,
  balance: (addr: string) => [...scope, "balance", addr] as const,
  // uploaded collections
  uploadStatus: (cid: string) => [...scope, "upload", "status", cid] as const,
  setComposition: (cid: string) => [...scope, "upload", "composition", cid] as const,
  uploadStore: (id: string) => [...scope, "upload", "store", id] as const,
  tokenArtwork: (cid: string, tid: string) => [...scope, "upload", "artwork", cid, tid] as const,
  /**
   * Verified file bytes, shared by every token (edition) of the same record.
   * Keyed by everything the verification depends on (upload review I5): a record
   * that copies another's sha256 with another size, type or CID gets its own
   * result.
   */
  media: (sha256: string, kind: string, size: number, mime: string, cid: string) =>
    [...scope, "upload", "media", sha256, kind, size, mime, cid] as const,
  /** Pre-sale reachability probe of a store's IPFS files (upload review L2). */
  ipfsProbe: (store: string) => [...scope, "upload", "ipfsProbe", store] as const,
};
