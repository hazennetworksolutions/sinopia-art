import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chain } from "@/config/chain";
import { __resetAdenaForTests, signAndBroadcast, subscribeWallet, type AdenaResponse } from "./adena";
import { TxFailedError, WalletError } from "./errors";
import { buyMsg, listMsgs, mintMsg, type MsgCall } from "./msgs";
import { prepareTx, sendPrepared, type TxPlan } from "./tx";

/**
 * The wallet layer against a scripted `window.adena` and scripted RPC
 * nodes. Response shapes follow the Adena extension source (inject.ts,
 * approve-transaction-main) and docs.adena.app/integrations/errors; RPC
 * shapes are the ones onyx-1 returns (abci_query, /tx).
 */

const BUYER = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";
const OTHER = "g1pq6pxhgxk2uw5shg5le6glfydpxcu74k0zh069";
const HASH = "aIUqWcpUHbTioiPb7dYYLUYV+iCCOWiUeSuwwIfIxU8=";

const ok = <T>(type: string, data: T): AdenaResponse<T> => ({ code: 0, status: "success", type, message: "", data });
const fail = <T>(code: number, type: string, data = {} as T): AdenaResponse<T> => ({ code, status: "failure", type, message: "", data });

interface FakeAdena {
  chainId: string;
  address: string;
  known: Set<string>;
  GetAccount: ReturnType<typeof vi.fn>;
  AddEstablish: ReturnType<typeof vi.fn>;
  AddNetwork: ReturnType<typeof vi.fn>;
  SwitchNetwork: ReturnType<typeof vi.fn>;
  DoContract: ReturnType<typeof vi.fn>;
  On: ReturnType<typeof vi.fn>;
}

function installAdena(over: Partial<Pick<FakeAdena, "chainId" | "address">> = {}): FakeAdena {
  const a = {
    chainId: over.chainId ?? chain.chainId,
    address: over.address ?? BUYER,
    known: new Set<string>(["portal-loop", "test5"]),
  } as FakeAdena;
  a.GetAccount = vi.fn(async () => ok("GET_ACCOUNT", { address: a.address, chainId: a.chainId, coins: "50000000ugnot", status: "ACTIVE" }));
  a.AddEstablish = vi.fn(async () => ok("CONNECTION_SUCCESS", {}));
  a.AddNetwork = vi.fn(async (n: { chainId: string }) => {
    a.known.add(n.chainId);
    return ok("ADD_NETWORK_SUCCESS", n);
  });
  a.SwitchNetwork = vi.fn(async (id: string) => {
    if (id === a.chainId) return fail(4001, "REDUNDANT_CHANGE_REQUEST");
    if (!a.known.has(id)) return fail(4001, "UNADDED_NETWORK");
    a.chainId = id;
    return ok("SWITCH_NETWORK_SUCCESS", { chainId: id });
  });
  a.DoContract = vi.fn(async () => ok("TRANSACTION_SUCCESS", { hash: HASH }));
  a.On = vi.fn(() => true);
  (window as unknown as { adena: FakeAdena }).adena = a;
  return a;
}

// ---- scripted RPC ----------------------------------------------------------

let balance = 50_000_000n;
let txAnswer: () => unknown = () => ({ error: { code: -32603, message: "Internal error", data: "Could not find tx result for hash" } });
const fetchCalls: string[] = [];

const b64 = (s: string) => btoa(s);
const abci = (data: string) => ({ result: { response: { ResponseBase: { Data: b64(data), Error: null, Log: "" } } } });

function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(String(input));
  fetchCalls.push(url.pathname);
  const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  if (url.pathname === "/abci_query") {
    const path = JSON.parse(url.searchParams.get("path")!) as string;
    if (path === "auth/gasprice") return json(abci(JSON.stringify({ gas: "1000", price: "1ugnot" })));
    if (path.startsWith("auth/accounts/")) {
      return json(abci(JSON.stringify({ BaseAccount: { address: path.slice(14), coins: `${balance}ugnot`, sequence: "3" } })));
    }
  }
  if (url.pathname === "/tx") return json(txAnswer());
  return Promise.resolve(new Response("not mocked", { status: 500 }));
}

const included = (log = "", error: unknown = null) => () => ({
  result: {
    hash: HASH,
    height: "800001",
    tx_result: {
      ResponseBase: {
        Error: error,
        Log: log,
        Events: [{ "@type": "/tm.Event", type: "Bought", pkg_path: chain.realms.market, attrs: [{ key: "id", value: "1" }] }],
      },
    },
  },
});

const buyPlan = (caller = BUYER): TxPlan => ({ caller, messages: [buyMsg(caller, { cid: "1", tid: "4", price: 10_000_000, deposit: 407_700 })], key: "buy:1" });

