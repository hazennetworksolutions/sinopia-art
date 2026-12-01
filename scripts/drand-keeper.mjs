#!/usr/bin/env node
// drand-keeper.mjs — Sinopia randomness keeper for the drand evmnet provider
// (realms/r/randomness/drand, README "drand provider" / "Randomness keeper").
//
// Every tick it reads Sinopia collections that use the provider and are
// Closed (sold out / ended, not Final) and does what core allows anyone to do:
//   (a) silent creator, grace period open, no round bound  -> core.RequestRandomness(cid)
//       creator revealed but the bind was refused (stale block time) -> core.RequestRandomness(cid)
//       past the reveal deadline, no round bound          -> core.Finalize(cid)   (only binds)
//   (b) round bound and published by drand, not on chain   -> provider.Submit(round, signature)
//       round on chain, not in the binding block          -> core.FulfillRandomness(cid)
//   (c) ALERT when a bound round was published more than --alert-after s ago and is still
//       not on chain, or the fallback height is near/past.
// The chain verifies every signature (BN254 pairing); the keeper is trusted for liveness
// only. Before submitting it still checks round == asked and sha256(signature) ==
// randomness, so a broken mirror never costs gas.
//
// Modes (default is a DRY RUN: nothing is signed or broadcast, gnokey commands are printed):
//   node drand-keeper.mjs --self-test                       offline scenario tests (no network)
//   node drand-keeper.mjs --fixture f.json [--once]         chain state from a JSON file; drand from
//                                                           the fixture's "drand" map, else the live API
//   node drand-keeper.mjs --rpc URL --core PKG --provider PKG [--once]
//                                                           read a chain (queries only) and print the plan
//   ... --live --key NAME --chain-id ID                     broadcast with gnokey (asks its own
//                                                           password prompt; this script never handles keys)
// Not run against Onyx yet (no provider deployed there). No daemon/service is installed: run it
// in a terminal or a user-level supervisor when a provider is approved.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EVMNET = {
  hash: "04f1e9062b8a81f848fded9c12306733282b2727ecced50032187751166ec8c3",
  genesis: 1727521075,
  period: 3,
};
const MIRRORS = ["https://api.drand.sh", "https://api2.drand.sh", "https://api3.drand.sh", "https://drand.cloudflare.com"];
const BEACON_GRACE_BLOCKS = 254; // core.BeaconGraceBlocks
const PROVIDER_WAIT_BLOCKS = 24_400; // core.ProviderWaitBlocks
const PAGE = 50; // core.MaxPageSize
// gas wanted (measured on a v1.7.0 node: provider Submit 16.8-21.5M; core reveal/finalize ~13-15M on Onyx)
const GAS = { Submit: 30_000_000, FulfillRandomness: 25_000_000, RequestRandomness: 20_000_000, Finalize: 25_000_000 };
const feeFor = (gas) => Math.ceil((gas * 105) / 100_000); // Onyx: 1 ugnot / 1000 gas, +5 % (deploy-onyx.sh FEE_PCT)

// ---------------------------------------------------------------- helpers
export const roundAt = (t) => (t < EVMNET.genesis ? 0 : Math.floor((t - EVMNET.genesis) / EVMNET.period) + 1);
export const timeOf = (r) => EVMNET.genesis + (r - 1) * EVMNET.period;

// Go-quoted qeval results: `("..." string)`, `(true bool)`, `(42 int64)`.
export function parseQeval(out) {
  const s = out.trim();
  const m = s.match(/^\((.*) (string|bool|int64|int|uint64)\)$/s);
  if (!m) throw new Error(`unexpected qeval output: ${s.slice(0, 120)}`);
  const [, lit, type] = m;
  if (type === "bool") return lit === "true";
  if (type !== "string") return Number(lit);
  return unquoteGo(lit);
}

