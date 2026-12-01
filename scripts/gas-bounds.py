#!/usr/bin/env python3
"""Checks the worst-case read gas of uploaded collections (upload review M1).

Usage: python3 scripts/gas-bounds.py <gno test -v log> [bound=1000000000]
Reads "=== RUN TestWorstNN_…" / "--- GAS: n" pairs printed by
`gno test -v -run TestWorst ./r/…/reader` (realms/r/reader/zz_worst_gas_test.gno).
Reads (TestWorst01..19) must stay <= bound (default 1B test gas, i.e. a 3x
margin to the 3B query cap with the ≈ 20M on-chain cold load); the AddArtworks
batches (TestWorst21/22) must stay <= 1.5B (half the 3B block gas). Exit 1 on a
violation, 2 when no measurement was found.

Mode --calls (WP-D, mainnet plan §2.5): per-call test-VM gas of the minter
and market hot calls from `gno test -v -run TestGas` of r/mint/v1
(TestGasD_*) and r/market/v1 (TestGasM_*): each test minus its empty
baseline (TestGasD_01_Empty, TestGasD_01b_EmptySkip for the Mint tests,
TestGasM_01_Empty). With a second log (the same tests against the sinopia3
sources) it prints the change in percent.
  python3 scripts/gas-bounds.py --calls <sinopia4 log> [<sinopia3 log>]
"""
import re
import sys

def pairs(text, prefix):
    out, cur = {}, None
    for line in text.splitlines():
        m = re.search(r"=== RUN\s+(" + prefix + r"\w+)", line)
        if m:
            cur = m.group(1)
            continue
        m = re.search(r"--- GAS:\s+(\d+)", line)
        if m and cur:
            out[cur] = int(m.group(1))
            cur = None
    return out


def calls(text):
    g = pairs(text, "TestGas[DM]_")
    rows = {}
    for name, gas in g.items():
        m = re.match(r"TestGas([DM])_(\d+)b?_(\w+)", name)
        kind, num = m.group(1), int(m.group(2))
        if num <= 1:
            continue
        if kind == "D":
            base = g.get("TestGasD_01b_EmptySkip" if num >= 6 else "TestGasD_01_Empty", 0)
        else:
            base = g.get("TestGasM_01_Empty", 0)
        rows[re.sub(r"TestGas[DM]_\d+_", "", name)] = gas - base
    return rows


if len(sys.argv) > 1 and sys.argv[1] == "--calls":
    new = calls(open(sys.argv[2]).read())
    old = calls(open(sys.argv[3]).read()) if len(sys.argv) > 3 else {}
    if not new:
        print("no TestGasD/TestGasM gas lines found")
        sys.exit(2)
    for k, v in new.items():
        line = f"{k:22s} {v:>13,d}"
        if k in old and old[k] > 0:
            line += f"   sinopia3 {old[k]:>13,d}   {100.0 * (v - old[k]) / old[k]:+6.1f} %"
        print(line)
    sys.exit(0)

log = open(sys.argv[1]).read()
bound = int(sys.argv[2]) if len(sys.argv) > 2 else 1_000_000_000
rows, cur = [], None
for line in log.splitlines():
    m = re.search(r"=== RUN\s+(TestWorst\w+)", line)
    if m:
        cur = m.group(1)
        continue
    m = re.search(r"--- GAS:\s+(\d+)", line)
    if m and cur:
        rows.append((cur, int(m.group(1))))
        cur = None
if not rows:
    print("no TestWorst gas lines found")
    sys.exit(2)
bad = 0
for name, gas in rows:
    n = int(re.match(r"TestWorst(\d+)", name).group(1))
    lim = None if n in (0, 20) else (1_500_000_000 if n >= 21 else bound)
    ok = lim is None or gas <= lim
    bad |= not ok
    print(f"{'OK  ' if ok else 'OVER'} {name:40s} {gas:>15,d}" + ("" if lim is None else f"  (<= {lim:,d})"))
sys.exit(1 if bad else 0)
