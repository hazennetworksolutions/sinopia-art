"use client";

import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { recheckPlan } from "@/chain/actions";
import { describeError, TxFailedError } from "@/chain/errors";
import { shortAddress } from "@/chain/format";
import type { GnoEvent } from "@/chain/indexer";
import { forgetPending, pendingFor, rememberPending } from "@/chain/pending";
import { realms } from "@/chain/realms";
import { confirm as confirmHash, sendPrepared, type PreparedTx, type TxOutcome, type TxPlan, type TxStage } from "@/chain/tx";
import { INITIAL_TX, isBusy, txReducer } from "@/chain/txMachine";
import { prepareCreatorTx } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { useWallet } from "@/wallet/WalletContext";
import { mockCreatorChain } from "./lib/mockChain";

/**
 * data/useTx for creator transactions, with the same guarantees: wallet only
 * on action, pre-flight + review before anything is signed, a fresh
 * pre-flight right before Adena opens (actions.recheckPlan), a double-submit
 * lock, no automatic resend of an unknown outcome (chain/pending), and the
 * review withdrawn when Adena switches accounts. Differences: plans are
 * checked by `prepareCreatorTx` (the creator allowlist in chain/uploadTx;
 * msgs.ts does not know these calls yet), and the confirmed tx's events
 * are handed to `onConfirmed` (NewStore's store id, for example).
 *
 * Integrator: once CREATOR_SPECS is in msgs.ts this can become useTx plus
 * an onConfirmed callback.
 */

type Invalidate = QueryKey[] | ((caller: string) => QueryKey[]);
export type Confirmed = { hash: string; height: number; events: GnoEvent[]; plan: TxPlan };

async function send(p: PreparedTx, onStage: (s: TxStage, hash?: string) => void): Promise<TxOutcome> {
  if (!MOCK_MODE) return sendPrepared(p, onStage);
  // Mock: refuse what the simulated realm would refuse before "signing", then apply after the simulated block.
  await mockCreatorChain.check(p.plan.messages, p.plan.caller);
  const out = await realms.send(p, onStage);
  if (out.status !== "confirmed") return out;
  const events = await mockCreatorChain.apply(p.plan.messages, p.plan.caller);
  return { ...out, events };
}

export function useCreatorTx() {
  const qc = useQueryClient();
  const { requireAccount, account } = useWallet();
  const [state, dispatch] = useReducer(txReducer, INITIAL_TX);
  const lock = useRef(false);
  const caller = useRef<string | null>(null);
  const invalidate = useRef<Invalidate>([]);
  const planner = useRef<((caller: string) => Promise<TxPlan>) | null>(null);
  const onDone = useRef<((c: Confirmed) => void) | null>(null);
  const lastPlan = useRef<TxPlan | null>(null);

  const refresh = useCallback(async () => {
    const keys = typeof invalidate.current === "function" ? invalidate.current(caller.current ?? "") : invalidate.current;
    await Promise.all(keys.map((queryKey) => qc.invalidateQueries({ queryKey })));
  }, [qc]);

  const fail = useCallback((err: unknown) => {
    const f = describeError(err);
    dispatch({ type: "fail", title: f.title, detail: f.detail, hash: err instanceof TxFailedError ? err.hash || undefined : undefined });
  }, []);

  const finish = useCallback(
    async (out: { hash: string; height: number; events: GnoEvent[] }) => {
      dispatch({ type: "confirmed", hash: out.hash, height: out.height });
      await refresh();
      if (lastPlan.current) onDone.current?.({ ...out, plan: lastPlan.current });
    },
    [refresh],
  );

  const start = useCallback(
    async (plan_: (caller: string) => Promise<TxPlan>, inv: Invalidate, onConfirmed?: (c: Confirmed) => void) => {
      if (lock.current) return;
      lock.current = true;
      try {
        invalidate.current = inv;
        planner.current = plan_;
        onDone.current = onConfirmed ?? null;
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
          lastPlan.current = plan;
          dispatch({ type: "pending", hash: prior.hash, detail: prior.detail, key: plan.key });
          return;
        }
        dispatch({ type: "prepared", prepared: await prepareCreatorTx(plan, { offline: MOCK_MODE }) });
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
      if (planner.current) await recheckPlan(planner.current, prepared.plan);
      dispatch({ type: "confirm" });
      lastPlan.current = prepared.plan;
      const out = await send(prepared, (stage, hash) => {
        if (stage === "confirming" && hash) dispatch({ type: "broadcast", hash });
      });
      if (out.status === "confirmed") {
        forgetPending(key);
        await finish(out);
      } else {
        rememberPending(key, out.hash, out.detail);
        dispatch({ type: "unknown", hash: out.hash, detail: out.detail });
      }
    } catch (err) {
      fail(err);
    } finally {
      lock.current = false;
    }
  }, [state, fail, finish]);

  const recheck = useCallback(async () => {
    if (lock.current || state.phase !== "unknown" || !state.hash) return;
    lock.current = true;
    const { hash, key } = state;
    try {
      const out = await confirmHash(hash, 15_000);
      if (out.status === "confirmed") {
        forgetPending(key);
        await finish(out);
      } else {
        dispatch({ type: "unknown", hash, detail: `Still not seen in a block (checked ${new Date().toLocaleTimeString()}).` });
      }
    } catch (err) {
      if (err instanceof TxFailedError) forgetPending(key);
      fail(err);
    } finally {
      lock.current = false;
    }
  }, [state, fail, finish]);

  const acknowledge = useCallback(() => {
    if (state.phase === "unknown") forgetPending(state.key);
    dispatch({ type: "reset" });
  }, [state]);

  const cancel = useCallback(() => dispatch({ type: "cancel" }), []);
  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  useEffect(() => {
    if (state.phase !== "review" || !account) return;
    if (account.address !== state.prepared.plan.caller) {
      dispatch({
        type: "fail",
        title: "Account changed",
        detail: `Adena switched to ${shortAddress(account.address)} while this summary was open for ${shortAddress(state.prepared.plan.caller)}. Nothing was signed — start again.`,
      });
    }
  }, [account, state]);

  return { state, start, confirm, cancel, recheck, acknowledge, reset, busy: isBusy(state) || state.phase === "unknown" };
}

export type CreatorTx = ReturnType<typeof useCreatorTx>;
