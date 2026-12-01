/**
 * Error taxonomy for everything that talks to the chain. Screens never show
 * `err.message` from RPC directly: they call `describeError`, which maps
 * the raw failure to a sentence a collector can act on.
 */

/** No endpoint answered (network, CORS, DNS, timeout, 5xx). Retryable. */
export class TransportError extends Error {
  override name = "TransportError";
}

/** The chain answered, and the answer is an error. Not retryable elsewhere. */
export class RealmError extends Error {
  override name = "RealmError";
  constructor(
    readonly kind: RealmErrorKind,
    readonly log: string,
  ) {
    super(log.split("\n")[0]?.slice(0, 300) || "realm error");
  }
}

export type RealmErrorKind = "not-deployed" | "out-of-gas" | "panic" | "unknown";

export function classifyRealmLog(log: string): RealmErrorKind {
  if (/InvalidPkgPathError|InvalidPackageError|package not found|is not available/i.test(log)) return "not-deployed";
  if (/out of gas/i.test(log)) return "out-of-gas";
  if (/panic|unexpected|not found|invalid/i.test(log)) return "panic";
  return "unknown";
}

/** User-facing wallet problems (wrong network, rejected, locked…). */
export class WalletError extends Error {
  override name = "WalletError";
  constructor(
    readonly code: WalletErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type WalletErrorCode =
  | "not-installed"
  | "not-connected"
  | "rejected"
  | "locked"
  | "no-account"
  | "wrong-network"
  | "account-changed"
  | "insufficient-funds"
  | "pending-popup"
  | "busy"
  | "invalid-request"
  | "timeout"
  | "unknown";

/**
 * A transaction the chain (or the node's CheckTx) refused. `hash` is empty
 * when the wallet reported the refusal before a hash existed.
 */
export class TxFailedError extends Error {
  override name = "TxFailedError";
  constructor(
    readonly hash: string,
    readonly chainError: string,
  ) {
    super(humanizeChainError(chainError));
  }
}

/** A pre-flight read showed the action would fail; nothing was signed. */
export class PreflightError extends Error {
  override name = "PreflightError";
}

/** Strips control/bidi characters and bounds the length of chain-supplied text. */
function cleanText(s: string, max = 200): string {
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const ugnotText = (s: string | undefined) => {
  if (!s || !/^\d{1,19}$/.test(s)) return s ?? "?";
  const u = BigInt(s);
  const whole = u / 1_000_000n;
  const frac = (u % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole}${frac ? `.${frac}` : ""} GNOT`;
};

/**
 * Known failure texts (realm panics in platform/realms, gno VM and tm2 ante
 * handler errors) mapped to a sentence a collector can act on. Unknown
 * panics fall back to the realm's own message, cleaned.
 */
const CHAIN_ERRORS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/unit price at this block is (\d+)ugnot, above maxUnitPrice (\d+)/i, (m) => `The price moved to ${ugnotText(m[1])} before your transaction landed (you allowed at most ${ugnotText(m[2])}). Nothing was charged except the network fee.`],
  [/price is (\d+)ugnot, expected (\d+)/i, (m) => `The seller changed the price to ${ugnotText(m[1])} before your purchase landed. Review the new price and try again.`],
  [/wallet cap: (\d+) per wallet, already minted (\d+)/i, (m) => `This sale allows ${m[1]} per wallet and this wallet has already minted ${m[2]}.`],
  [/no sale phase is open at height/i, () => "No sale phase is open at this block. The sale may have ended or not started yet."],
  // core MintTo (collections.gno): sell-out, state and beacon gates
  [/only 0 tokens left/i, () => "Sold out: the last tokens were minted before your transaction landed. Nothing was charged except the network fee."],
  [/only (\d+) tokens left/i, (m) => `Only ${m[1]} tokens were left when your transaction landed, fewer than you asked for. Nothing was charged except the network fee; try a smaller quantity.`],
  [/collection is not minting \(state (\w+)\)/i, (m) => `The sale is not open (the collection is ${m[1]}). Nothing was charged except the network fee.`],
  [/waiting for the beacon commitment/i, () => "Minting has not opened yet: the platform beacon has not committed its secret. Try again in a minute."],
  [/wallet cap reached/i, () => "This wallet has reached the per-wallet limit of this sale."],
  [/count must be 1\.\.(\d+)/i, (m) => `You can mint 1 to ${m[1]} tokens per transaction.`],
  [/send (\d+)ugnot, sent (\d+)/i, (m) => `The transaction needed ${ugnotText(m[1])} but carried ${ugnotText(m[2])}.`],
  [/listing is stale/i, () => "This listing is no longer valid: the token moved or the seller revoked the approval."],
  [/unknown listing/i, () => "This listing no longer exists — it was sold or cancelled."],
  [/cannot buy your own listing/i, () => "You cannot buy your own listing."],
  [/only the token owner can list it/i, () => "Only the token's owner can list it."],
  [/approve the market for this token first/i, () => "The market is not approved for this token yet."],
  [/token is already listed as #(\d+)/i, (m) => `This token is already listed (listing #${m[1]}).`],
  [/tokens (?:of this collection )?are locked until/i, () => "Tokens of this collection are locked until the reveal is final."],
  [/paused: (\w+)/i, (m) => `The platform has paused “${m[1]}” for now. Try again later.`],
  [/price must be 1\.\./i, () => "The price is outside the allowed range."],
  [/not eligible|not on the allowlist|allowlist/i, () => "This wallet is not eligible for the current sale phase."],
  [/not enough deposit to cover the storage usage: requires (\d+)ugnot/i, (m) => `The storage deposit cap was too low (the chain needed ${ugnotText(m[1])}). Nothing was stored; please report this.`],
  [/insufficient (?:funds|coins)|insufficient fee/i, () => "Your balance is not enough for this transaction and its fees."],
  [/out of gas/i, () => "The transaction ran out of gas."],
  [/unauthorized|signature verification failed/i, () => "The signature was not accepted by the network."],
  [/sequence mismatch|incorrect account sequence/i, () => "Another transaction from this wallet landed first. Wait a moment and try again."],
  [/tx already exists in cache/i, () => "This exact transaction was already submitted."],
];

export function humanizeChainError(log: string): string {
  for (const [re, text] of CHAIN_ERRORS) {
    const m = re.exec(log);
    if (m) return text(m);
  }
  return humanizePanic(log);
}

/** Extracts the realm's own panic text from a long VM log, if present. */
export function humanizePanic(log: string): string {
  const m = /panic(?:ked)?:?\s*(?:"|')?([^\n"']{3,160})/i.exec(log);
  if (m?.[1]) return capitalize(cleanText(m[1]));
  if (/out of gas/i.test(log)) return "The transaction ran out of gas.";
  if (/insufficient/i.test(log)) return "Your balance is not enough for this transaction.";
  return "The chain rejected this transaction.";
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const WALLET_TITLES: Record<WalletErrorCode, string> = {
  "not-installed": "Adena is not installed",
  "not-connected": "Wallet not connected",
  rejected: "Declined in Adena",
  locked: "Adena is locked",
  "no-account": "No account in Adena",
  "wrong-network": "Wrong network",
  "account-changed": "Account changed",
  "insufficient-funds": "Not enough GNOT",
  "pending-popup": "Adena is waiting for you",
  busy: "Another transaction is in progress",
  "invalid-request": "Request refused by Adena",
  timeout: "Adena did not respond",
  unknown: "Transaction not completed",
};

export interface FriendlyError {
  title: string;
  detail: string;
  retryable: boolean;
}

export function describeError(err: unknown): FriendlyError {
  if (err instanceof TransportError) {
    return {
      title: "Can’t reach the network",
      detail: "None of the Gno.land nodes answered. This is usually temporary — try again in a moment.",
      retryable: true,
    };
  }
  if (err instanceof RealmError) {
    switch (err.kind) {
      case "not-deployed":
        return {
          title: "Not live on this network yet",
          detail: "The platform contracts are not deployed on this chain yet, so there is nothing to show here.",
          retryable: false,
        };
      case "out-of-gas":
        return {
          title: "Too heavy to compute",
          detail: "The node stopped this read because it exceeded the query gas limit.",
          retryable: false,
        };
      default:
        return { title: "The chain returned an error", detail: humanizePanic(err.log), retryable: false };
    }
  }
  if (err instanceof WalletError) {
    return { title: WALLET_TITLES[err.code], detail: err.message, retryable: err.code !== "not-installed" };
  }
  if (err instanceof TxFailedError) {
    return { title: "Transaction failed on chain", detail: err.message, retryable: true };
  }
  if (err instanceof PreflightError) {
    return { title: "Not sent", detail: `${err.message} Nothing was signed.`, retryable: true };
  }
  if (err instanceof Error && (err.name === "MsgValidationError" || err.name === "AmountError")) {
    return { title: "Not sent", detail: `This request did not pass the site's safety checks (${cleanText(err.message, 120)}). Nothing was signed.`, retryable: false };
  }
  if (err instanceof Error && err.name === "ZodError") {
    return {
      title: "Unexpected data",
      detail: "The chain returned data in a shape this site does not understand, so it is not shown.",
      retryable: false,
    };
  }
  if (err instanceof Error && err.name === "NotFoundError") {
    return { title: "Not found", detail: err.message, retryable: false };
  }
  return { title: "Something went wrong", detail: "An unexpected error occurred.", retryable: true };
}

/**
 * What kind of failure an action ended in, for screens that give specific
 * advice (the mint flow). Derived from the same errors `describeError`
 * reads; "unknown" when nothing more specific applies.
 */
export type FailureCode =
  | "rejected"
  | "sold-out"
  | "not-open"
  | "limit"
  | "not-eligible"
  | "insufficient-funds"
  | "price-moved"
  | "beacon"
  | "not-installed"
  | "locked"
  | "wrong-network"
  | "account-changed"
  | "pending-popup"
  | "network"
  | "unknown";

const TEXT_CODES: [RegExp, FailureCode][] = [
  [/only 0 tokens|sold out|only 0 tokens are left/i, "sold-out"],
  [/wallet cap|per-wallet|lifetime cap|can mint \d+ more|wallet cap reached/i, "limit"],
  [/above maxUnitPrice|price (?:at this block )?(?:is|moved)|the price at this block/i, "price-moved"],
  [/not eligible|allowlist/i, "not-eligible"],
  [/no sale phase is open|not minting|not on sale|sale is not open/i, "not-open"],
  [/beacon/i, "beacon"],
  [/insufficient (?:funds|coins)|insufficient fee|not enough gnot|balance is not enough/i, "insufficient-funds"],
  [/only [1-9]\d* tokens/i, "limit"],
];

const WALLET_CODES: Partial<Record<WalletErrorCode, FailureCode>> = {
  rejected: "rejected",
  "not-installed": "not-installed",
  locked: "locked",
  timeout: "locked",
  "wrong-network": "wrong-network",
  "account-changed": "account-changed",
  "insufficient-funds": "insufficient-funds",
  "pending-popup": "pending-popup",
};

export function failureCode(err: unknown): FailureCode {
  if (err instanceof WalletError) return WALLET_CODES[err.code] ?? "unknown";
  if (err instanceof TransportError) return "network";
  const text = err instanceof TxFailedError ? `${err.chainError}\n${err.message}` : err instanceof PreflightError ? err.message : "";
  if (!text) return "unknown";
  for (const [re, code] of TEXT_CODES) if (re.test(text)) return code;
  return "unknown";
}

export class NotFoundError extends Error {
  override name = "NotFoundError";
}
