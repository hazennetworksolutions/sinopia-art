"use client";

import { walletStage, type WalletStage } from "@/chain/mintFlow";
import { chain } from "@/config/chain";
import { ADENA_INSTALL_URL, ADENA_SITE_URL } from "@/config/onboarding";
import { useWallet } from "@/wallet/WalletContext";
import { CopyField } from "../CopyField";

/** The guided onboarding stage of the visitor's wallet (never blocks browsing). */
export function useWalletStage(): WalletStage {
  const { installed, account, errorCode } = useWallet();
  return walletStage({ installed, account, errorCode, chainId: chain.chainId });
}

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * What a visitor without a ready wallet should do next, in the mint box.
 * Renders nothing once the wallet is connected on the right network.
 */
export function WalletGuide({ stage }: { stage: WalletStage }) {
  const { requireAccount, switchNetwork, connecting, error } = useWallet();

  switch (stage) {
    case "ready":
      return null;
    case "checking":
      return <p className="text-sm text-muted">Looking for the Adena wallet…</p>;
    case "no-extension":
      return (
        <div className="flex flex-col gap-3 text-sm" data-testid="wallet-guide-install">
          <p className="font-semibold">To mint, you need the Adena wallet</p>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-ink-2">
            <li>Install Adena, the gno.land wallet extension for desktop Chrome, Brave or Edge.</li>
            <li>Create an account in it (or import one) and keep the recovery phrase safe.</li>
            <li>Come back to this page and press Connect.</li>
          </ol>
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-primary btn-sm" href={ADENA_INSTALL_URL} {...external}>
              Install Adena
            </a>
            <a className="btn btn-ghost btn-sm" href={ADENA_SITE_URL} {...external}>
              What is Adena?
            </a>
          </div>
          <p className="text-xs text-muted">On a phone or tablet? Adena has no mobile app yet; open this page on a computer.</p>
        </div>
      );
    case "disconnected":
      return (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-ink-2">Connect Adena to see whether you can mint in this phase and how many you have left. Connecting signs nothing.</p>
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => void requireAccount()} disabled={connecting}>
            {connecting ? "Waiting for Adena…" : "Connect Adena"}
          </button>
        </div>
      );
    case "locked":
      return (
        <div role="alert" className="flex flex-col gap-2 text-sm" data-testid="wallet-guide-locked">
          <p className="font-semibold">Adena is locked</p>
          <p className="text-ink-2">Click the Adena icon in the browser toolbar, enter your password, then try again. Nothing was signed.</p>
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => void requireAccount()} disabled={connecting}>
            {connecting ? "Waiting for Adena…" : "Try again"}
          </button>
        </div>
      );
    case "wrong-network":
      return (
        <div role="alert" className="flex flex-col gap-2 text-sm" data-testid="wallet-guide-network">
          <p className="font-semibold">Adena is on another network</p>
          <p className="text-ink-2">
            This site runs on {chain.label} (<span className="font-mono">{chain.chainId}</span>). Press the button: Adena asks you to switch, and to add the network
            first if it does not know it yet.
          </p>
          <button type="button" className="btn btn-primary btn-sm self-start" onClick={() => void switchNetwork()}>
            Switch Adena to {chain.label}
          </button>
          {error && <p className="text-xs text-danger">{error}</p>}
          <details className="text-xs">
            <summary className="cursor-pointer text-ink-2">Add the network by hand instead</summary>
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-muted">In Adena’s network menu, add a custom network with these values, then select it.</p>
              <CopyField label="Chain ID" value={chain.chainId} />
              <CopyField label="RPC URL" value={chain.rpc[0]!} />
            </div>
          </details>
        </div>
      );
    case "account-changed":
      return (
        <div role="alert" className="flex flex-col gap-2 text-sm">
          <p className="font-semibold">Adena switched accounts</p>
          <p className="text-ink-2">The account selected in Adena is not the one this page was using. Continue with the selected one, or switch back in Adena.</p>
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => void requireAccount()}>
            Use the selected account
          </button>
        </div>
      );
  }
}
