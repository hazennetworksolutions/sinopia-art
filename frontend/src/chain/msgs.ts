import { chain } from "@/config/chain";
import { AmountError, assertMintPrice, assertUnitPrice, coins, MAX_UNIT_PRICE_UGNOT, mulDivCeil, parseCoins } from "./amounts";
import { realmAddress } from "./address";
import { CORE_API, coreCallShapes, orderArgs, pickArgs } from "./coreApi";
import { isAddress } from "./gnoValue";
import { mintDeposit } from "./price";
import { CORE4_ONLY_CREATOR_FUNCS, CREATOR_SPECS, createEngineParamsOk, creatorRealms } from "./uploadRules";

/**
 * Transaction messages: the only place a MsgCall is built, and the strict
 * allowlist every outgoing message is checked against right before it is
 * handed to the wallet.
 *
 * Shapes follow the Adena injected API (`/vm.m_call` with `caller`, `send`,
 * `max_deposit`, `pkg_path`, `func`, `args`; see adena-wallet
 * packages/adena-module/src/utils/messages.ts and gno.land/pkg/sdk/vm/msgs.go
 * `MsgCall`). Argument order and types follow the realm signatures in
 * platform/realms (r/mint/v1/mint.gno, r/market/v1/market.gno,
 * r/core/tokens.gno) and the calls that ran on onyx-1 (docs/onyx-mvp-results.md).
 *
 * Package paths never come from user input: they are read from the chain
 * profile (deploy/chains/<id>.json), and `assertAllowed` refuses any message
 * whose (pkg_path, func) pair is not in SPECS below.
 *
 * ONE allowlist: SPECS holds the collector/trade calls below and the creator
 * calls of uploaded collections (`CREATOR_SPECS` in ./uploadRules: assets/v1
 * NewStore · AddArtworks · AppendBytes · Truncate · Seal, mint/v1 Create ·
 * AddPhase · Launch · Reserve, engines/upload Bind · Unbind · Settle, core
 * RevealCreatorSecret · Finalize). Every message the site hands to a wallet,
 * from any screen, passes the same `assertAllowed`.
 */

export interface MsgCall {
  type: "/vm.m_call";
  value: {
    caller: string;
    /** Coins attached to the call ("" = none), e.g. "6000000ugnot". */
    send: string;
    /**
     * Upper bound for the storage deposit this message may lock ("" = the
     * chain's DefaultDeposit, 100 GNOT on onyx-1). gno's VM locks only what
     * the realm storage actually grew by, never this whole amount.
     */
    max_deposit: string;
    pkg_path: string;
    func: string;
    args: string[];
  };
}

export class MsgValidationError extends Error {
  override name = "MsgValidationError";
}

// ---------------------------------------------------------------------------
// Argument checks (mirror the realms' own parsing so a bad value is refused
// here, before anything reaches the wallet).

const CID = /^[1-9]\d{0,8}$/; // core cids are itoa(n), n ≥ 1
const TID = /^[1-9]\d{0,5}$/;
const PROOF = /^(?:[0-9a-f]{64}(?:,[0-9a-f]{64}){0,31})?$/; // safe.MerkleVerify, MaxMerkleDepth 32
export const MAX_MINT_PER_TX = 10; // core.MaxMintPerTx
/** Messages per transaction (every screen; the upload wizard packs up to this many). */
export const MAX_MSGS_PER_TX = 4;

