import type { MediaResult, MediaSpec } from "./ipfs";
import type { Artwork } from "./schemas";
import { UPLOAD_PAGE } from "./upload";

/** How many IPFS files the probe fetches, and from how many record pages. */
export const IPFS_PROBE = { files: 6, pages: 4 } as const;

export interface IpfsProbe {
  /** IPFS artworks in the store. */
  total: number;
  /** Sampled and fetched now. */
  checked: number;
  verified: number;
  /** No configured gateway delivered the file in time. */
  unreachable: number;
  /** Bytes that do not hash to the on-chain sha256, or are not a valid image of the declared type. */
  mismatched: number;
}

export interface ProbeDeps {
  storeArtworks(storeID: string, offset: number, limit: number): Promise<Artwork[]>;
  fetchMedia(spec: MediaSpec, opts?: { signal?: AbortSignal; priority?: number }): Promise<MediaResult>;
}

/**
 * Pre-sale IPFS check (upload review L2). Reads at most IPFS_PROBE.pages pages of
 * records spread over the store, fetches at most IPFS_PROBE.files of their
 * IPFS files through the configured gateways and checks size + sha256 +
 * header exactly like the post-reveal display (fetchMedia). The bytes are
 * never shown: the set is public anyway (D8), and which token gets which
 * file is not knowable before the reveal. The chain cannot check this: a raw
 * CID only binds the hash, and a store sealed outside the wizard may never
 * have been pinned.
 */
export async function probeStoreIpfs(deps: ProbeDeps, storeID: string, artworks: number, ipfsN: number, signal?: AbortSignal): Promise<IpfsProbe> {
  const per = UPLOAD_PAGE.artworks;
  const pages = Math.max(1, Math.min(IPFS_PROBE.pages, Math.ceil(artworks / per)));
  const offsets = [...new Set(Array.from({ length: pages }, (_, i) => Math.floor((i * artworks) / pages / per) * per))];
  const records = (await Promise.all(offsets.map((o) => deps.storeArtworks(storeID, o, per)))).flat();
  const ipfs = records.filter((a) => a.kind === "ipfs" && a.cid);
  const step = Math.max(1, Math.floor(ipfs.length / IPFS_PROBE.files));
  const sample = ipfs.filter((_, i) => i % step === 0).slice(0, IPFS_PROBE.files);
  const results = await Promise.all(
    sample.map((a) => deps.fetchMedia({ cid: a.cid, sha256: a.sha256, size: a.size, mime: a.mime }, { signal, priority: 3 })),
  );
  return {
    total: ipfsN,
    checked: results.length,
    verified: results.filter((r) => r.status === "verified").length,
    unreachable: results.filter((r) => r.status === "unavailable").length,
    mismatched: results.filter((r) => r.status === "mismatch" || r.status === "invalid").length,
  };
}
