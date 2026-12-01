/**
 * MOCK ONLY (NEXT_PUBLIC_MOCK=1): URL switches that put the demo wallet and
 * the simulated transactions into the states a real collector can hit, so
 * every screen of the mint flow can be looked at (docs/mint-experience.md §4).
 *
 *   ?wallet=none | locked | wrong-network | poor
 *   ?tx=reject | soldout | notopen | limit | slow | unknown
 *
 * Read at call time from the current URL, so a reload is not needed after a
 * client-side navigation that keeps the query. Ignored outside mock mode.
 */

export type MockWallet = "ok" | "none" | "locked" | "wrong-network" | "poor";
export type MockTx = "ok" | "reject" | "soldout" | "notopen" | "limit" | "slow" | "unknown";

const WALLETS: readonly MockWallet[] = ["none", "locked", "wrong-network", "poor"];
const TXS: readonly MockTx[] = ["reject", "soldout", "notopen", "limit", "slow", "unknown"];

function param(name: string): string {
  if (typeof window === "undefined") return "";
  try {
    return new URLSearchParams(window.location.search).get(name) ?? "";
  } catch {
    return "";
  }
}

export function mockWallet(): MockWallet {
  const v = param("wallet") as MockWallet;
  return WALLETS.includes(v) ? v : "ok";
}

export function mockTx(): MockTx {
  const v = param("tx") as MockTx;
  return TXS.includes(v) ? v : "ok";
}

/** Demo balances: 500 GNOT normally, 1.5 GNOT with ?wallet=poor. */
export function mockBalanceUgnot(): bigint {
  return mockWallet() === "poor" ? 1_500_000n : 500_000_000n;
}