type Check = (v: string) => boolean;
const isCid: Check = (v) => CID.test(v);
const isTid: Check = (v) => TID.test(v);
const isProof: Check = (v) => PROOF.test(v);
const isCount: Check = (v) => /^(?:[1-9]|10)$/.test(v);
const isPrice: Check = (v) => /^[1-9]\d{0,15}$/.test(v) && BigInt(v) <= MAX_UNIT_PRICE_UGNOT;
/** Mint maxUnitPrice: 0 is a free phase (the realm's FloorPrice may be 0). */
const isMintPrice: Check = (v) => /^(?:0|[1-9]\d{0,15})$/.test(v) && BigInt(v) <= MAX_UNIT_PRICE_UGNOT;
const isAddr: Check = (v) => isAddress(v);
/** An engine id = the realm path it was registered from (core engine records; ≤ 256 bytes). */
export const isEngineId: Check = (v) => v.length <= 256 && /^gno\.land\/r\/[a-z0-9_]+(?:[/.-][a-z0-9_]+)*$/.test(v);
const isPolicy: Check = (v) => v === "closed" || v === "licensed" || v === "open";
/** GrantLicence maxCollections: 1..core.MaxLicenceCollections (1,000). */
const isMaxCollections: Check = (v) => /^[1-9]\d{0,3}$/.test(v) && Number(v) <= 1000;
/** GrantLicence feeBps: -1 (the manifest fee) or 0..core.EngineFeeCapBps (500). */
const isLicenceFee: Check = (v) => v === "-1" || (/^(?:0|[1-9]\d{0,2})$/.test(v) && Number(v) <= 500);

// ---------------------------------------------------------------------------
// Gas and storage deposit, per function.
//
// Gas: gas used measured on onyx-1 (2026-11-01, sinopia2 set,
// docs/onyx-mvp-results.md) × ~1.5, rounded up. Measured: Mint(1)
// 21.3–23.1M · Mint(2) 22.3M · Buy 26.2–27.3M · List 17.4–17.5M · Approve
// 11.8–11.9M · CancelStale 17.5M. Cancel and UpdatePrice are not measured
// (hypothesis: sized like CancelStale / List).
// Adena re-simulates every transaction and sets its own gas wanted/fee from
// the simulation (adena-wallet hooks/wallet/use-network-fee.ts), so these are
// the site's upper-bound estimate for the balance check and the summary.
//
// Deposit: gross storage locked, measured on onyx-1 (StorageDepositEvent,
// sinopia2, 100 ugnot/byte) and in the z_bytes_* filetests: Mint 1 token by
// a wallet that already holds one 206,500 · a wallet's first Mint 1 token
// ~410,800 (318,200 in an empty collection) / 2 tokens 616,100 · Approve
// 107,400 (no other pending approval) – 204,400 · List 403,500–410,100 ·
// Buy: ~205,000 locked when it is the buyer's first token of the collection,
// while the listing (~403,500) and a per-token approval (~106,800) are
// refunded to the buyer · Cancel / UpdatePrice ~0 (hypothesis).
// The cap (`max_deposit`) is ~1.5× the estimate; a cap that is too low only
// makes Adena's simulation fail before signing, it never costs funds.

export type SpecRealm = "core" | "mint" | "market" | "assets" | "upload";

export interface Spec {
  realm: SpecRealm;
  func: string;
  args: Check[];
  /** What `send` must be, derived from the args; null = must be empty. */
  send: ((args: string[]) => bigint) | null;
  /**
   * Up to this much may be sent on top of `send` (Buy: the listing's pinned
   * deposit return, bounded by the chain's cap). Absent = exactly `send`.
   */
  sendExtraMax?: () => bigint;
  /**
   * Instead of an exact `send`: the inclusive range the whole send must lie
   * in (mint.Create: the create fee read from core.Fees(), excess refunded
   * by the realm, never above core's fee cap). Takes precedence over `send`.
   */
  sendRange?: () => [bigint, bigint];
  gas: (args: string[]) => number;
  depositEstimate: (args: string[]) => bigint;
  depositCap: (args: string[]) => bigint;
  /** Human-readable rule (creator entries). */
  doc?: string;
}

const MINT_GAS_BASE = 34_000_000;
/** Per-token gas above n=1: hypothesis until n=10 is measured. */
export const MINT_GAS_PER_EXTRA_TOKEN = 3_000_000;
/** Gas the site budgets for Mint(count): the table value the signing summary and the cost box both use. */
export function mintGas(count: number): number {
  return MINT_GAS_BASE + (Math.max(1, count) - 1) * MINT_GAS_PER_EXTRA_TOKEN;
}
const DEPOSIT_CAP_FACTOR_NUM = 3n; // ×1.5
const DEPOSIT_CAP_FACTOR_DEN = 2n;

