#!/usr/bin/env python3
"""Mutation testing for Sinopia's security checks.

Each mutant breaks one check on purpose (a guard that never fires, a hash input left out, a fee
not paid, an off-by-one in a window). The script applies one mutant at a time to a copy of
realms/, runs the Gno tests of the packages that cover it, and requires at least one test to
fail. A mutant whose tests still pass "survived": the check is not covered.

Usage:
  python3 scripts/mutants.py <gno-source-dir>            # every mutant, a summary table at the end
  python3 scripts/mutants.py <gno-source-dir> M06 M14    # selected mutants
  python3 scripts/mutants.py --list                       # the mutants, no run

Target gno v1.8.1 (commit 296f29a), as in scripts/gno-test.sh. Exit status 1 if a mutant survived.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CORE, MINT, MARKET, SAFE = "r/core", "r/mint/v1", "r/market/v1", "p/safe/v2"

# (id, area, file under realms/, packages whose tests must catch it, find, replace, what breaks)
# `find` must occur exactly once in the file.
MUTANTS = [
    # commit-reveal (r/core/provenance.gno)
    ("M01", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if beacon == "" || caller(cur) != beacon {\n\t\tpanic("only the configured beacon can commit")',
     'if false && (beacon == "" || caller(cur) != beacon) {\n\t\tpanic("only the configured beacon can commit")',
     "anyone can post the beacon commitment"),
    ("M02", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if c.prov.beaconCommit != "" {\n\t\tpanic("the beacon already committed")',
     'if false && c.prov.beaconCommit != "" {\n\t\tpanic("the beacon already committed")',
     "the beacon can replace its commitment"),
    ("M03", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if c.minted() > 0 {\n\t\tpanic("too late: tokens were minted before the beacon committed")',
     'if false && c.minted() > 0 {\n\t\tpanic("too late: tokens were minted before the beacon committed")',
     "the beacon commits after seeing mints"),
    ("M04", "commit-reveal", "r/core/provenance.gno", [CORE],
     'assertCreator(cur, c)\n\tassertNotOpen(c)\n\th := height()',
     'assertNotOpen(c)\n\th := height()',
     "anyone can reveal the creator secret"),
    ("M05", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if c.prov.beaconRevealed {\n\t\t\tpanic("the beacon revealed first; the outcome is fixed")',
     'if false && c.prov.beaconRevealed {\n\t\t\tpanic("the beacon revealed first; the outcome is fixed")',
     "the creator reveals after seeing the beacon secret"),
    ("M06", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if h >= revealDeadline(c)-BeaconGraceBlocks {',
     'if h > revealDeadline(c)-BeaconGraceBlocks {',
     "the creator's window reaches one block into the beacon's grace period"),
    ("M07", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if safe.Commit(runtime.ChainID(), c.id, role, secret) != commit {',
     'if false && safe.Commit(runtime.ChainID(), c.id, role, secret) != commit {',
     "a secret that does not match its commitment is accepted"),
    ("M08", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if len(secret) < MinSecretLen || len(secret) > MaxSecretLen {',
     'if false && (len(secret) < MinSecretLen || len(secret) > MaxSecretLen) {',
     "secrets of any length are accepted"),
    ("M09", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if beacon == "" || caller(cur) != beacon {\n\t\tpanic("only the configured beacon can reveal")',
     'if false && (beacon == "" || caller(cur) != beacon) {\n\t\tpanic("only the configured beacon can reveal")',
     "anyone can reveal the beacon secret"),
    ("M10", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if !c.prov.creatorRevealed && h < revealDeadline(c)-BeaconGraceBlocks {',
     'if false && !c.prov.creatorRevealed && h < revealDeadline(c)-BeaconGraceBlocks {',
     "the beacon reveals before the creator, outside its grace window"),
    ("M11", "commit-reveal", "r/core/provenance.gno", [CORE],
     'if h > revealDeadline(c) {\n\t\tpanic("the reveal window closed; call Finalize")',
     'if false && h > revealDeadline(c) {\n\t\tpanic("the reveal window closed; call Finalize")',
     "secrets are accepted after the reveal deadline"),
    ("M12", "commit-reveal", "r/core/provenance.gno", [CORE],
     'func assertRevealOpen(c *collection, h int64) {\n\trefresh(c, h)\n\tif c.state != types.StateClosed {',
     'func assertRevealOpen(c *collection, h int64) {\n\trefresh(c, h)\n\tif false && c.state != types.StateClosed {',
     "secrets are accepted while the sale is still open"),
    ("M13", "commit-reveal", "r/core/collections.gno", [CORE],
     'if awaitingBeaconCommit(c) {\n\t\tpanic("waiting for the beacon commitment; reserve after the beacon commits")',
     'if false && awaitingBeaconCommit(c) {\n\t\tpanic("waiting for the beacon commitment; reserve after the beacon commits")',
     "the creator reserves tokens before the beacon commits"),
    ("M14", "commit-reveal", "r/core/tokens.gno", [CORE],
     'if !e.st.final {\n\t\tpanic("tokens are locked until the collection is final (reveal)")\n\t}\n\tkey := tid.String()',
     'if false && !e.st.final {\n\t\tpanic("tokens are locked until the collection is final (reveal)")\n\t}\n\tkey := tid.String()',
     "tokens move before the reveal"),
    # salt and seed derivation (p/safe/v2/hash.gno)
    ("M15", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     '"|" + creatorSecret + "|" + beaconSecret + "|" + acc)',
     '"|" + creatorSecret + "|" + acc)',
     "the salt ignores the beacon secret"),
    ("M16", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     '"|" + creatorSecret + "|" + beaconSecret + "|" + acc)',
     '"|" + creatorSecret + "|" + beaconSecret)',
     "the salt ignores the mint entropy"),
    ("M17", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     '"|seed|v1|" + cid + "|" + tid + "|" + salt)',
     '"|seed|v1|" + cid + "|" + salt)',
     "every token of a collection gets the same seed"),
    ("M18", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     'to.String() + "|" + strconv.FormatInt(height, 10) + "|" +',
     'to.String() + "|" +',
     "the mint entropy ignores the block height"),
    ("M19", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     'cid + "|" + role + "|" + secret)',
     'cid + "|" + secret)',
     "the creator and beacon commitments share one domain"),
    ("M20", "salt/seed", "p/safe/v2/hash.gno", [SAFE, CORE],
     '"|commit|v2|" + chainID + "|" + cid',
     '"|commit|v2|" + cid',
     "a commitment is valid on another chain"),
    # fee, royalty and engine-fee split
    ("M21", "fees", "p/safe/v2/money.gno", [SAFE, MINT],
     'return (amount/BpsDenominator)*bps + (amount%BpsDenominator)*bps/BpsDenominator',
     'return (amount/BpsDenominator)*bps',
     "fees round away the part below 10,000 ugnot"),
    ("M22", "fees", "p/safe/v2/money.gno", [SAFE, MINT],
     'out[0] += amount - given',
     'out[0] += 0 * (amount - given)',
     "the rounding remainder of a split stays in the realm"),
    ("M23", "fees", "p/safe/v2/money.gno", [SAFE, CORE],
     'if total != BpsDenominator {',
     'if false && total != BpsDenominator {',
     "payee shares need not sum to 100 %"),
    ("M24", "fees", "r/mint/v1/mint.gno", [MINT],
     'sp.shares = safe.SplitByBps(amount-sp.protocol-sp.engine, sp.payees)',
     'sp.shares = safe.SplitByBps(amount-sp.protocol, sp.payees)',
     "a primary sale pays the engine fee twice"),
    ("M25", "fees", "r/mint/v1/mint.gno", [MINT],
     'pay(cur, fee.Treasury, sp.protocol)',
     'pay(cur, fee.Treasury, 0)',
     "the protocol fee of a primary sale is not paid"),
    ("M26", "fees", "r/mint/v1/mint.gno", [MINT],
     'pay(cur, sp.engineAuthor, sp.engine)',
     'pay(cur, sp.engineAuthor, 0)',
     "the engine author's fee of a primary sale is not paid"),
    ("M27", "fees", "r/market/v1/market.gno", [MARKET],
     'pay(cur, s.royaltyTo, s.royalty)',
     'pay(cur, s.royaltyTo, 0)',
     "the creator's royalty of a resale is not paid"),
    ("M28", "fees", "r/market/v1/market.gno", [MARKET],
     'pay(cur, s.engineAuthor, s.engine)',
     'pay(cur, s.engineAuthor, 0)',
     "the engine author's fee of a resale is not paid"),
    # mint checks (r/mint/v1/mint.gno)
    ("M29", "mint", "r/mint/v1/mint.gno", [MINT],
     'if paid < cost {',
     'if false && paid < cost {',
     "a mint can underpay"),
    ("M30", "mint", "r/mint/v1/mint.gno", [MINT],
     'if p.WalletCap > 0 && core.MintedBy(cid, buyer)+count > p.WalletCap {',
     'if false && p.WalletCap > 0 && core.MintedBy(cid, buyer)+count > p.WalletCap {',
     "the wallet cap is not enforced"),
    ("M31", "mint", "r/mint/v1/mint.gno", [MINT],
     'if price > maxUnitPrice {',
     'if false && price > maxUnitPrice {',
     "a Dutch step can charge above the buyer's maxUnitPrice"),
    ("M32", "mint", "r/mint/v1/mint.gno", [MINT],
     'pay(cur, buyer, paid-cost)',
     'pay(cur, buyer, 0)',
     "an overpayment is not refunded"),
    ("M33", "mint", "r/mint/v1/mint.gno", [MINT],
     'if ok, reason := eligible(cid, p.Set, buyer, proof); !ok {',
     'if ok, reason := eligible(cid, p.Set, buyer, proof); false && !ok {',
     "an allowlist phase lets anyone mint"),
    ("M34", "mint", "r/mint/v1/mint.gno", [MINT],
     'if count <= 0 || count > core.MaxMintPerTx {',
     'if false && (count <= 0 || count > core.MaxMintPerTx) {',
     "a mint can ask for any count per transaction"),
    # market and the listing deposit (r/market/v1/market.gno)
    ("M35", "market", "r/market/v1/market.gno", [MARKET],
     'if l.price != expectedPrice {',
     'if false && l.price != expectedPrice {',
     "Buy ignores the price the buyer expected (front-running)"),
    ("M36", "market", "r/market/v1/market.gno", [MARKET],
     'if paid < l.price+l.deposit {',
     'if false && paid < l.price+l.deposit {',
     "Buy can underpay the price or the deposit return"),
    ("M37", "market", "r/market/v1/market.gno", [MARKET],
     'if !live(l, cur.Address()) {\n\t\tpanic("listing is stale: the token moved',
     'if false && !live(l, cur.Address()) {\n\t\tpanic("listing is stale: the token moved',
     "a stale listing (token moved, approval revoked) can be bought"),
    ("M38", "market", "r/market/v1/market.gno", [MARKET],
     's.seller = l.price - s.protocol - s.royalty - s.engine + l.deposit',
     's.seller = l.price - s.protocol - s.royalty - s.engine',
     "the seller does not get the listing deposit back"),
    ("M39", "market", "r/market/v1/market.gno", [MARKET],
     'l.deposit = core.ListingDeposit()',
     'l.deposit = 0',
     "the listing deposit is not pinned at List"),
    ("M40", "market", "r/market/v1/market.gno", [MARKET],
     'if buyer == l.seller {',
     'if false && buyer == l.seller {',
     "a seller can buy their own listing"),
    # admin: timelock, admin-only, pause budget (r/core/admin.gno)
    ("M41", "admin", "r/core/admin.gno", [CORE],
     'if height() < earliestExecution(p) {',
     'if false && height() < earliestExecution(p) {',
     "an admin op runs before its timelock"),
    ("M42", "admin", "r/core/admin.gno", [CORE],
     'return p.proposed + TimelockBlocks',
     'return p.proposed',
     "the timelock is zero blocks"),
    ("M43", "admin", "r/core/admin.gno", [CORE],
     'if caller(cur) != admin {\n\t\tpanic("admin only")',
     'if false && caller(cur) != admin {\n\t\tpanic("admin only")',
     "anyone can act as admin"),
    ("M44", "admin", "r/core/admin.gno", [CORE],
     'if h < r.until {\n\t\tpanic("already paused',
     'if false && h < r.until {\n\t\tpanic("already paused',
     "a running pause can be renewed"),
    ("M45", "admin", "r/core/admin.gno", [CORE],
     'if left <= 0 {',
     'if false && left <= 0 {',
     "a spent pause budget still pauses"),
    # SVG allowlist (p/safe/v2/svg.gno)
    ("M46", "svg", "p/safe/v2/svg.gno", [SAFE],
     'if !svgElements[name] { // no allowed element holds',
     'if false && !svgElements[name] { // no allowed element holds',
     "any element (<script>, <foreignObject>) is allowed"),
    ("M47", "svg", "p/safe/v2/svg.gno", [SAFE],
     'if id == 0 {\n\t\t\t\treturn svgErr("attribute " + attr + " is not allowed")',
     'if false && id == 0 {\n\t\t\t\treturn svgErr("attribute " + attr + " is not allowed")',
     "any attribute (onload=) is allowed"),
    ("M48", "svg", "p/safe/v2/svg.gno", [SAFE],
     'if !isFragment(val) {\n\t\t\t\t\treturn svgErr("references must stay inside the document (#id)")',
     'if false && !isFragment(val) {\n\t\t\t\t\treturn svgErr("references must stay inside the document (#id)")',
     "href may point outside the document"),
    ("M49", "svg", "p/safe/v2/svg.gno", [SAFE],
     'if svgAttrIDs[attr] == 0 {',
     'if false && svgAttrIDs[attr] == 0 {',
     "an escaped attribute value skips the allowlist"),
    ("M50", "svg", "p/safe/v2/svg.gno", [SAFE],
     'if strings.ContainsAny(val, ":\\\\<") {',
     'if false && strings.ContainsAny(val, ":\\\\<") {',
     "an attribute value may hold ':' (URL schemes)"),
    ("M51", "svg", "p/safe/v2/svg.gno", [SAFE],
     "if val[i] == '(' && cssImageFuncBefore(val, 0, i) {",
     "if false && val[i] == '(' && cssImageFuncBefore(val, 0, i) {",
     "CSS image functions may load an outside image"),
]


def run_tests(tree, gno, pkgs, log):
    """True if every package's tests pass (lint skipped: only tests decide)."""
    env = dict(os.environ, SKIP_LINT="1")
    for p in pkgs:
        r = subprocess.run(["bash", os.path.join(tree, "scripts", "gno-test.sh"), gno, p],
                           stdout=log, stderr=subprocess.STDOUT, env=env, timeout=1800)
        if r.returncode != 0:
            return False
    return True


