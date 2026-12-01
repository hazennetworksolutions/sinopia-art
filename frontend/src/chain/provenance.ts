import type { Badge, Provenance } from "./schemas";

/**
 * Browser-side recomputation of the commit–reveal v2 scheme (design §4.2).
 * All inputs are UTF-8 strings joined with "|"; all outputs are lowercase hex
 * SHA-256. These must stay byte-identical with the core realm.
 */

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type Role = "creator" | "beacon";

export function commitPreimage(domain: string, chainId: string, cid: string, role: Role, secret: string): string {
  return `${domain}|commit|v2|${chainId}|${cid}|${role}|${secret}`;
}

export function saltPreimage(domain: string, cid: string, sc: string, sb: string, entropy: string): string {
  return `${domain}|salt|v2|${cid}|${sc}|${sb}|${entropy}`;
}

export function seedPreimage(domain: string, cid: string, tid: string, salt: string): string {
  return `${domain}|seed|v1|${cid}|${tid}|${salt}`;
}

/** sinopia4 open seed mode: `safe.Domain + "|open|v1|" + chainId + "|" + cid` (core provenance.gno openSalt). */
export function openSaltPreimage(domain: string, chainId: string, cid: string): string {
  return `${domain}|open|v1|${chainId}|${cid}`;
}

/** sinopia4 `core.ReservationCommit`: `safe.Domain + "|fpres|v1|" + chainId + "|" + fp + "|" + author + "|" + salt`. */
export function reservationCommitPreimage(domain: string, chainId: string, fp: string, author: string, salt: string): string {
  return `${domain}|fpres|v1|${chainId}|${fp}|${author}|${salt}`;
}

export const openSaltOf = (domain: string, chainId: string, cid: string) => sha256Hex(openSaltPreimage(domain, chainId, cid));

export const reservationCommitOf = (domain: string, chainId: string, fp: string, author: string, salt: string) =>
  sha256Hex(reservationCommitPreimage(domain, chainId, fp, author, salt));

export const commitOf = (domain: string, chainId: string, cid: string, role: Role, secret: string) =>
  sha256Hex(commitPreimage(domain, chainId, cid, role, secret));

export const saltOf = (domain: string, cid: string, sc: string | null, sb: string | null, entropy: string) =>
  sha256Hex(saltPreimage(domain, cid, sc ?? "", sb ?? "", entropy));

export const seedOf = (domain: string, cid: string, tid: string, salt: string) =>
  sha256Hex(seedPreimage(domain, cid, tid, salt));

/** Which fairness badge a set of revealed secrets earns (§4.3 item 4); open collections always "open". */
export function expectedBadge(p: Pick<Provenance, "creatorSecret" | "beaconSecret" | "salt"> & { mode?: Provenance["mode"] }): Badge {
  if (p.salt === null) return "pending";
  if (p.mode === "open") return "open";
  if (p.creatorSecret && p.beaconSecret) return "2/2";
  if (p.creatorSecret) return "creator-only";
  if (p.beaconSecret) return "beacon-only";
  return "fallback";
}

export const BADGE_LABEL: Record<Badge, string> = {
  pending: "Reveal pending",
  "2/2": "2/2 fair",
  "creator-only": "Creator-only reveal",
  "beacon-only": "Beacon-only reveal",
  fallback: "Fallback reveal",
  open: "Open edition",
};

export const BADGE_EXPLAINER: Record<Badge, string> = {
  pending: "The seeds are not final yet. Artwork and traits appear once both secrets are revealed or the deadline passes.",
  "2/2": "Both the creator and the platform beacon committed secrets before minting and revealed them after, so neither side alone could choose the outcome. The beacon is run by the Sinopia operator: this assumes the operator did not collude with the creator.",
  "creator-only": "Only the creator’s secret was revealed. The beacon did not take part, so the creator alone influenced the seeds.",
  "beacon-only": "Only the beacon’s secret was revealed; the creator did not reveal theirs before the deadline. The beacon is run by the Sinopia operator, who could know the token map while minting was open: fair only if you trust the operator.",
  fallback: "Neither secret was revealed in time. Seeds come from mint entropy alone, which is public.",
  open: "No reveal ceremony: the salt is public from launch, so anyone — the creator included — can compute every token’s art before minting. Not a fair launch.",
};
