import { chain } from "@/config/chain";
import { coreCallShapes, pickArgs } from "./coreApi";
import { formatGnot, shortAddress } from "./format";
import type { CheckedMsg } from "./msgs";
import { sha256Hex } from "./provenance";
import { inspectText } from "./sanitize";
import { base64Len, byteLen } from "./uploadRules";

/**
 * Human summary of a transaction, shown by the site before Adena is asked
 * to sign. Built only from the validated message arguments plus optional
 * labels; chain-supplied labels (collection names) are cleaned of
 * control/bidi characters, length-bounded and quoted, and React renders all
 * of it as text.
 */

export interface SummaryLine {
  title: string;
  /** Full realm path the call goes to (from the chain profile allowlist). */
  realm: string;
  func: string;
  args: string[];
  sendUgnot: bigint;
  maxDepositUgnot: bigint;
}

export interface TxSummary {
  /** Host the page is served from — shown so a look-alike domain stands out. */
  site: string;
  network: string;
  chainId: string;
  caller: string;
  lines: SummaryLine[];
  feeUgnot: bigint;
  sendUgnot: bigint;
  depositEstimateUgnot: bigint;
  maxDepositUgnot: bigint;
  /** fee + send + deposit estimate (what the balance check uses). */
  totalEstimateUgnot: bigint;
  /** fee + send + every deposit cap: the most this transaction can take from the wallet. */
  totalMaxUgnot: bigint;
}

export interface SummaryContext {
  collectionName?: string;
  /** Label of the creator's artwork store (upload wizard). */
  storeLabel?: string;
}

/** Chain text made safe for a confirmation line: no hidden characters, bounded, quoted. */
/** "store:7" for an uploaded set, else "engine <path> (params …)" for a generative engine. */
function createSource(engineID: string, params: string): string {
  if (params.startsWith("store:")) return params;
  const p = params === "" ? "no params" : `params ${params.length > 80 ? `${params.slice(0, 77)}…` : params}`;
  return `engine ${engineID.replace(/^gno\.land\//, "")} (${p})`;
}

export function safeLabel(s: string | undefined, max = 40): string {
  if (!s) return "";
  const { text } = inspectText(s);
  const flat = text
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!flat) return "";
  return `“${flat.length > max ? `${flat.slice(0, max - 1)}…` : flat}”`;
}

