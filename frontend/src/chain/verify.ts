import { chain } from "@/config/chain";
import { BADGE_LABEL, commitOf, expectedBadge, openSaltOf, saltOf, seedOf, sha256Hex } from "./provenance";
import type { RealmsApi } from "./realms";
import { decodeSvgDataUri } from "./sanitize";
import type { Collection, Engine } from "./schemas";
import { answeredHost } from "./rpc";

/**
 * "Recompute from chain" (design §6.6). Reads provenance from a different
 * RPC node than the page used, recomputes commitments, salt and seed in the
 * browser, re-renders the token on that node and compares hashes with the
 * artwork the page is showing. Each step reports independently so a single
 * failure is visible and nothing is hidden behind one green tick.
 */

export type StepStatus = "pending" | "running" | "ok" | "fail" | "skip";

export interface VerifyStep {
  id: string;
  title: string;
  status: StepStatus;
  detail?: string;
}

export interface VerifyInput {
  collection: Collection;
  engine: Engine | undefined;
  /** Token id and the data URI the page displayed, for token-level checks. */
  token?: { tid: string; displayedUri: string };
  /** RPC index to read from (an independent node). */
  endpoint: number;
  endpointHost: string;
}

export function plannedSteps(withToken: boolean): VerifyStep[] {
  const steps: VerifyStep[] = [
    { id: "fetch", title: "Read provenance from an independent node", status: "pending" },
    { id: "creator", title: "Creator secret matches its commitment", status: "pending" },
    { id: "beacon", title: "Beacon secret matches its commitment", status: "pending" },
    { id: "salt", title: "Salt recomputed from secrets and mint entropy", status: "pending" },
    { id: "badge", title: "Fairness badge matches what was revealed", status: "pending" },
  ];
  if (withToken) {
    steps.push(
      { id: "seed", title: "Token seed recomputed from the salt", status: "pending" },
      { id: "render", title: "Engine re-rendered the seed; artwork hashes match", status: "pending" },
    );
  }
  steps.push({ id: "engine", title: "Engine is immutable and claimed by its author", status: "pending" });
  return steps;
}

const short = (h: string) => (h.length > 20 ? `${h.slice(0, 10)}…${h.slice(-8)}` : h);

export async function runVerification(
  api: Pick<RealmsApi, "provenance" | "tokenSeed" | "renderWith">,
  input: VerifyInput,
  update: (id: string, status: StepStatus, detail?: string) => void,
): Promise<boolean> {
  const { collection: c, endpoint } = input;
  const opts = { endpoint };
  let allOk = true;
  const fail = (id: string, detail: string) => {
    allOk = false;
    update(id, "fail", detail);
  };

  update("fetch", "running");
  const prov = await api.provenance(c.id, opts);
  if (prov.chainId !== chain.chainId) fail("fetch", `Provenance belongs to ${prov.chainId}, not ${chain.chainId}.`);
  else update("fetch", "ok", `${answeredHost(input.endpoint) ?? input.endpointHost} · ${prov.chainId}`);
  const domain = prov.domain ?? chain.provenanceDomain;
  const open = prov.mode === "open";

  for (const role of ["creator", "beacon"] as const) {
    if (open) {
      update(role, "skip", "Open collection: no secrets were committed.");
      continue;
    }
    const secret = role === "creator" ? prov.creatorSecret : prov.beaconSecret;
    const commit = role === "creator" ? prov.creatorCommit : prov.beaconCommit;
    update(role, "running");
    if (!secret || !commit) {
      update(role, "skip", commit ? "Not revealed (yet)." : "No commitment for this collection.");
      continue;
    }
    const recomputed = await commitOf(domain, prov.chainId, c.id, role, secret);
    if (recomputed === commit) update(role, "ok", `sha256 → ${short(recomputed)}`);
    else fail(role, `Expected ${short(commit)}, got ${short(recomputed)}.`);
  }

  update("salt", "running");
  if (prov.salt === null) {
    update("salt", "skip", "Seeds are not final until the reveal.");
  } else {
    const salt = open
      ? await openSaltOf(domain, prov.chainId, c.id)
      : await saltOf(domain, c.id, prov.creatorSecret, prov.beaconSecret, prov.entropy);
    if (salt === prov.salt) update("salt", "ok", open ? `${short(salt)} (open: public from launch)` : short(salt));
    else fail("salt", `Chain says ${short(prov.salt)}, recomputed ${short(salt)}.`);
  }

  update("badge", "running");
  const badge = expectedBadge(prov);
  if (badge === prov.badge) update("badge", "ok", BADGE_LABEL[badge]);
  else fail("badge", `Chain shows “${BADGE_LABEL[prov.badge]}”, revealed secrets imply “${BADGE_LABEL[badge]}”.`);

  if (input.token) {
    const { tid, displayedUri } = input.token;
    update("seed", "running");
    if (prov.salt === null) {
      update("seed", "skip", "No seed before the reveal.");
      update("render", "skip", "Nothing to compare before the reveal.");
    } else {
      const seed = await seedOf(domain, c.id, tid, prov.salt);
      const chainSeed = await api.tokenSeed(c.id, tid, opts);
      if (seed === chainSeed) update("seed", "ok", short(seed));
      else fail("seed", `Chain seed ${short(chainSeed)} ≠ recomputed ${short(seed)}.`);

      update("render", "running");
      if (input.engine?.manifest.kind === "media") {
        update("render", "skip", "Media engine: the file shown was checked against its on-chain sha256 (core.TokenMediaInfo).");
        return finishEngine();
      }
      const shown = decodeSvgDataUri(displayedUri);
      const rendered = await api.renderWith(c.engineID, c.params, seed, opts);
      if (shown === null) {
        fail("render", "The displayed artwork is not an SVG data URI.");
      } else {
        const [a, b] = await Promise.all([sha256Hex(shown), sha256Hex(rendered)]);
        if (a === b) update("render", "ok", `sha256 ${short(a)} on both`);
        else fail("render", `Displayed ${short(a)} ≠ re-rendered ${short(b)}.`);
      }
    }
  }

  return finishEngine();

  function finishEngine(): boolean {
    update("engine", "running");
    const e = input.engine;
    if (!e) fail("engine", "Engine record could not be read.");
    else if (e.mutable) fail("engine", "Registered from a re-deployable realm — its output could change.");
    else if (!e.claimed) fail("engine", "The engine has not been claimed by its author.");
    else update("engine", "ok", `fingerprint ${short(e.fingerprint)}${e.status === "superseded" ? " (superseded: no new collections)" : ""}`);
    return allOk;
  }
}