const capOf = (estimate: bigint) => mulDivCeil(estimate, DEPOSIT_CAP_FACTOR_NUM, DEPOSIT_CAP_FACTOR_DEN);
const fixed = (n: bigint) => () => n;

const TRADE_SPECS: Spec[] = [
  {
    // func Mint(cur realm, cid string, count, maxUnitPrice int64, proof string) string
    realm: "mint",
    func: "Mint",
    args: [isCid, isCount, isMintPrice, isProof],
    send: (a) => BigInt(a[1]!) * BigInt(a[2]!),
    gas: (a) => mintGas(Number(a[1])),
    depositEstimate: (a) => BigInt(mintDeposit(Number(a[1]))),
    depositCap: (a) => capOf(BigInt(mintDeposit(Number(a[1])))),
  },
  {
    // func List(cur realm, cid, tid string, price int64) string
    realm: "market",
    func: "List",
    args: [isCid, isTid, isPrice],
    send: null,
    gas: () => 27_000_000,
    depositEstimate: fixed(411_000n),
    depositCap: fixed(620_000n),
  },
  {
    // func Buy(cur realm, cid, tid string, expectedPrice int64) — send the price plus the
    // listing's pinned deposit return (core.ListingDeposit() at List, paid on to the seller;
    // code review L2), at most the chain's cap
    realm: "market",
    func: "Buy",
    args: [isCid, isTid, isPrice],
    send: (a) => BigInt(a[2]!),
    sendExtraMax: () => BigInt(chain.listingDepositMaxUgnot),
    gas: () => 41_000_000,
    depositEstimate: fixed(205_000n),
    depositCap: fixed(310_000n),
  },
  {
    // func Cancel(cur realm, cid, tid string)
    realm: "market",
    func: "Cancel",
    args: [isCid, isTid],
    send: null,
    gas: () => 27_000_000,
    depositEstimate: fixed(0n),
    depositCap: fixed(100_000n),
  },
  {
    // func UpdatePrice(cur realm, cid, tid string, price int64)
    realm: "market",
    func: "UpdatePrice",
    args: [isCid, isTid, isPrice],
    send: null,
    gas: () => 20_000_000,
    depositEstimate: fixed(10_000n),
    depositCap: fixed(100_000n),
  },
];

/**
 * Core calls, in the argument order of the profile's core (chain/coreApi.ts):
 *   sinopia3  Approve(cur, cid, tid string, to address)
 *   sinopia4  Approve(cur, cid string, to address, tid string)            (K-1, grc721 order)
 *   sinopia3  TransferFrom(cur, cid, tid string, from, to address)
 *   sinopia4  TransferFrom(cur, cid string, from, to address, tid string)
 * `to` of Approve must be the market realm (checked in assertAllowed); `from`
 * of TransferFrom must be the signer and `to` another address.
 */
function coreSpecs(v = CORE_API): Spec[] {
  const shapes = coreCallShapes(v);
  const positional = (positions: Record<string, number>, checks: Record<string, Check>): Check[] => {
    const out: Check[] = [];
    for (const [k, i] of Object.entries(positions)) out[i] = checks[k]!;
    return out;
  };
  const specs: Spec[] = [
    {
      realm: "core",
      func: "Approve",
      args: positional(shapes.approve, { cid: isCid, tid: isTid, to: isAddr }),
      send: null,
      gas: () => 16_000_000,
      depositEstimate: fixed(205_000n),
      depositCap: fixed(310_000n),
    },
  ];
  if (shapes.transferFrom) {
    specs.push({
      realm: "core",
      func: "TransferFrom",
      args: positional(shapes.transferFrom, { cid: isCid, from: isAddr, to: isAddr, tid: isTid }),
      send: null,
      // Not measured (hypothesis): sized like Approve (11.96M measured, ×1.5) plus
      // the new owner's balance entry; deposit like a Buy's (receiver's first token).
      gas: () => 20_000_000,
      depositEstimate: fixed(205_000n),
      depositCap: fixed(310_000n),
      doc: "from = the signer, to ≠ from; no coins",
    });
  }
  if (v >= 4) specs.push(...ACCESS_SPECS);
  return specs;
}

