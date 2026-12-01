import type { EnginePolicy, Licence } from "./schemas";
import { LICENCE_FEE_DEFAULT, MAX_LICENCE_COLLECTIONS } from "./schemas";

/**
 * Engine access policy (sinopia4 core, I-19; docs/mainnet/engine-access-policy.md):
 * labels and pure helpers shared by Studio, the licence panel and the Create
 * wizard. Core judges everything in CreateCollection; the site only reads
 * `core.CreateRefusal` to say so up front.
 */

export const POLICY_LABEL: Record<EnginePolicy, string> = {
  closed: "Signature engine — closed",
  licensed: "Licensed",
  open: "Open tool engine",
};

export const POLICY_EXPLAINER: Record<EnginePolicy, string> = {
  closed: "Only the engine's author creates collections with it.",
  licensed: "The author and the creators the author licensed create collections with it.",
  open: "Anyone can create collections with it.",
};

/** What `core.CreateRefusal` (= CreateCollection's engine gate) said, by kind. */
export type Refusal =
  | { kind: "none" }
  | { kind: "closed"; author: string }
  | { kind: "no-licence"; author: string }
  | { kind: "used-up"; used: number; max: number }
  | { kind: "params"; cid: string }
  | { kind: "unclaimed" | "deprecated" | "superseded" | "paused" | "unknown-engine" | "other"; text: string };

const ADDR = "(g1[02-9ac-hj-np-z]{38})";

/**
 * Classifies core's refusal text (access.gno createAccess / CreateRefusal).
 * Unknown texts stay "other" and are shown as core wrote them.
 */
export function classifyRefusal(text: string): Refusal {
  const t = text.trim();
  if (t === "") return { kind: "none" };
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`^engine \\S+ is closed: only its author ${ADDR} creates collections with it$`).exec(t))) return { kind: "closed", author: m[1]! };
  if ((m = new RegExp(`^engine \\S+ is licensed: ${ADDR} holds no licence from its author ${ADDR}$`).exec(t))) return { kind: "no-licence", author: m[2]! };
  if ((m = /^the licence of \S+ on \S+ is used up \((\d+)\/(\d+) collections\)$/.exec(t))) return { kind: "used-up", used: Number(m[1]), max: Number(m[2]) };
  if ((m = /^engine \S+ with these params already backs collection (\d{1,9}) of another creator; choose other params$/.exec(t))) return { kind: "params", cid: m[1]! };
  if (t === "engine is not claimed by its author yet") return { kind: "unclaimed", text: t };
  if (t === "engine is deprecated") return { kind: "deprecated", text: t };
  if (t.startsWith("engine is superseded by ")) return { kind: "superseded", text: t };
  if (t === "paused: create") return { kind: "paused", text: t };
  if (t.startsWith("unknown engine ")) return { kind: "unknown-engine", text: t };
  return { kind: "other", text: t };
}

/** One sentence for the creator; null when creating is allowed. */
export function refusalMessage(r: Refusal): string | null {
  switch (r.kind) {
    case "none":
      return null;
    case "closed":
      return "Closed — only the author can create with this engine.";
    case "no-licence":
      return "Licensed — you hold no licence from the author for this engine.";
    case "used-up":
      return `Licence used up — you have created ${r.used} of the ${r.max} collections your licence allows.`;
    case "params":
      return `These params are already used by collection #${r.cid} of another creator; choose other params.`;
    case "unclaimed":
      return "This engine is not claimed by its author yet, so it backs no collection.";
    case "deprecated":
      return "This engine is deprecated: no new collections.";
    case "superseded":
      return `This ${r.text}: no new collections.`;
    case "paused":
      return "Creating collections is paused on the platform right now.";
    case "unknown-engine":
      return "This engine is not registered on this chain.";
    case "other":
      return `Core refuses: ${r.text}`;
  }
}

/** The engine-author fee a licence holder's collections snapshot at creation (bps). */
export function licenceFeeBps(l: Pick<Licence, "feeBps">, manifestFeeBps: number): number {
  return l.feeBps === LICENCE_FEE_DEFAULT ? manifestFeeBps : l.feeBps;
}

/** "1%" / "0.25%" from basis points. */
export function bpsText(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 ? 2 : 0).replace(/(\.\d)0$/, "$1")}%`;
}

/**
 * Parses the licence-fee field of the grant form: "" = the manifest fee
 * (-1); otherwise a percentage 0..5 with at most two decimals → bps.
 */
export function parseLicenceFee(input: string): number | null {
  const t = input.trim();
  if (t === "") return LICENCE_FEE_DEFAULT;
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(t)) return null;
  const bps = Math.round(Number(t) * 100);
  return bps >= 0 && bps <= 500 ? bps : null;
}

/** Parses the max-collections field: an integer 1..1000. */
export function parseMaxCollections(input: string): number | null {
  const t = input.trim();
  if (!/^[1-9]\d{0,3}$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_LICENCE_COLLECTIONS ? n : null;
}