export function unquoteGo(lit) {
  if (lit[0] !== '"' || lit[lit.length - 1] !== '"') throw new Error("not a Go string literal");
  const s = lit.slice(1, -1);
  const out = [];
  const simple = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\", "'": "'", a: "\x07", b: "\b", f: "\f", v: "\v" };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "\\") { out.push(...Buffer.from(s[i], "utf8")); continue; }
    const e = s[++i];
    if (simple[e] !== undefined) out.push(simple[e].charCodeAt(0));
    else if (e === "x") { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else if (e === "u") { out.push(...Buffer.from(String.fromCodePoint(parseInt(s.slice(i + 1, i + 5), 16)), "utf8")); i += 4; }
    else if (e === "U") { out.push(...Buffer.from(String.fromCodePoint(parseInt(s.slice(i + 1, i + 9), 16)), "utf8")); i += 8; }
    else throw new Error(`unknown escape \\${e}`);
  }
  return Buffer.from(out).toString("utf8");
}

export function checkBeacon(round, b) {
  if (!b || b.round !== round) return `source returned round ${b && b.round}`;
  if (!/^[0-9a-f]{128}$/.test(b.signature || "")) return "signature is not 64 bytes of hex";
  const r = createHash("sha256").update(Buffer.from(b.signature, "hex")).digest("hex");
  if (b.randomness && r !== b.randomness) return "randomness != sha256(signature)";
  return "";
}

// ---------------------------------------------------------------- planning (pure)
// st = { height, wallNow, provider, collections: [{cid, state, useBeacon, beaconSource, revealDeadline}],
//        prov: {cid: {round, roundHeight, creatorSecret}}, onChain: Set(round), beacons: {round: beacon|error} }
export function plan(st, opts = {}) {
  const alertAfter = opts.alertAfter ?? 120;
  const actions = [];
  const submitted = new Set();
  for (const c of st.collections) {
    if (!c.useBeacon || c.beaconSource !== st.provider || c.state !== "closed") continue;
    const p = st.prov[c.cid];
    if (!p) { actions.push({ kind: "alert", cid: c.cid, msg: "no provenance record" }); continue; }
    const h = st.height, deadline = c.revealDeadline;
    if (!p.round) {
      if (h > deadline) actions.push({ kind: "call", fn: "Finalize", cid: c.cid, why: "deadline passed, no round bound: Finalize binds" });
      else if (p.creatorSecret) actions.push({ kind: "call", fn: "RequestRandomness", cid: c.cid, why: "creator revealed but no round bound (refused bind)" });
      else if (h >= deadline - BEACON_GRACE_BLOCKS) actions.push({ kind: "call", fn: "RequestRandomness", cid: c.cid, why: "grace period, silent creator" });
      continue; // creator's window: nothing to do
    }
    const round = p.round;
    let have = st.onChain.has(round) || submitted.has(round);
    const waitEnd = Math.max(deadline, p.roundHeight) + PROVIDER_WAIT_BLOCKS;
    if (!have) {
      const age = st.wallNow - timeOf(round);
      if (age < 0) {
        actions.push({ kind: "wait", cid: c.cid, msg: `round ${round} publishes in ${-age} s` });
      } else {
        const b = st.beacons[round];
        const bad = typeof b === "string" ? b : checkBeacon(round, b);
        if (bad) actions.push({ kind: "alert", cid: c.cid, msg: `round ${round} published ${age} s ago, cannot fetch a valid beacon: ${bad}` });
        else {
          if (age > alertAfter) actions.push({ kind: "alert", cid: c.cid, msg: `round ${round} published ${age} s ago and still not on chain` });
          actions.push({ kind: "submit", round, signature: b.signature, randomness: b.randomness });
          submitted.add(round);
          have = true;
        }
      }
    }
    if (have && h > p.roundHeight) actions.push({ kind: "call", fn: "FulfillRandomness", cid: c.cid, why: `round ${round} available` });
    if (!have && h > waitEnd - 1000) actions.push({ kind: "alert", cid: c.cid, msg: `fallback height ${waitEnd} is ${waitEnd - h} blocks away` });
  }
  // one Submit per round even if several collections share it
  const seen = new Set();
  return actions.filter((a) => a.kind !== "submit" || (!seen.has(a.round) && seen.add(a.round)));
}