function titleOf(c: CheckedMsg, ctx: SummaryContext): string {
  const a = c.msg.value.args;
  const coll = (cid: string) => `collection #${cid}${ctx.collectionName ? ` ${safeLabel(ctx.collectionName)}` : ""}`;
  const store = (id: string) => `store #${id}${ctx.storeLabel ? ` ${safeLabel(ctx.storeLabel)}` : ""}`;
  switch (c.msg.value.func) {
    case "Mint": {
      const n = Number(a[1]);
      return `Mint ${n} token${n === 1 ? "" : "s"} of ${coll(a[0]!)} at most ${formatGnot(BigInt(a[2]!))} each`;
    }
    case "Buy": {
      const price = BigInt(a[2]!);
      const ret = c.sendUgnot - price;
      return `Buy token #${a[1]} of ${coll(a[0]!)} for exactly ${formatGnot(price)}` +
        (ret > 0n ? ` (+ ${formatGnot(ret)} deposit return to the seller; the chain refunds you about the same)` : "");
    }
    case "Approve": {
      const x = pickArgs(coreCallShapes().approve, a);
      return `Allow the Sinopia market (${shortAddress(x.to)}) to transfer token #${x.tid} of ${coll(x.cid)}`;
    }
    case "TransferFrom": {
      const x = pickArgs(coreCallShapes().transferFrom ?? { cid: 0, from: 1, to: 2, tid: 3 }, a);
      return `Send token #${x.tid} of ${coll(x.cid)} to ${shortAddress(x.to)} — irreversible, no payment`;
    }
    case "List":
      return `List token #${a[1]} of ${coll(a[0]!)} for ${formatGnot(BigInt(a[2]!))}`;
    case "Cancel":
      return `Cancel the listing of token #${a[1]} of ${coll(a[0]!)}`;
    case "UpdatePrice":
      return `Change the price of token #${a[1]} of ${coll(a[0]!)} to ${formatGnot(BigInt(a[2]!))}`;
    // --- engine access policy (sinopia4, author only)
    case "SetEnginePolicy":
      return `Set the access policy of engine ${a[0]} to “${a[1]}”${a[1] === "open" ? " (anyone may create collections with it)" : a[1] === "closed" ? " (only you create collections with it)" : " (you and your licence holders)"}; existing collections are not affected`;
    case "GrantLicence":
      return `Licence ${shortAddress(a[1])} to create up to ${a[2]} collection${a[2] === "1" ? "" : "s"} with engine ${a[0]}, engine fee ${a[3] === "-1" ? "as in the manifest" : `${Number(a[3]) / 100}%`}`;
    case "RevokeLicence":
      return `Revoke the licence of ${shortAddress(a[1])} on engine ${a[0]} (collections already created keep running)`;
    // --- creator calls of uploaded collections (chain/uploadRules CREATOR_SPECS)
    case "NewStore":
      return `Create a draft artwork store ${safeLabel(a[0])} (${a[1] ? a[1].split("|").length : 0} trait types, ${a[2] ? a[2].split("|").length : 0} tiers)`;
    case "AddArtworks": {
      const n = a[1]!.split("\n").length;
      return `Declare ${n} artwork${n === 1 ? "" : "s"} in ${store(a[0]!)} (file hashes, CIDs, tiers, traits)`;
    }
    case "AppendBytes": {
      const n = base64Len(a[3]!);
      return `Store ${n.toLocaleString("en-US")} bytes of artwork #${Number(a[1]) + 1} (from byte ${Number(a[2]).toLocaleString("en-US")}) on chain in ${store(a[0]!)}`;
    }
    case "Truncate":
      return `Drop artworks from #${Number(a[1]) + 1} on in draft ${store(a[0]!)} (storage refunded to you)`;
    case "Seal":
      return `SEAL ${store(a[0]!)} — irreversible: its artworks, order, tiers and traits can never change`;
    case "Create":
      return `Create the Draft collection ${safeLabel(a[0])} (${a[1]}) with ${Number(a[5]).toLocaleString("en-US")} tokens from ${createSource(a[3]!, a[4]!)}, royalty ${Number(a[6]) / 100}%, paying the ${formatGnot(c.sendUgnot)} create fee (excess refunded)`;
    case "CreateSoulbound":
      return `Create the NON-TRANSFERABLE Draft collection ${safeLabel(a[0])} (${a[1]}) with ${Number(a[5]).toLocaleString("en-US")} tokens from ${createSource(a[3]!, a[4]!)} — its tokens can never be sold, transferred or approved — paying the ${formatGnot(c.sendUgnot)} create fee (excess refunded)`;
    case "Bind":
      return `Lock the sealed store to ${coll(a[0]!)} (upload engine Bind)`;
    case "Unbind":
      return `Release the store from Draft ${coll(a[0]!)}`;
    case "AddPhase":
      return `Add a ${a[1]} sale phase to ${coll(a[0]!)}: blocks ${a[3]}–${a[4]}, ${a[5] === a[6] ? `${formatGnot(BigInt(a[5]!))} each` : `Dutch ${formatGnot(BigInt(a[5]!))} → ${formatGnot(BigInt(a[6]!))}`}${a[9] !== "0" ? `, ${a[9]} per wallet` : ""}`;
    case "Launch":
      return `Launch ${coll(a[0]!)}: freeze the sale and commit your creator secret (commit ${a[1]!.slice(0, 10)}…), reveal window ${a[2]} blocks${a[3] === "true" ? ", platform beacon" : ""}`;
    case "Reserve":
      return `Mint your creator reserve of ${a[1]} token(s) of ${coll(a[0]!)} (shuffled like every other token)`;
    case "RevealCreatorSecret":
      return `Reveal your creator secret for ${coll(a[0]!)}`;
    case "Finalize":
      return `Finalize the reveal of ${coll(a[0]!)}`;
    case "Settle":
      return `Cache the assignment key of ${coll(a[0]!)} (upload Settle)`;
    default:
      return `${c.msg.value.func}(${a.length} arguments)`;
  }
}

/**
 * An argument as the review panel shows it. The signed message always keeps
 * the whole value; this only shortens what is printed: an AppendBytes chunk
 * becomes its size and sha256 (of the decoded bytes, `digest`), an
 * AddArtworks batch its record count, size and sha256, a creator secret
 * its ends. Every other argument is printed whole.
 */