def main():
    args = sys.argv[1:]
    if args and args[0] == "--list":
        for m in MUTANTS:
            print(f"{m[0]}  {m[1]:<14} {m[2]:<26} {m[6]}")
        return 0
    if not args:
        print(__doc__)
        return 2
    gno = os.path.abspath(args[0])
    only = set(args[1:])
    todo = [m for m in MUTANTS if not only or m[0] in only]

    tree = tempfile.mkdtemp(prefix="sinopia-mutants-")
    shutil.copytree(os.path.join(ROOT, "realms"), os.path.join(tree, "realms"))
    os.makedirs(os.path.join(tree, "scripts"))
    shutil.copy(os.path.join(ROOT, "scripts", "gno-test.sh"), os.path.join(tree, "scripts"))
    logdir = os.path.join(tree, "logs")
    os.makedirs(logdir)

    # every mutant must apply exactly once before anything runs
    for mid, _, f, _, find, _, _ in todo:
        n = open(os.path.join(tree, "realms", f)).read().count(find)
        if n != 1:
            print(f"{mid}: the pattern occurs {n} times in {f} (want 1)")
            return 2

    pkgs = sorted({p for m in todo for p in m[3]})
    print(f"baseline: {', '.join(pkgs)}", flush=True)
    with open(os.path.join(logdir, "baseline.log"), "w") as log:
        if not run_tests(tree, gno, pkgs, log):
            print(f"the unmutated tests fail; see {logdir}/baseline.log")
            return 2

    rows, survived = [], 0
    for mid, area, f, mpkgs, find, repl, what in todo:
        path = os.path.join(tree, "realms", f)
        orig = open(path).read()
        open(path, "w").write(orig.replace(find, repl, 1))
        t0 = time.time()
        with open(os.path.join(logdir, mid + ".log"), "w") as log:
            try:
                passed = run_tests(tree, gno, mpkgs, log)
            except subprocess.TimeoutExpired:
                passed = False  # a hang is a failing test
        open(path, "w").write(orig)
        status = "survived" if passed else "killed"
        survived += passed
        rows.append((mid, area, f, what, status))
        print(f"{mid} {status:<8} {time.time() - t0:5.0f}s  {what}", flush=True)

    killed = len(rows) - survived
    print(f"\n{killed}/{len(rows)} mutants killed")
    print("\n| id | area | file | broken check | result |\n|---|---|---|---|---|")
    for r in rows:
        print("| " + " | ".join(r) + " |")
    shutil.rmtree(tree, ignore_errors=True) if not survived else print(f"\nlogs: {logdir}")
    return 1 if survived else 0


if __name__ == "__main__":
    sys.exit(main())
