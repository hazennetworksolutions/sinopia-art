import { chain } from "@/config/chain";
import { commitOf } from "@/chain/provenance";

/**
 * Creator secret for commit–reveal v2 (design §4.2, §6.5). Same format and
 * formula as scripts/showcase-onyx.sh, the existing generative launch flow:
 * 32 random bytes as lower-case hex, commit = sha256("<domain>|commit|v2|
 * <chainId>|<cid>|creator|<secret>") via chain/provenance.commitOf.
 *
 * §6.5 fallback (SignArbitrary determinism unproven): the secret is made in
 * this tab, kept in memory only, and must be downloaded and acknowledged
 * before Launch is enabled. Losing it is not fatal: the collection still
 * finalizes through the beacon, but the badge drops to "beacon-only".
 */

export function newSecret(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export const creatorCommit = (cid: string, secret: string) => commitOf(chain.provenanceDomain, chain.chainId, cid, "creator", secret);

export function secretFileName(cid: string): string {
  return `sinopia-${chain.chainId}-collection-${cid}-creator-secret.txt`;
}

export function secretFileText(cid: string, secret: string, commit: string, collectionName: string): string {
  return [
    "Sinopia creator secret — keep this file private until the sale has closed.",
    "",
    `Chain:        ${chain.chainId}`,
    `Collection:   #${cid} ${collectionName.replace(/[\r\n]/g, " ")}`,
    `Commitment:   ${commit}`,
    "",
    `SECRET=${secret}`,
    "",
    "After the sale closes, open the collection's Create page on this site and load this file to reveal.",
    "Anyone holding it before the reveal learns nothing about the artworks, but revealing early is refused by the chain.",
    "If it is lost, the collection still finalizes with the platform beacon (badge: beacon-only).",
    "",
  ].join("\n");
}

/** Extracts the secret from a saved file or a pasted value. */
export function parseSecret(text: string): string | null {
  const m = /SECRET=([0-9a-fA-F]{64})\b/.exec(text) ?? /^\s*([0-9a-fA-F]{64})\s*$/.exec(text);
  return m?.[1]?.toLowerCase() ?? null;
}