/**
 * Engine access policy (sinopia4 core, I-19; docs/mainnet/engine-access-policy.md).
 * Author-only crossing calls, no coins; core refuses anyone but the claimed
 * manifest author:
 *   SetEnginePolicy(cur, id, policy string)
 *   GrantLicence(cur, id string, holder address, maxCollections, feeBps int64)
 *   RevokeLicence(cur, id string, holder address)
 * Gas: test VM (gno v1.7.0, zz_v4_gas_test 13–15) ≈ 1.0M core part each; not
 * measured on Onyx yet (hypothesis): + the ≈ 20M cold-load offset per tx (WP0) +
 * margin, like the other small core calls. Deposit: a policy change rewrites
 * a short string (≈ 0); a new licence adds one avl entry (sized like an
 * Approve's, 107,400–204,400 measured); a revoke frees storage.
 */
const ACCESS_SPECS: Spec[] = [
  {
    realm: "core",
    func: "SetEnginePolicy",
    args: [isEngineId, isPolicy],
    send: null,
    gas: () => 25_000_000,
    depositEstimate: fixed(10_000n),
    depositCap: fixed(100_000n),
    doc: "sinopia4 only; engine author; policy closed|licensed|open; no coins",
  },
  {
    realm: "core",
    func: "GrantLicence",
    args: [isEngineId, isAddr, isMaxCollections, isLicenceFee],
    send: null,
    gas: () => 25_000_000,
    depositEstimate: fixed(205_000n),
    depositCap: fixed(310_000n),
    doc: "sinopia4 only; engine author; holder ≠ the signer; maxCollections 1..1000; feeBps -1 or 0..500; no coins",
  },
  {
    realm: "core",
    func: "RevokeLicence",
    args: [isEngineId, isAddr],
    send: null,
    gas: () => 25_000_000,
    depositEstimate: fixed(0n),
    depositCap: fixed(100_000n),
    doc: "sinopia4 only; engine author; no coins",
  },
];

/** The one allowlist: core calls + trade calls + creator calls of uploaded collections. */
const SPECS: Spec[] = [
  // listing order (allowedCalls) unchanged from sinopia3: Mint, core, market, creator
  ...TRADE_SPECS.filter((s) => s.realm === "mint"),
  ...coreSpecs(),
  ...TRADE_SPECS.filter((s) => s.realm !== "mint"),
  ...CREATOR_SPECS.filter((s) => CORE_API >= 4 || !CORE4_ONLY_CREATOR_FUNCS.has(s.func)),
];

/** Profile path of a spec's realm; "" when the profile has none (never matches a message). */
function realmPath(realm: SpecRealm): string {
  switch (realm) {
    case "assets":
    case "upload":
      return creatorRealms()[realm];
    default:
      return chain.realms[realm];
  }
}

function specFor(pkgPath: string, func: string): Spec | undefined {
  if (!pkgPath) return undefined;
  return SPECS.find((s) => realmPath(s.realm) === pkgPath && s.func === func);
}

/** Every (pkg_path, func) the site may ask a wallet to sign (calls whose realm the profile lacks are left out). */
export function allowedCalls(): { pkgPath: string; func: string; args: number; rule?: string }[] {
  return SPECS.filter((s) => realmPath(s.realm) !== "").map((s) => ({ pkgPath: realmPath(s.realm), func: s.func, args: s.args.length, rule: s.doc }));
}

// ---------------------------------------------------------------------------
// Builders. Inputs are validated with the same checks the allowlist uses, so
// a builder can never produce a message `assertAllowed` would refuse.