export function argPreview(func: string, i: number, a: string, digest?: string): string {
  if (func === "AppendBytes" && i === 3) return `<${base64Len(a).toLocaleString("en-US")} bytes${digest ? `, sha256 ${digest}` : ""}>`;
  if (func === "AddArtworks" && i === 1) return `<${batchSummary(a)}, batch ${byteLen(a).toLocaleString("en-US")} B${digest ? `, sha256 ${digest}` : ""}>`;
  if (func === "RevealCreatorSecret" && i === 1) return `${a.slice(0, 6)}…${a.slice(-4)}`;
  return a;
}

/**
 * What an AddArtworks batch declares, decoded from its lines (upload review I4):
 * "3 records (2 on-chain, 1 IPFS) · 4 slots · files 266 KB · tiers Rare 2, Legendary 1".
 */
export function batchSummary(batch: string): string {
  const lines = batch.split("\n");
  let chain = 0;
  let ipfs = 0;
  let slots = 0;
  let bytes = 0;
  const tiers = new Map<string, number>();
  for (const l of lines) {
    const f = l.split("|");
    if (f[0] === "chain") chain++;
    else if (f[0] === "ipfs") ipfs++;
    const ed = Number(f[5] ?? 0);
    if (Number.isSafeInteger(ed)) slots += ed;
    const size = Number(f[2] ?? 0);
    if (Number.isSafeInteger(size)) bytes += size;
    const t = f[6] ?? "";
    if (t) tiers.set(t, (tiers.get(t) ?? 0) + (Number.isSafeInteger(ed) ? ed : 0));
  }
  const n = lines.length;
  const tierText = tiers.size ? ` · tiers ${[...tiers].map(([t, k]) => `${safeLabel(t, 20)} ${k}`).join(", ")}` : "";
  return `${n} record${n === 1 ? "" : "s"} (${chain} on-chain, ${ipfs} IPFS) · ${slots.toLocaleString("en-US")} slot${slots === 1 ? "" : "s"} · files ${bytes.toLocaleString("en-US")} B${tierText}`;
}

function base64Bytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * sha256 of the long arguments the panel shortens, per message (index =
 * argument position): the decoded AppendBytes chunk (comparable with the
 * file's hash for a single-chunk file) and the AddArtworks batch text.
 */
export async function argDigests(checked: CheckedMsg[]): Promise<Record<number, string>[]> {
  return Promise.all(
    checked.map(async (c) => {
      const { func, args } = c.msg.value;
      const out: Record<number, string> = {};
      if (func === "AppendBytes" && base64Len(args[3] ?? "") > 0) out[3] = await sha256Hex(base64Bytes(args[3]!));
      if (func === "AddArtworks" && typeof args[1] === "string") out[1] = await sha256Hex(args[1]);
      return out;
    }),
  );
}

function currentHost(): string {
  try {
    return typeof window !== "undefined" ? window.location.host : "";
  } catch {
    return "";
  }
}

export function describeTx(
  checked: CheckedMsg[],
  caller: string,
  feeUgnot: bigint,
  ctx: SummaryContext = {},
  digests: Record<number, string>[] = [],
): TxSummary {
  const lines = checked.map((c, k) => ({
    title: titleOf(c, ctx),
    realm: c.msg.value.pkg_path,
    func: c.msg.value.func,
    args: c.msg.value.args.map((a, i) => argPreview(c.msg.value.func, i, a, digests[k]?.[i])),
    sendUgnot: c.sendUgnot,
    maxDepositUgnot: c.maxDepositUgnot,
  }));
  const sendUgnot = checked.reduce((s, c) => s + c.sendUgnot, 0n);
  const depositEstimateUgnot = checked.reduce((s, c) => s + c.depositEstimateUgnot, 0n);
  const maxDepositUgnot = checked.reduce((s, c) => s + c.maxDepositUgnot, 0n);
  return {
    site: currentHost(),
    network: chain.label,
    chainId: chain.chainId,
    caller,
    lines,
    feeUgnot,
    sendUgnot,
    depositEstimateUgnot,
    maxDepositUgnot,
    totalEstimateUgnot: feeUgnot + sendUgnot + depositEstimateUgnot,
    totalMaxUgnot: feeUgnot + sendUgnot + (maxDepositUgnot > depositEstimateUgnot ? maxDepositUgnot : depositEstimateUgnot),
  };
}
