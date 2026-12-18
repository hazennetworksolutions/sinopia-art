import type { Collection } from "@/chain/schemas";
import { isUploadEngine } from "@/chain/upload";

/** One honest line for a share post: engine collections are drawn by the chain, uploaded ones are not. */
export function shareTagline(c: Pick<Collection, "engineID">): string {
  return isUploadEngine(c.engineID)
    ? "art with an on-chain commit–reveal."
    : "generative art drawn by the chain.";
}
