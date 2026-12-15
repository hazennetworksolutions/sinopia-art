import { chain } from "./chain";

/**
 * The product name. Every
 * user-visible mention of it reads from here, so a rename is a one-line change.
 *
 * This is display text only. Hash domain tags used by provenance live in
 * the chain config / provenance JSON, never here, so a rename can not
 * silently break verification of existing collections.
 */
export const BRAND = {
  name: "Sinopia",
  tagline: "Generative art, computed on Gno.land",
  /** Canonical origin: absolute URLs in link previews (Open Graph); from the chain profile. */
  siteUrl: chain.siteUrl.replace(/\/+$/, ""),
  description:
    "Artists publish generative engines as code. Collectors mint through a commit–reveal launch and can recompute every artwork from the chain.",
} as const;