function build(caller: string, realm: SpecRealm, func: string, args: string[], extra = 0n): MsgCall {
  if (!isAddress(caller)) throw new MsgValidationError("invalid caller address");
  const spec = SPECS.find((s) => s.realm === realm && s.func === func);
  if (!spec) throw new MsgValidationError(`${func} is not an allowed call`);
  const pkgPath = realmPath(realm);
  if (!pkgPath) throw new MsgValidationError(`${func}: this chain profile has no ${realm} realm`);
  checkArgs(spec, args);
  let send: bigint;
  if (spec.sendRange) {
    checkRange(spec, extra);
    send = extra;
  } else {
    checkExtra(spec, extra);
    send = (spec.send ? spec.send(args) : 0n) + extra;
  }
  return {
    type: "/vm.m_call",
    value: {
      caller,
      send: coins(send),
      max_deposit: chain.maxDeposit ? coins(spec.depositCap(args)) : "",
      pkg_path: pkgPath,
      func,
      args,
    },
  };
}

/**
 * Builds any allowlisted call (used by the creator builders in ./uploadTx).
 * `send`: for specs with `sendRange` the whole amount sent, otherwise what
 * may go on top of the exact `send` (0 for every creator call but Create).
 */
export function buildCall(caller: string, realm: SpecRealm, func: string, args: string[], send = 0n): MsgCall {
  return build(caller, realm, func, args, send);
}

function checkRange(spec: Spec, send: bigint): void {
  const [lo, hi] = spec.sendRange!();
  if (send < lo || send > hi) throw new MsgValidationError(`${spec.func} must send ${lo}..${hi} ugnot`);
}

function checkExtra(spec: Spec, extra: bigint): void {
  const max = spec.sendExtraMax ? spec.sendExtraMax() : 0n;
  if (extra < 0n || extra > max) {
    throw new MsgValidationError(
      spec.sendExtraMax
        ? `${spec.func}: the deposit return must be 0..${max} ugnot`
        : `${spec.func} must send exactly the amount its arguments require`,
    );
  }
}

function checkArgs(spec: Spec, args: string[]): void {
  if (!Array.isArray(args) || args.length !== spec.args.length) {
    throw new MsgValidationError(`${spec.func} takes ${spec.args.length} arguments, got ${args.length}`);
  }
  spec.args.forEach((check, i) => {
    const v = args[i];
    if (typeof v !== "string" || !check(v)) throw new MsgValidationError(`${spec.func}: argument ${i + 1} is invalid`);
  });
}

function intArg(n: number | bigint, what: string, assert = assertUnitPrice): string {
  try {
    return assert(n, what).toString();
  } catch (err) {
    throw new MsgValidationError(err instanceof AmountError ? err.message : `${what} is invalid`);
  }
}

/** `mint.Mint`: sends count × maxUnitPrice; the realm refunds what the block's price did not use. */
export function mintMsg(caller: string, cid: string, count: number, maxUnitPrice: number | bigint, proof: string): MsgCall {
  if (!Number.isSafeInteger(count) || count < 1 || count > MAX_MINT_PER_TX) {
    throw new MsgValidationError(`count must be 1..${MAX_MINT_PER_TX}`);
  }
  return build(caller, "mint", "Mint", [cid, String(count), intArg(maxUnitPrice, "max unit price", assertMintPrice), proof]);
}

/**
 * `market.Buy` with the price the buyer saw (RA M-10): the realm refuses any
 * other price. Sends price + the listing's pinned deposit return (code review L2;
 * 0..chain.listingDepositMaxUgnot, anything else is refused here).
 */
export function buyMsg(
  caller: string,
  listing: { cid: string; tid: string; price: number | bigint; deposit: number | bigint },
): MsgCall {
  let deposit: bigint;
  try {
    deposit = BigInt(listing.deposit);
  } catch {
    throw new MsgValidationError("Buy: invalid deposit return");
  }
  return build(caller, "market", "Buy", [listing.cid, listing.tid, intArg(listing.price, "price")], deposit);
}

