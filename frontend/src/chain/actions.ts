import { chain } from "@/config/chain";
import { realmAddress } from "./address";
import { PreflightError } from "./errors";
import { formatGnot, shortAddress } from "./format";
import { buyMsg, cancelListingMsg, grantLicenceMsg, listMsgs, MAX_MINT_PER_TX, mintMsg, revokeLicenceMsg, setEnginePolicyMsg, transferMsg } from "./msgs";
import { isAddress } from "./gnoValue";
import { hasCore4Reads } from "./coreApi";
import { realms } from "./realms";
import { withRetry } from "./rpc";
import { MAX_LICENCES_PER_ENGINE, type Collection, type Engine, type EnginePolicy, type Listing } from "./schemas";
import type { TxPlan } from "./tx";
import { isUploadEngine } from "./upload";

/**
 * User actions as transaction plans. Each planner first re-reads the chain
 * state the action depends on (vm/qeval, retried on transport errors) and
 * refuses with a plain-language PreflightError when the transaction would
 * fail — so the wallet is only asked to sign something that should succeed.
 * The realms re-check everything; these reads are for the user, not for
 * security.
 */

const read = <T>(f: () => Promise<T>) => withRetry(f, 3, 300);

export interface MintIntent {
  collection: Collection;
  count: number;
  /** The unit price the user saw; becomes Mint's maxUnitPrice. */
  maxUnitPrice: number;
  proof: string;
}

export async function planMint(caller: string, i: MintIntent): Promise<TxPlan> {
  const cid = i.collection.id;
  if (!Number.isSafeInteger(i.count) || i.count < 1 || i.count > MAX_MINT_PER_TX) {
    throw new PreflightError(`You can mint 1 to ${MAX_MINT_PER_TX} tokens per transaction.`);
  }
  const c = await read(() => realms.collection(cid));
  if (c.state !== "minting" && c.state !== "scheduled") throw new PreflightError("This collection is not on sale right now.");
  if (c.maxSupply - c.minted < i.count) throw new PreflightError(`Only ${Math.max(0, c.maxSupply - c.minted)} tokens are left.`);
  // Committed beacon: core refuses every mint until the platform beacon has committed (collections.gno MintTo).
  if (c.beaconSource === "committed") {
    const p = await read(() => realms.provenance(cid));
    if (!p.beaconCommit) {
      throw new PreflightError("Waiting for the platform beacon: it has not committed its secret for this collection yet, so minting has not opened. Try again in a minute. Nothing was signed.");
    }
  }
  // Uploaded collections: never mint into a set that is not sealed + bound with a matching supply (T14).
  if (isUploadEngine(c.engineID)) {
    const st = await read(() => realms.uploadStatus(cid));
    if (!st.ready) {
      throw new PreflightError(`This collection's artwork set is not locked to it (${st.reason || "not ready"}); minting is off. Nothing was signed.`);
    }
    // the odds (set composition) must be readable before anyone pays (upload review M1)
    try {
      await read(() => realms.setComposition(cid));
    } catch {
      throw new PreflightError("The odds of this collection's artwork set could not be read from the chain; minting is off until they can. Nothing was signed.");
    }
  }

  const height = await read(() => realms.height());
  const price = await read(() => realms.price(cid, height));
  if (price < 0) throw new PreflightError("No sale phase is open at the current block.");
  if (price > i.maxUnitPrice) {
    throw new PreflightError(`The price at this block is ${formatGnot(price)}, above the ${formatGnot(i.maxUnitPrice)} you reviewed. Check the new price first.`);
  }
  const elig = await read(() => realms.eligible(cid, caller, i.proof));
  if (!elig.eligible) throw new PreflightError(`This wallet is not eligible: ${elig.reason || "not on the allowlist for this phase"}.`);
  if (elig.remainingCap < i.count) throw new PreflightError(`This wallet can mint ${elig.remainingCap} more in this sale.`);

  return {
    caller,
    messages: [mintMsg(caller, cid, i.count, i.maxUnitPrice, i.proof)],
    key: `mint:${cid}:${caller}`,
    context: { collectionName: c.name },
  };
}

