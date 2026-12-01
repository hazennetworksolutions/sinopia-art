"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  connectAdena,
  ensureNetwork,
  getAccountSilently,
  isAdenaInstalled,
  isWalletBusy,
  subscribeWallet,
  withWalletBusy,
  type AdenaAccount,
} from "@/chain/adena";
import { describeError, WalletError, type WalletErrorCode } from "@/chain/errors";
import { DEMO_ADDRESS } from "@/chain/mock/fixtures";
import { mockWallet } from "@/chain/mock/scenario";
import { chain, MOCK_MODE } from "@/config/chain";

/**
 * Wallet state. Browsing never needs it: screens call `requireAccount()`
 * only when the visitor presses an action button. In mock mode a demo
 * account stands in for Adena so every flow can be exercised.
 */

// The only thing this site stores about the wallet: a "reconnect on load"
// flag. No addresses, keys or transaction data go to browser storage.
const AUTOCONNECT_KEY = "wallet:autoconnect";
const RECHECK_GAP_MS = 5_000;
const INJECTION_WAIT_MS = 3_000;

interface WalletValue {
  account: AdenaAccount | null;
  connecting: boolean;
  error: string | null;
  /** Code of the last wallet error (drives the guided onboarding states); null when none. */
  errorCode: WalletErrorCode | null;
  /** Whether the Adena extension is present; null while the page still waits for it to inject. */
  installed: boolean | null;
  isDemo: boolean;
  /** Connects if needed; resolves the address or null if the visitor declined. */
  requireAccount: () => Promise<string | null>;
  disconnect: () => void;
  clearError: () => void;
  /** Guided SwitchNetwork (and AddNetwork with our RPC if Adena lacks the chain). */
  switchNetwork: () => Promise<void>;
}

const WalletContext = createContext<WalletValue | null>(null);

const DEMO_ACCOUNT: AdenaAccount = { address: DEMO_ADDRESS, chainId: chain.chainId, coins: "500000000ugnot", status: "ACTIVE" };

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

async function waitForAdena(): Promise<boolean> {
  const deadline = Date.now() + INJECTION_WAIT_MS;
  while (!isAdenaInstalled() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 150));
  return isAdenaInstalled();
}

interface WalletProblem {
  message: string;
  code: WalletErrorCode | null;
}

function problemOf(err: unknown): WalletProblem {
  return err instanceof WalletError ? { message: err.message, code: err.code } : { message: describeError(err).detail, code: null };
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AdenaAccount | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [problem, setProblem] = useState<WalletProblem | null>(null);
  const [installed, setInstalled] = useState<boolean | null>(null);
  const lastCheck = useRef(0);
  const checking = useRef(false);

  const requireAccount = useCallback(async () => {
    if (account && MOCK_MODE) return account.address;
    if (account) {
      // Re-read: the user may have switched accounts in Adena without an event.
      const live = await getAccountSilently();
      if (live && (live.address !== account.address || live.chainId !== account.chainId)) setAccount(live);
      return (live ?? account).address;
    }
    setProblem(null);
    if (MOCK_MODE) {
      // ?wallet=none | locked | wrong-network | poor (chain/mock/scenario.ts)
      const sc = mockWallet();
      if (sc === "none" || sc === "locked") {
        setProblem(problemOf(sc === "none"
          ? new WalletError("not-installed", "Adena wallet is not installed. Get it from adena.app, then reload this page.")
          : new WalletError("locked", "Adena is locked. Unlock it and try again — nothing was signed.")));
        return null;
      }
      const acc = sc === "wrong-network" ? { ...DEMO_ACCOUNT, chainId: "test5" } : DEMO_ACCOUNT;
      setAccount(acc);
      return acc.address;
    }
    setConnecting(true);
    try {
      const acc = await connectAdena();
      setAccount(acc);
      storage()?.setItem(AUTOCONNECT_KEY, "1");
      return acc.address;
    } catch (err) {
      setProblem(problemOf(err));
      return null;
    } finally {
      setConnecting(false);
    }
  }, [account]);

  const disconnect = useCallback(() => {
    setAccount(null);
    storage()?.removeItem(AUTOCONNECT_KEY);
  }, []);

  /** Silent re-check: may update the account, never clears it on a failed read. */
  const recheck = useCallback(async (initial: boolean, fromEvent = false) => {
    if (MOCK_MODE || checking.current || storage()?.getItem(AUTOCONNECT_KEY) !== "1") return;
    if (!initial && !fromEvent && (isWalletBusy() || Date.now() - lastCheck.current < RECHECK_GAP_MS)) return;
    lastCheck.current = Date.now();
    checking.current = true;
    try {
      if (!(await waitForAdena())) return;
      const acc = await getAccountSilently();
      if (acc) setAccount((prev) => (prev?.address === acc.address && prev.chainId === acc.chainId ? prev : acc));
      else if (initial) storage()?.removeItem(AUTOCONNECT_KEY);
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => void recheck(true), 0);
    const onVisible = () => document.visibilityState === "visible" && void recheck(false);
    const onFocus = () => void recheck(false);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    let unsubscribe = () => {};
    let alive = true;
    if (MOCK_MODE) {
      void Promise.resolve().then(() => alive && setInstalled(mockWallet() !== "none"));
    } else {
      void waitForAdena().then((ok) => {
        if (!alive) return;
        setInstalled(ok);
        if (ok) unsubscribe = subscribeWallet(() => void recheck(false, true));
      });
    }
    return () => {
      alive = false;
      unsubscribe();
      clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
    };
  }, [recheck]);

  const switchNetwork = useCallback(async () => {
    setProblem(null);
    if (MOCK_MODE) {
      setAccount((prev) => (prev ? { ...prev, chainId: chain.chainId } : prev));
      return;
    }
    try {
      const acc = await withWalletBusy(ensureNetwork);
      setAccount(acc);
    } catch (err) {
      setProblem(problemOf(err));
    }
  }, []);

  const value = useMemo<WalletValue>(
    () => ({
      account,
      connecting,
      error: problem?.message ?? null,
      errorCode: problem?.code ?? null,
      installed,
      isDemo: MOCK_MODE,
      requireAccount,
      disconnect,
      clearError: () => setProblem(null),
      switchNetwork,
    }),
    [account, connecting, problem, installed, requireAccount, disconnect, switchNetwork],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}

/** Whether the connected account is on the chain this build serves. */
export function onRightChain(acc: AdenaAccount | null): boolean {
  return Boolean(acc && acc.chainId === chain.chainId);
}