/** `core.Approve` naming the market realm for one token, in this core's argument order. */
export async function approveMarketMsg(caller: string, cid: string, tid: string): Promise<MsgCall> {
  const to = await realmAddress(chain.realms.market);
  return build(caller, "core", "Approve", orderArgs(coreCallShapes().approve, { cid, tid, to }));
}

/**
 * `core.TransferFrom` in this core's argument order (sinopia3 `(cid, tid, from, to)`,
 * sinopia4 `(cid, from, to, tid)`): the owner sends a token to another address.
 */
export function transferMsg(caller: string, cid: string, tid: string, to: string): MsgCall {
  const shape = coreCallShapes().transferFrom;
  if (!shape) throw new MsgValidationError("TransferFrom: not available on this core");
  if (to === caller) throw new MsgValidationError("TransferFrom: the recipient is the sender");
  return build(caller, "core", "TransferFrom", orderArgs(shape, { cid, from: caller, to, tid }));
}

function assertAccessCalls(func: string): void {
  if (CORE_API < 4) throw new MsgValidationError(`${func}: not available on this core`);
}

/** `core.SetEnginePolicy(id, policy)` (sinopia4 only; the engine's author). */
export function setEnginePolicyMsg(caller: string, engineID: string, policy: string): MsgCall {
  assertAccessCalls("SetEnginePolicy");
  return build(caller, "core", "SetEnginePolicy", [engineID, policy]);
}

/**
 * `core.GrantLicence(id, holder, maxCollections, feeBps)` (sinopia4 only; the
 * engine's author). feeBps -1 = the manifest fee.
 */
export function grantLicenceMsg(caller: string, engineID: string, holder: string, maxCollections: number, feeBps: number): MsgCall {
  assertAccessCalls("GrantLicence");
  if (holder === caller) throw new MsgValidationError("GrantLicence: the engine's author needs no licence");
  if (!Number.isSafeInteger(maxCollections) || !Number.isSafeInteger(feeBps)) throw new MsgValidationError("GrantLicence: invalid numbers");
  return build(caller, "core", "GrantLicence", [engineID, holder, String(maxCollections), String(feeBps)]);
}

/** `core.RevokeLicence(id, holder)` (sinopia4 only; the engine's author). */
export function revokeLicenceMsg(caller: string, engineID: string, holder: string): MsgCall {
  assertAccessCalls("RevokeLicence");
  return build(caller, "core", "RevokeLicence", [engineID, holder]);
}

export function listMsg(caller: string, cid: string, tid: string, price: number | bigint): MsgCall {
  return build(caller, "market", "List", [cid, tid, intArg(price, "price")]);
}

/**
 * Approve the market for this token and list it, in one transaction (two
 * messages; Adena signs multi-message transactions). Pass `approved` when a
 * pre-flight read showed the market is already approved, to skip Approve.
 */
export async function listMsgs(caller: string, cid: string, tid: string, price: number | bigint, approved = false): Promise<MsgCall[]> {
  const list = listMsg(caller, cid, tid, price);
  return approved ? [list] : [await approveMarketMsg(caller, cid, tid), list];
}

export function cancelListingMsg(caller: string, listing: { cid: string; tid: string }): MsgCall {
  return build(caller, "market", "Cancel", [listing.cid, listing.tid]);
}

export function updatePriceMsg(caller: string, listing: { cid: string; tid: string }, price: number | bigint): MsgCall {
  return build(caller, "market", "UpdatePrice", [listing.cid, listing.tid, intArg(price, "price")]);
}

// ---------------------------------------------------------------------------
// Allowlist check, run on the final message list immediately before signing.

export interface CheckedMsg {
  msg: MsgCall;
  sendUgnot: bigint;
  maxDepositUgnot: bigint;
  depositEstimateUgnot: bigint;
  gas: number;
}