export async function planBuy(caller: string, c: Collection, listing: Listing): Promise<TxPlan> {
  const fresh = await read(() => realms.tokenListing(listing.cid, listing.tid));
  if (!fresh || fresh.id !== listing.id) throw new PreflightError("This listing is no longer available — it was sold or cancelled.");
  if (fresh.price !== listing.price) {
    throw new PreflightError(`The seller changed the price from ${formatGnot(listing.price)} to ${formatGnot(fresh.price)}. Review the new price first.`);
  }
  if (fresh.seller === caller) throw new PreflightError("This is your own listing.");
  // code review L2: the deposit return is pinned in the listing on chain; trust it
  // within the platform's hard bounds (core.ListingDepositCap).
  if (!Number.isSafeInteger(fresh.deposit) || fresh.deposit < 0 || fresh.deposit > chain.listingDepositMaxUgnot) {
    throw new PreflightError(
      `This listing's deposit return (${formatGnot(fresh.deposit)}) is outside the platform's bounds (at most ${formatGnot(chain.listingDepositMaxUgnot)}). Reload the page.`,
    );
  }
  if (await read(() => realms.paused("trade"))) throw new PreflightError("Trading is paused on the platform right now.");
  return {
    caller,
    messages: [buyMsg(caller, fresh)],
    key: `buy:${fresh.id}`,
    context: { collectionName: c.name },
  };
}

export async function planList(caller: string, c: Collection, tid: string, price: number): Promise<TxPlan> {
  const fresh = await read(() => realms.collection(c.id));
  if (fresh.soulbound === true) throw new PreflightError("This collection is non-transferable: its tokens cannot be listed or sold.");
  if (fresh.state !== "final") throw new PreflightError("Tokens of this collection are locked until the reveal is final.");
  const owner = await read(() => realms.ownerOf(c.id, tid));
  if (owner !== caller) throw new PreflightError("Only the token's owner can list it, and this wallet is not the owner.");
  if (await read(() => realms.tokenListing(c.id, tid))) throw new PreflightError("This token is already listed.");
  if (await read(() => realms.paused("trade"))) throw new PreflightError("Trading is paused on the platform right now.");

  // Skip the Approve message when the market already holds an approval.
  const market = await realmAddress(chain.realms.market);
  const approved =
    (await read(() => realms.approvedFor(c.id, tid))) === market ||
    (await read(() => realms.approvedForAll(c.id, caller, market)));

  return {
    caller,
    messages: await listMsgs(caller, c.id, tid, price, approved),
    key: `list:${c.id}:${tid}`,
    context: { collectionName: c.name },
  };
}

/** Platform realm addresses: a token sent there could never be moved again. */
async function platformAddresses(): Promise<Set<string>> {
  const paths = Object.values(chain.realms).filter((p): p is string => Boolean(p));
  return new Set(await Promise.all(paths.map((p) => realmAddress(p))));
}

/**
 * The owner sends a token to another address (core.TransferFrom). A live
 * listing would turn stale (anyone could then clear it and keep its deposit),
 * so it is cancelled in the same transaction.
 */
export async function planTransfer(caller: string, c: Collection, tid: string, to: string): Promise<TxPlan> {
  const dest = to.trim();
  if (!isAddress(dest)) throw new PreflightError("That is not a gno.land address (g1… with 38 more characters).");
  if (dest === caller) throw new PreflightError("That is your own address: choose another recipient.");
  if ((await platformAddresses()).has(dest)) throw new PreflightError("That address is a Sinopia realm: a token sent there could never be moved again.");
  const fresh = await read(() => realms.collection(c.id));
  if (fresh.soulbound === true) throw new PreflightError("This collection is non-transferable.");
  if (fresh.state !== "final") throw new PreflightError("Tokens of this collection are locked until the reveal is final.");
  const owner = await read(() => realms.ownerOf(c.id, tid));
  if (owner !== caller) throw new PreflightError("Only the token's owner can send it, and this wallet is not the owner.");
  const listing = await read(() => realms.tokenListing(c.id, tid));
  const messages = listing && listing.seller === caller ? [cancelListingMsg(caller, listing), transferMsg(caller, c.id, tid, dest)] : [transferMsg(caller, c.id, tid, dest)];
  return { caller, messages, key: `send:${c.id}:${tid}:${dest}`, context: { collectionName: c.name } };
}

