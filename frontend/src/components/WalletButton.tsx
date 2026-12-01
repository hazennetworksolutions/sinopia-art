"use client";

import { useWallet, onRightChain } from "@/wallet/WalletContext";
import { chain } from "@/config/chain";
import { Address } from "./Address";

/** Optional connect control in the header. Actions connect on their own when needed. */
export function WalletButton() {
  const { account, connecting, requireAccount, disconnect, isDemo, error, clearError, switchNetwork } = useWallet();

  if (!account) {
    return (
      <div className="relative">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void requireAccount()} disabled={connecting}>
          {connecting ? "Connecting…" : "Connect"}
        </button>
        {error && (
          <div role="alert" className="panel absolute right-0 top-12 z-40 w-72 p-3 text-sm">
            <p className="text-ink-2">{error}</p>
            <button type="button" className="link mt-2 text-xs" onClick={clearError}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {!onRightChain(account) && (
        <button
          type="button"
          className="pill border-danger/50 text-danger"
          onClick={() => void switchNetwork()}
          title={`Adena is on “${account.chainId}”. This site runs on ${chain.label} (${chain.chainId}).`}
        >
          wrong network · switch to {chain.label}
        </button>
      )}
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}{" "}
          <button type="button" className="link" onClick={clearError}>
            Dismiss
          </button>
        </span>
      )}
      {isDemo && <span className="pill">demo</span>}
      <Address address={account.address} link={false} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={disconnect} aria-label="Disconnect wallet">
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
          <path d="M6 3H3v10h3M10 5l3 3-3 3M13 8H6" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>
    </div>
  );
}