/**
 * Fails closed unless every message is a `/vm.m_call` from `caller` to an
 * allowlisted (pkg_path, func) with valid arguments, the exact `send` the
 * function requires, a bounded `max_deposit`, and (for Approve) the market
 * realm as the operator.
 */
export async function assertAllowed(messages: MsgCall[], caller: string): Promise<CheckedMsg[]> {
  if (messages.length === 0) throw new MsgValidationError("no messages");
  if (messages.length > MAX_MSGS_PER_TX) throw new MsgValidationError("too many messages in one transaction");
  if (!isAddress(caller)) throw new MsgValidationError("invalid caller address");
  const market = messages.some((m) => m?.value?.func === "Approve") ? await realmAddress(chain.realms.market) : "";
  return messages.map((m) => {
    if (m.type !== "/vm.m_call") throw new MsgValidationError("only realm calls are allowed");
    const v = m.value;
    const keys = Object.keys(v).sort().join(",");
    if (keys !== "args,caller,func,max_deposit,pkg_path,send") throw new MsgValidationError("unexpected message fields");
    if (v.caller !== caller) throw new MsgValidationError("message caller is not the connected account");
    const spec = specFor(v.pkg_path, v.func);
    if (!spec) throw new MsgValidationError(`${v.pkg_path}.${v.func} is not an allowed call`);
    checkArgs(spec, v.args);
    if (spec.realm === "core" && spec.func === "Approve" && pickArgs(coreCallShapes().approve, v.args).to !== market) {
      throw new MsgValidationError("Approve must name the market realm");
    }
    if (spec.realm === "core" && spec.func === "TransferFrom") {
      const t = pickArgs(coreCallShapes().transferFrom!, v.args);
      if (t.from !== caller) throw new MsgValidationError("TransferFrom must send from the connected account");
      if (t.to === caller) throw new MsgValidationError("TransferFrom: the recipient is the sender");
    }
    if (spec.realm === "mint" && (spec.func === "Create" || spec.func === "CreateSoulbound") && !createEngineParamsOk(v.args[3]!, v.args[4]!)) {
      throw new MsgValidationError(`${spec.func}: the upload engine takes "store:<id>" params and no other engine does`);
    }
    if (spec.realm === "core" && spec.func === "GrantLicence" && v.args[1] === caller) {
      throw new MsgValidationError("GrantLicence: the engine's author needs no licence");
    }

    let sendUgnot: bigint;
    let maxDepositUgnot: bigint;
    try {
      sendUgnot = parseCoins(v.send);
      maxDepositUgnot = parseCoins(v.max_deposit);
    } catch (err) {
      throw new MsgValidationError(err instanceof Error ? err.message : "invalid coins");
    }
    const wantSend = spec.send ? spec.send(v.args) : 0n;
    const extraMax = spec.sendExtraMax ? spec.sendExtraMax() : 0n;
    if (spec.sendRange) {
      checkRange(spec, sendUgnot);
    } else if (sendUgnot < wantSend || sendUgnot - wantSend > extraMax) {
      throw new MsgValidationError(
        extraMax > 0n
          ? `${spec.func} must send ${wantSend} ugnot plus a deposit return of at most ${extraMax} ugnot`
          : `${spec.func} must send exactly ${wantSend} ugnot`,
      );
    }
    const cap = spec.depositCap(v.args);
    if (chain.maxDeposit && (maxDepositUgnot === 0n || maxDepositUgnot > cap)) {
      throw new MsgValidationError(`${spec.func} needs a max_deposit of at most ${cap} ugnot`);
    }
    return {
      msg: m,
      sendUgnot,
      maxDepositUgnot: chain.maxDeposit ? maxDepositUgnot : 0n,
      depositEstimateUgnot: spec.depositEstimate(v.args),
      gas: spec.gas(v.args),
    };
  });
}

export function sendTotalUgnot(messages: MsgCall[]): bigint {
  return messages.reduce((sum, m) => sum + parseCoins(m.value.send), 0n);
}
