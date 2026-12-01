/**
 * Links a first-time collector needs (docs/mint-experience.md). Kept in code,
 * not in the chain profiles (deploy/chains/*.json), because they describe the
 * wallet and the public faucet hub, not the platform's realms.
 *
 * Checked 2026-11-13:
 * - Adena is a desktop Chrome extension only (no mobile build; v1.22.5).
 *   The Chrome Web Store id is the one Onbloc links from adena.app.
 * - The public faucet hub (gnolang/faucet-hub, src/data/faucets.json) lists
 *   an Onyx faucet (100/200/300 GNOT per request, hCaptcha). Mainnet has no
 *   faucet.
 */

export const ADENA_SITE_URL = "https://www.adena.app";
export const ADENA_INSTALL_URL = "https://chromewebstore.google.com/detail/adena/oefglhbffgfkcpboeackfgdagmlnihnh";

/** Faucet page per chain id; absent = no faucet (mainnet). */
export const FAUCETS: Readonly<Record<string, string>> = {
  "onyx-1": "https://faucet.gno.land",
};

export function faucetFor(chainId: string): string | null {
  return FAUCETS[chainId] ?? null;
}

/** Testnets are every chain except gno.land mainnet. */
export function isTestnet(chainId: string): boolean {
  return chainId !== "gnoland-1";
}