// ---------------------------------------------------------------- I/O
class RpcChain {
  constructor(rpc) { this.rpc = rpc.replace(/\/$/, ""); }
  async status() {
    const j = await (await fetch(`${this.rpc}/status`, { signal: AbortSignal.timeout(10_000) })).json();
    return { height: Number(j.result.sync_info.latest_block_height) };
  }
  async qeval(pkg, expr) {
    const data = Buffer.from(`${pkg}.${expr}`).toString("base64");
    const url = `${this.rpc}/abci_query?path=${encodeURIComponent('"vm/qeval"')}&data=${encodeURIComponent(JSON.stringify(data))}`;
    const j = await (await fetch(url, { signal: AbortSignal.timeout(15_000) })).json();
    const base = j.result?.response?.ResponseBase;
    if (!base || base.Error) throw new Error(`qeval ${expr}: ${base?.Log ?? "bad response"}`);
    return parseQeval(Buffer.from(base.Data, "base64").toString("utf8"));
  }
}

async function readState(chain, cfg) {
  const { height } = await chain.status();
  const collections = [];
  for (let off = 0; ; off += PAGE) {
    const page = JSON.parse(await chain.qeval(cfg.core, `Collections(${off}, ${PAGE})`));
    collections.push(...page);
    if (page.length < PAGE) break;
  }
  const prov = {};
  const onChain = new Set();
  for (const c of collections) {
    if (!c.useBeacon || c.beaconSource !== cfg.provider || c.state !== "closed") continue;
    prov[c.cid] = JSON.parse(await chain.qeval(cfg.core, `Provenance("${c.cid}")`));
    const r = prov[c.cid].round;
    if (r && (await chain.qeval(cfg.provider, `Has(${r})`))) onChain.add(r);
  }
  return { height, collections, prov, onChain };
}

async function fetchBeacon(round, mirrors) {
  const errs = [];
  for (const m of mirrors) {
    try {
      const res = await fetch(`${m}/${EVMNET.hash}/public/${round}`, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) { errs.push(`${m}: HTTP ${res.status}`); continue; }
      const b = await res.json();
      const bad = checkBeacon(round, b);
      if (!bad) return b;
      errs.push(`${m}: ${bad}`);
    } catch (e) { errs.push(`${m}: ${e.message}`); }
  }
  return errs.join("; ");
}

function gnokeyArgs(cfg, pkg, fn, args) {
  const gas = GAS[fn];
  const a = ["maketx", "call", "-pkgpath", pkg, "-func", fn];
  for (const x of args) a.push("-args", String(x));
  a.push("-gas-wanted", String(gas), "-gas-fee", `${feeFor(gas)}ugnot`, "-broadcast",
    "-chainid", cfg.chainId, "-remote", cfg.rpc || "<rpc>", cfg.key || "$KEEPER_KEY");
  return a;
}

function execute(actions, cfg) {
  for (const a of actions) {
    if (a.kind === "alert") { console.log(`ALERT ${a.cid ?? ""} ${a.msg}`); continue; }
    if (a.kind === "wait") { console.log(`wait  ${a.cid} ${a.msg}`); continue; }
    const [pkg, fn, args] = a.kind === "submit"
      ? [cfg.provider, "Submit", [a.round, a.signature]]
      : [cfg.core, a.fn, [a.cid]];
    const argv = gnokeyArgs(cfg, pkg, fn, args);
    if (!cfg.live) { console.log(`DRY   ${a.why ?? `round ${a.round} -> ${a.randomness}`}\n      ${cfg.gnokey} ${argv.join(" ")}`); continue; }
    try {
      console.log(`SEND  ${fn} ${args[0]}`);
      // unattended runs (CI): KEEPER_PASSWORD in the environment is fed to gnokey on stdin; never printed
      const pw = process.env.KEEPER_PASSWORD;
      if (pw) execFileSync(cfg.gnokey, [argv[0], argv[1], "-insecure-password-stdin", ...argv.slice(2)], { input: pw + "\n", stdio: ["pipe", "inherit", "inherit"] });
      else execFileSync(cfg.gnokey, argv, { stdio: "inherit" });
    } catch (e) {
      // a lost race (another keeper submitted/fulfilled first) is fine: next tick re-reads the chain
      console.log(`FAIL  ${fn} ${args[0]}: ${e.message.split("\n")[0]}`);
    }
  }
}