beforeEach(() => {
  __resetAdenaForTests();
  balance = 50_000_000n;
  txAnswer = () => ({ error: { code: -32603, message: "Internal error", data: "Could not find tx result for hash" } });
  fetchCalls.length = 0;
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (window as { adena?: unknown }).adena;
});

describe("happy path", () => {
  it("prepares a reviewable summary, signs exactly those messages once, confirms by hash", async () => {
    const a = installAdena();
    txAnswer = included();
    const p = await prepareTx(buyPlan());
    expect(p.summary.lines[0]!.title).toBe(
      "Buy token #4 of collection #1 for exactly 10 GNOT (+ 0.4077 GNOT deposit return to the seller; the chain refunds you about the same)",
    );
    expect(p.summary.feeUgnot).toBe(41_000n); // 41M gas × 1ugnot/1000gas
    expect(p.summary.totalMaxUgnot).toBe(10_407_700n + 41_000n + 310_000n);
    expect(a.DoContract).not.toHaveBeenCalled(); // nothing signed during review

    const stages: string[] = [];
    const out = await sendPrepared(p, (s) => stages.push(s));
    expect(out).toMatchObject({ status: "confirmed", hash: HASH, height: 800001 });
    expect(stages).toEqual(["awaiting-signature", "confirming"]);
    expect(a.DoContract).toHaveBeenCalledTimes(1);
    const [params] = a.DoContract.mock.calls[0]! as [{ messages: MsgCall[]; gasWanted: number; gasFee: number }];
    expect(params.messages).toEqual(buyPlan().messages);
    expect(params.gasWanted).toBe(41_000_000);
    expect(params.gasFee).toBe(41_000);
  });

  it("the reviewed transaction is frozen", async () => {
    installAdena();
    const p = await prepareTx(buyPlan());
    expect(() => {
      (p.plan.messages[0]!.value as { send: string }).send = "999ugnot";
    }).toThrow();
  });

  it("signs Approve + List as one multi-message transaction", async () => {
    const a = installAdena({ address: OTHER });
    txAnswer = included();
    const msgs = await listMsgs(OTHER, "1", "4", 10_000_000);
    await sendPrepared(await prepareTx({ caller: OTHER, messages: msgs, key: "list:1:4" }));
    const [params] = a.DoContract.mock.calls[0]! as [{ messages: MsgCall[] }];
    expect(params.messages.map((m) => m.value.func)).toEqual(["Approve", "List"]);
  });
});

describe("refusals before anything is signed", () => {
  it("user rejects in Adena", async () => {
    const a = installAdena();
    a.DoContract.mockResolvedValueOnce(fail(4000, "TRANSACTION_REJECTED"));
    const err = await sendPrepared(await prepareTx(buyPlan())).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WalletError);
    expect((err as WalletError).code).toBe("rejected");
    expect(fetchCalls).not.toContain("/tx");
  });

  it("insufficient funds: the balance check stops it before the wallet opens", async () => {
    const a = installAdena();
    balance = 1_000_000n;
    const err = await prepareTx(buyPlan()).catch((e: unknown) => e);
    expect((err as WalletError).code).toBe("insufficient-funds");
    expect((err as Error).message).toMatch(/holds 1 GNOT.*needs about 10\.6537 GNOT/);
    expect(a.DoContract).not.toHaveBeenCalled();
  });

  it("network mismatch: guided AddNetwork (our RPC) + SwitchNetwork, then signs on onyx-1", async () => {
    const a = installAdena({ chainId: "test5" });
    txAnswer = included();
    const p = await prepareTx(buyPlan());
    await sendPrepared(p);
    expect(a.SwitchNetwork).toHaveBeenCalledWith(chain.chainId);
    expect(a.AddNetwork).toHaveBeenCalledWith({ chainId: chain.chainId, chainName: chain.label, rpcUrl: chain.rpc[0] });
    expect(a.DoContract).toHaveBeenCalledTimes(1);
  });

  it("network mismatch: declining the switch signs nothing", async () => {
    const a = installAdena({ chainId: "test5" });
    a.known.add(chain.chainId);
    a.SwitchNetwork.mockResolvedValueOnce(fail(4000, "SWITCH_NETWORK_REJECTED"));
    const err = await sendPrepared(await prepareTx(buyPlan())).catch((e: unknown) => e);
    expect((err as WalletError).code).toBe("wrong-network");
    expect(a.DoContract).not.toHaveBeenCalled();
  });

  it("account changed in Adena after the review: refuses", async () => {
    const a = installAdena();
    const p = await prepareTx(buyPlan());
    a.address = OTHER;
    const err = await sendPrepared(p).catch((e: unknown) => e);
    expect((err as WalletError).code).toBe("account-changed");
    expect(a.DoContract).not.toHaveBeenCalled();
  });

  it("Adena's own ACCOUNT_MISMATCH / locked / pending popup map to clear codes", async () => {
    const a = installAdena();
    for (const [code, type, want] of [
      [3001, "ACCOUNT_MISMATCH", "account-changed"],
      [2000, "WALLET_LOCKED", "locked"],
      [1001, "UNRESOLVED_TRANSACTION_EXISTS", "pending-popup"],
      [1002, "INVALID_FORMAT", "invalid-request"],
    ] as const) {
      a.DoContract.mockResolvedValueOnce(fail(code, type));
      const err = await signAndBroadcast(buyPlan().messages, 1, 1).catch((e: unknown) => e);
      expect((err as WalletError).code).toBe(want);
    }
  });
});

