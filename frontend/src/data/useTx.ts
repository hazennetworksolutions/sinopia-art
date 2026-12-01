"use client";

import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { recheckPlan } from "@/chain/actions";
import { describeError, failureCode, TxFailedError } from "@/chain/errors";
import { shortAddress } from "@/chain/format";
import { forgetPending, pendingFor, rememberPending } from "@/chain/pending";
import { realms } from "@/chain/realms";
import type { TxPlan } from "@/chain/tx";
import { INITIAL_TX, isBusy, txReducer } from "@/chain/txMachine";
import { useWallet } from "@/wallet/WalletContext";

export type { TxState as TxUiState } from "@/chain/txMachine";

type Invalidate = QueryKey[] | ((caller: string) => QueryKey[]);

/**
 * Runs one user action end to end:
 *   start(planner) → wallet (only now) → pre-flight + prepare → review
 *   (the site's own summary) → confirm() → Adena → confirmation.
 *
 * - A ref lock blocks double submits (state updates are async, a double
 *   click would otherwise start two runs).
 * - Queries are invalidated only after the chain confirmed (no optimistic UI).
 * - An unknown outcome is remembered per action; starting the same action
 *   again first looks that attempt up instead of signing a second copy.
 * - Switching accounts in Adena while the summary is open cancels it.
 */
export function useTx() {
  const qc = useQueryClient();
  const { requireAccount, account } = useWallet();
  const [state, dispatch] = useReducer(txReducer, INITIAL_TX);
  const lock = useRef(false);
  const caller = useRef<string | null>(null);
  const invalidate = useRef<Invalidate>([]);
  const planner = useRef<((caller: string) => Promise<TxPlan>) | null>(null);

  const refresh = useCallback(async () => {
    const keys = typeof invalidate.current === "function" ? invalidate.current(caller.current ?? "") : invalidate.current;
    await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
  }, [qc]);

  const fail = useCallback((err: unknown) => {
    const f = describeError(err);
    dispatch({ type: "fail", title: f.title, detail: f.detail, hash: err instanceof TxFailedError ? err.hash || undefined : undefined, code: failureCode(err) });
  }, []);

  const start = useCallback(
    async (plan_: (caller: string) => Promise<TxPlan>, inv: Invalidate) => {
      if (lock.current) return;
      lock.current = true;
      try {
        invalidate.current = inv;
        planner.current = plan_;
        dispatch({ type: "connect" });
        const addr = await requireAccount();
        if (!addr) {
          dispatch({ type: "cancel" });
          return;
        }
        caller.current = addr;
        dispatch({ type: "prepare" });
        const plan = await plan_(addr);

        const prior = pendingFor(plan.key);
        if (prior) {
          dispatch({ type: "pending", hash: prior.hash, detail: prior.detail, key: plan.key });
          return;
        }
        dispatch({ type: "prepared", prepared: await realms.prepare(plan) });
      } catch (err) {
        fail(err);
      } finally {
        lock.current = false;
      }
    },
    [requireAccount, fail],
  );

  const confirm = useCallback(async () => {
    if (lock.current || state.phase !== "review") return;
    lock.current = true;
    const prepared = state.prepared;
    const key = prepared.plan.key;
    try {
      // Fresh pre-flight: the chain may have moved while the summary was open.
      if (planner.current) await recheckPlan(planner.current, prepared.plan);
      dispatch({ type: "confirm" });
      const out = await realms.send(prepared, (stage, hash) => {
        if (stage === "confirming" && hash) dispatch({ type: "broadcast", hash });
      });
      if (out.status === "confirmed") {
        forgetPending(key);
        dispatch({ type: "confirmed", hash: out.hash, height: out.height, events: out.events });
        await refresh();
      } else {
        rememberPending(key, out.hash, out.detail);
        dispatch({ type: "unknown", hash: out.hash, detail: out.detail });
      }
    } catch (err) {
      fail(err);
    } finally {
      lock.current = false;
    }
  }, [state, fail, refresh]);

  /** Looks the unresolved hash up again (never re-signs). */
  const recheck = useCallback(async () => {
    if (lock.current || state.phase !== "unknown" || !state.hash) return;
    lock.current = true;
    const { hash, key } = state;
    try {
      const out = await realms.confirm(hash, 15_000);
      if (out.status === "confirmed") {
        forgetPending(key);
        dispatch({ type: "confirmed", hash: out.hash, height: out.height, events: out.events });
        await refresh();
      } else {
        dispatch({ type: "unknown", hash, detail: `Still not seen in a block (checked ${new Date().toLocaleTimeString()}).` });
      }
    } catch (err) {
      if (err instanceof TxFailedError) forgetPending(key);
      fail(err);
    } finally {
      lock.current = false;
    }
  }, [state, fail, refresh]);

  /** The user has checked Adena's activity and wants to start over. */
  const acknowledge = useCallback(() => {
    if (state.phase === "unknown") forgetPending(state.key);
    dispatch({ type: "reset" });
  }, [state]);

  const cancel = useCallback(() => dispatch({ type: "cancel" }), []);
  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  // Account switched in Adena while the summary is open: the reviewed
  // transaction belongs to the previous account, so it is withdrawn.
  useEffect(() => {
    if (state.phase !== "review" || !account) return;
    if (account.address !== state.prepared.plan.caller) {
      dispatch({
        type: "fail",
        code: "account-changed",
        title: "Account changed",
        detail: `Adena switched to ${shortAddress(account.address)} while this summary was open for ${shortAddress(state.prepared.plan.caller)}. Nothing was signed — start again.`,
      });
    }
  }, [account, state]);

  return { state, start, confirm, cancel, recheck, acknowledge, reset, busy: isBusy(state) || state.phase === "unknown" };
}