async function tick(cfg) {
  let base;
  if (cfg.fixture) {
    const f = JSON.parse(readFileSync(cfg.fixture, "utf8"));
    base = { height: f.height, collections: f.collections, prov: f.provenance, onChain: new Set(f.onChain ?? []), wallNow: f.wallNow, drand: f.drand };
    cfg.provider ||= f.provider; cfg.core ||= f.core;
  } else {
    base = await readState(new RpcChain(cfg.rpc), cfg);
  }
  const wallNow = base.wallNow ?? Math.floor(Date.now() / 1000);
  const beacons = {};
  for (const p of Object.values(base.prov)) {
    const r = p.round;
    if (!r || base.onChain.has(r) || r in beacons || timeOf(r) > wallNow) continue;
    beacons[r] = base.drand?.[r] ?? (await fetchBeacon(r, cfg.mirrors));
  }
  const actions = plan({ ...base, wallNow, provider: cfg.provider, beacons }, { alertAfter: cfg.alertAfter });
  console.log(`tick  height ${base.height}, wall round ${roundAt(wallNow)}, ${actions.length} action(s)`);
  execute(actions, cfg);
  return actions;
}

// ---------------------------------------------------------------- self-test (offline)
function selfTest() {
  const P = "gno.land/r/NS/sinopia/randomness/drand";
  const sig = "0e44bc64ccf76cf299fe67d4c7097eb5010d943036493a6cd434e5843ac8c34404f361dfc07ba7975e4b6ae7247c2aee2b8ca92f9b04a929feef176530070415";
  const rnd = "beffb8f3682cbb9ba86184597e169ec2854d33950240a97091fcbd2d875b4368";
  const R = 22159522, T = timeOf(R);
  const col = (cid, extra = {}) => ({ cid, state: "closed", useBeacon: true, beaconSource: P, revealDeadline: 2000, ...extra });
  const run = (o) => plan({ height: 1500, wallNow: T + 10, provider: P, onChain: new Set(), beacons: { [R]: { round: R, signature: sig, randomness: rnd } }, ...o });
  const kinds = (as) => as.map((a) => (a.kind === "call" ? a.fn : a.kind)).join(",");
  const cases = [
    ["bound+published, not on chain -> Submit then Fulfill", run({ collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "submit,FulfillRandomness"],
    ["round on chain -> Fulfill", run({ collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } }, onChain: new Set([R]) }), "FulfillRandomness"],
    ["round on chain, binding block -> nothing (code review I6)", run({ height: 1400, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } }, onChain: new Set([R]) }), ""],
    ["round in the future -> wait", run({ wallNow: T - 20, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "wait"],
    ["silent creator before grace -> nothing", run({ collections: [col("1")], prov: { 1: { round: 0, roundHeight: 0, creatorSecret: "" } } }), ""],
    ["silent creator in grace -> RequestRandomness", run({ height: 2000 - 254, collections: [col("1")], prov: { 1: { round: 0, roundHeight: 0, creatorSecret: "" } } }), "RequestRandomness"],
    ["creator revealed, bind refused -> RequestRandomness", run({ collections: [col("1")], prov: { 1: { round: 0, roundHeight: 0, creatorSecret: "s" } } }), "RequestRandomness"],
    ["deadline passed, unbound -> Finalize (binds)", run({ height: 2001, collections: [col("1")], prov: { 1: { round: 0, roundHeight: 0, creatorSecret: "" } } }), "Finalize"],
    ["broken mirror (randomness mismatch) -> alert, no Submit", run({ beacons: { [R]: { round: R, signature: sig, randomness: "00".repeat(32) } }, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "alert"],
    ["mirror returned another round -> alert", run({ beacons: { [R]: { round: R + 1, signature: sig } }, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "alert"],
    ["published long ago -> alert + Submit + Fulfill", run({ wallNow: T + 600, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "alert,submit,FulfillRandomness"],
    ["two collections share a round -> one Submit", run({ collections: [col("1"), col("2")], prov: { 1: { round: R, roundHeight: 1400 }, 2: { round: R, roundHeight: 1450 } } }), "submit,FulfillRandomness,FulfillRandomness"],
    ["other source / final / committed beacon ignored", run({ collections: [col("1", { beaconSource: "committed" }), col("2", { state: "final" }), col("3", { useBeacon: false })], prov: {} }), ""],
    ["undeliverable near fallback -> alert", run({ height: 2000 + 24_400 - 10, beacons: { [R]: "all mirrors failed" }, collections: [col("1")], prov: { 1: { round: R, roundHeight: 1400 } } }), "alert,alert"],
  ];
  let fail = 0;
  for (const [name, got, want] of cases) {
    const ok = kinds(got) === want;
    if (!ok) fail++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `: got "${kinds(got)}", want "${want}"`}`);
  }
  const q = [
    [parseQeval('("[{\\"cid\\":\\"1\\",\\"name\\":\\"a\\\\b\\"}]" string)'), '[{"cid":"1","name":"a\\b"}]'],
    [parseQeval("(true bool)"), true],
    [parseQeval("(22159522 int64)"), 22159522],
    [unquoteGo('"\\xc3\\xa7"'), "ç"],
    [roundAt(1793999641), 22159523],
    [timeOf(22159523), 1793999641],
    [checkBeacon(R, { round: R, signature: sig, randomness: rnd }), ""],
  ];
  for (const [got, want] of q) {
    const ok = got === want;
    if (!ok) fail++;
    console.log(`${ok ? "PASS" : "FAIL"}  helper ${JSON.stringify(want)}${ok ? "" : ` got ${JSON.stringify(got)}`}`);
  }
  console.log(fail ? `${fail} FAILED` : "all passed");
  return fail === 0;
}

// ---------------------------------------------------------------- main
function parseArgs(argv) {
  const cfg = { rpc: "", core: "", provider: "", chainId: "onyx-1", key: "", gnokey: "gnokey", live: false, once: false,
    interval: 6, alertAfter: 120, mirrors: MIRRORS, fixture: "", selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => argv[++i];
    if (k === "--rpc") cfg.rpc = v();
    else if (k === "--core") cfg.core = v();
    else if (k === "--provider") cfg.provider = v();
    else if (k === "--chain-id") cfg.chainId = v();
    else if (k === "--key") cfg.key = v();
    else if (k === "--gnokey") cfg.gnokey = v();
    else if (k === "--live") cfg.live = true;
    else if (k === "--once") cfg.once = true;
    else if (k === "--interval") cfg.interval = Number(v());
    else if (k === "--alert-after") cfg.alertAfter = Number(v());
    else if (k === "--mirrors") cfg.mirrors = v().split(",");
    else if (k === "--fixture") cfg.fixture = v();
    else if (k === "--self-test") cfg.selfTest = true;
    else { console.error(`unknown flag ${k}`); process.exit(2); }
  }
  return cfg;
}

async function main() {
  const cfg = parseArgs(process.argv.slice(2));
  if (cfg.selfTest) process.exit(selfTest() ? 0 : 1);
  if (!cfg.fixture && (!cfg.rpc || !cfg.core || !cfg.provider)) {
    console.error("need --fixture, or --rpc, --core and --provider (see header)"); process.exit(2);
  }
  if (cfg.live && (cfg.fixture || !cfg.key)) { console.error("--live needs a real chain and --key"); process.exit(2); }
  console.log(cfg.live ? "LIVE: transactions will be broadcast" : "dry run: nothing is signed or sent");
  for (;;) {
    try { await tick(cfg); } catch (e) { console.log(`ERROR ${e.message}`); }
    if (cfg.once || cfg.fixture) break;
    await new Promise((r) => setTimeout(r, cfg.interval * 1000));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