describe("outcomes that must not be retried blindly", () => {
  it("timeout: Adena never answers → uncertain, DoContract called once", async () => {
    vi.useFakeTimers();
    const a = installAdena();
    a.DoContract.mockImplementation(() => new Promise(() => {}));
    const p = await prepareTx(buyPlan());
    const run = sendPrepared(p);
    await vi.advanceTimersByTimeAsync(181_000);
    await expect(run).resolves.toMatchObject({ status: "uncertain", hash: null });
    expect(a.DoContract).toHaveBeenCalledTimes(1);
  });

  it("broadcast but never included → unconfirmed (not failed, not success)", async () => {
    vi.useFakeTimers();
    installAdena();
    const run = sendPrepared(await prepareTx(buyPlan()));
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(run).resolves.toMatchObject({ status: "unconfirmed", hash: HASH });
  });

  it("Adena lost its node after signing (error null) → looks the hash up, finds it", async () => {
    const a = installAdena();
    a.DoContract.mockResolvedValueOnce(fail(4001, "TRANSACTION_FAILED", { hash: HASH, error: null }));
    txAnswer = included();
    await expect(sendPrepared(await prepareTx(buyPlan()))).resolves.toMatchObject({ status: "confirmed" });
  });

  it("broadcast refused by the node (insufficient funds) → checked once, then a decoded failure", async () => {
    vi.useFakeTimers();
    const a = installAdena();
    a.DoContract.mockResolvedValueOnce(fail(4001, "TRANSACTION_FAILED", { hash: HASH, error: "insufficient funds to pay for fees" }));
    const run = sendPrepared(await prepareTx(buyPlan())).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    const err = await run;
    expect(err).toBeInstanceOf(TxFailedError);
    expect((err as Error).message).toMatch(/balance is not enough/);
  });

  it("included but failed on chain → the realm's reason in plain words", async () => {
    installAdena();
    txAnswer = included("msg:0,success:false,log:panic: wallet cap: 3 per wallet, already minted 3", { "@type": "/std.InternalError" });
    const plan: TxPlan = { caller: BUYER, messages: [mintMsg(BUYER, "1", 1, 3_000_000, "")], key: "mint:1" };
    const err = await sendPrepared(await prepareTx(plan)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TxFailedError);
    expect((err as Error).message).toBe("This sale allows 3 per wallet and this wallet has already minted 3.");
  });

  it("double submit: a second signature request while one is open is refused", async () => {
    const a = installAdena();
    let release: (v: unknown) => void = () => {};
    a.DoContract.mockImplementationOnce(() => new Promise((r) => (release = r)));
    const first = signAndBroadcast(buyPlan().messages, 1, 1);
    const second = await signAndBroadcast(buyPlan().messages, 1, 1).catch((e: unknown) => e);
    expect((second as WalletError).code).toBe("busy");
    release(ok("TRANSACTION_SUCCESS", { hash: HASH }));
    await expect(first).resolves.toEqual({ kind: "broadcast", hash: HASH });
    expect(a.DoContract).toHaveBeenCalledTimes(1);
  });

  it("success without a valid hash is uncertain, not success", async () => {
    const a = installAdena();
    a.DoContract.mockResolvedValueOnce(ok("TRANSACTION_SUCCESS", { hash: "nope" }));
    await expect(signAndBroadcast(buyPlan().messages, 1, 1)).resolves.toMatchObject({ kind: "uncertain", hash: null });
  });
});

describe("events", () => {
  it("registers Adena listeners once and fans out to every subscriber", () => {
    const a = installAdena();
    const seen: string[] = [];
    const off1 = subscribeWallet((k) => seen.push(`1:${k}`));
    subscribeWallet((k) => seen.push(`2:${k}`));
    expect(a.On).toHaveBeenCalledTimes(2); // changedAccount + changedNetwork, not per subscriber
    const onAccount = a.On.mock.calls.find((c) => c[0] === "changedAccount")![1] as () => void;
    off1();
    onAccount();
    expect(seen).toEqual(["2:account"]);
  });
});