/**
 * Re-runs a planner right before the wallet opens. The summary may have been
 * open for a while (a seller can change the price, a listing can sell, a mint
 * phase can step); the planner's pre-flight then refuses in plain language,
 * and a plan that would now be built differently is refused too, so Adena
 * only ever sees exactly what the user reviewed and what should still succeed.
 */
export async function recheckPlan(
  planner: (caller: string) => Promise<TxPlan>,
  reviewed: TxPlan,
): Promise<void> {
  const now = await planner(reviewed.caller);
  if (JSON.stringify(now.messages) !== JSON.stringify(reviewed.messages)) {
    throw new PreflightError("The details changed while the summary was open. Review the transaction again.");
  }
}

export async function planCancel(caller: string, c: Collection, listing: Listing): Promise<TxPlan> {
  const fresh = await read(() => realms.tokenListing(listing.cid, listing.tid));
  if (!fresh || fresh.id !== listing.id) throw new PreflightError("This listing no longer exists.");
  if (fresh.seller !== caller) throw new PreflightError("Only the seller can cancel this listing.");
  return {
    caller,
    messages: [cancelListingMsg(caller, fresh)],
    key: `cancel:${fresh.id}`,
    context: { collectionName: c.name },
  };
}

// ---------------------------------------------------------------------------
// Engine access policy (sinopia4, I-19): author-only calls. The pre-flight
// mirrors access.gno (claimed manifest author; policy and grants refused on
// a deprecated or superseded engine; a revoke is always allowed).

async function authorEngine(caller: string, engineID: string, what: string, live: boolean): Promise<Engine> {
  if (!hasCore4Reads()) throw new PreflightError("Engine access policies need the sinopia4 core; this site's chain profile has none.");
  const e = await read(() => realms.engine(engineID));
  if (e.manifest.author !== caller) {
    throw new PreflightError(`Only the engine's author ${shortAddress(e.manifest.author)} can ${what}; the connected wallet is ${shortAddress(caller)}.`);
  }
  if (!e.claimed) throw new PreflightError("The engine is not claimed by its author yet (ClaimEngine first).");
  if (live && e.status === "deprecated") throw new PreflightError("The engine is deprecated: its policy and licences can no longer change (a revoke still can).");
  if (live && e.status === "superseded") throw new PreflightError("The engine is superseded: its policy and licences can no longer change (a revoke still can).");
  return e;
}

export async function planSetEnginePolicy(caller: string, engineID: string, policy: EnginePolicy): Promise<TxPlan> {
  await authorEngine(caller, engineID, "set its policy", true);
  const now = await read(() => realms.enginePolicy(engineID));
  if (now === policy) throw new PreflightError(`The engine is already ${policy}.`);
  return {
    caller,
    messages: [setEnginePolicyMsg(caller, engineID, policy)],
    key: `policy:${engineID}`,
  };
}

export async function planGrantLicence(caller: string, engineID: string, holder: string, maxCollections: number, feeBps: number): Promise<TxPlan> {
  const e = await authorEngine(caller, engineID, "grant a licence", true);
  if (holder === caller) throw new PreflightError("The engine's author needs no licence.");
  const prior = await read(() => realms.licence(engineID, holder));
  if (prior && maxCollections < prior.used) {
    throw new PreflightError(`${shortAddress(holder)} already created ${prior.used} collections under this licence; the maximum cannot go below that (revoke it to stop it).`);
  }
  if (!prior && (e.licences ?? 0) >= MAX_LICENCES_PER_ENGINE) {
    throw new PreflightError(`The engine has ${MAX_LICENCES_PER_ENGINE} licences; revoke one first.`);
  }
  return {
    caller,
    messages: [grantLicenceMsg(caller, engineID, holder, maxCollections, feeBps)],
    key: `licence:${engineID}:${holder}`,
  };
}

export async function planRevokeLicence(caller: string, engineID: string, holder: string): Promise<TxPlan> {
  await authorEngine(caller, engineID, "revoke a licence", false);
  if (!(await read(() => realms.licence(engineID, holder)))) throw new PreflightError(`${shortAddress(holder)} holds no licence on this engine.`);
  return {
    caller,
    messages: [revokeLicenceMsg(caller, engineID, holder)],
    key: `revoke:${engineID}:${holder}`,
  };
}
