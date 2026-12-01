#!/usr/bin/env python3
"""Derive a Gno realm's package address from its pkgpath, offline.

Gno derives it as crypto.AddressFromPreimage("pkgPath:" + pkgPath), i.e.
bech32("g", sha256("pkgPath:" + pkgPath)[:20]). The "pkgPath:" domain tag
is not decoration: it is what keeps a realm address from colliding with
an address derived from the same string for another purpose.  Nothing about it depends on
chain state, so the address of a realm is knowable before (and without)
any RPC call - but this script still SELF-CHECKS against the v5.6
addresses that were read off the live chain, so a wrong assumption here
cannot silently produce a wrong address in config/gno.ts.

Usage:  python3 scripts/pkgaddr.py [pkgpath ...]          self-check, then "  <last segment> <address>" per path
        python3 scripts/pkgaddr.py -q pkgpath ...         self-check silently; one address per line
        python3 scripts/pkgaddr.py --json pkgpath ...     self-check silently; {"<pkgpath>": "<address>"}
        python3 scripts/pkgaddr.py --check                self-check only (exit 1 on mismatch)
Importable: from pkgaddr import pkg_addr, selfcheck (scripts/deploy-chain.sh uses it).
"""
import hashlib
import json
import sys

CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"


def bech32_polymod(values):
    gen = [0x3B6A57B2, 0x26508E6D, 0x1EA119FA, 0x3D4233DD, 0x2A1462B3]
    chk = 1
    for v in values:
        b = chk >> 25
        chk = ((chk & 0x1FFFFFF) << 5) ^ v
        for i in range(5):
            chk ^= gen[i] if ((b >> i) & 1) else 0
    return chk


def bech32_hrp_expand(hrp):
    return [ord(c) >> 5 for c in hrp] + [0] + [ord(c) & 31 for c in hrp]


def bech32_encode(hrp, data):
    combined = data + bech32_create_checksum(hrp, data)
    return hrp + "1" + "".join(CHARSET[d] for d in combined)


def bech32_create_checksum(hrp, data):
    values = bech32_hrp_expand(hrp) + data
    polymod = bech32_polymod(values + [0, 0, 0, 0, 0, 0]) ^ 1
    return [(polymod >> 5 * (5 - i)) & 31 for i in range(6)]


def convertbits(data, frombits, tobits, pad=True):
    acc = 0
    bits = 0
    ret = []
    maxv = (1 << tobits) - 1
    for value in data:
        acc = (acc << frombits) | value
        bits += frombits
        while bits >= tobits:
            bits -= tobits
            ret.append((acc >> bits) & maxv)
    if pad and bits:
        ret.append((acc << (tobits - bits)) & maxv)
    return ret


def pkg_addr(pkgpath: str) -> str:
    digest = hashlib.sha256(("pkgPath:" + pkgpath).encode()).digest()[:20]
    return bech32_encode("g", convertbits(list(digest), 8, 5))


# Read off the live Pearl chain with chain.PackageAddress() after each
# v5.6 addpkg landed . If the derivation below ever stops
# reproducing these, do NOT trust its output.
DEPLOYER = "g1hx4z2kwrnzd9up3g0gd4hspc6v78e4r90jkke3"
KNOWN = {
    f"gno.land/r/{DEPLOYER}/nft56": "g1mheknqssaehgw0h7c22x4q84ycyhnw54cwutrm",
    f"gno.land/r/{DEPLOYER}/nftmarket56": "g1yh7kt359uygdrrm826a3u3nzrrr0fqjklanymd",
    f"gno.land/r/{DEPLOYER}/nftoffers56": "g1esexc5cdurjy730ys7ya0maugspaaat0qfv2pn",
    f"gno.land/r/{DEPLOYER}/nftprofiles4": "g18eyq5f0xs766jwtpgn0cnqqdlh0ws55qzh4tfv",
}


# Read off Onyx (gno v1.7.0) with core.SelfAddress() and the addpkg results
# (docs/onyx-mvp-results.md "sinopia2"; sinopia3 core read 2026-11-10): the
# same derivation on the chain the rehearsal and mainnet (also v1.7.0) run.
ONYX_NS = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
KNOWN.update({
    f"gno.land/r/{ONYX_NS}/sinopia2/core": "g10y2gr5zv8cxynrv9rpkdx4sulhuvvkx7xemhuy",
    f"gno.land/r/{ONYX_NS}/sinopia2/engines/genesis": "g1j7jeyw8e26s9v5rua99ulq2s9v54yrnfpet9ll",
    f"gno.land/r/{ONYX_NS}/sinopia2/mint/v1": "g1txm87xjzxevcdqm3avdly4jlxl59fgr98aqyfk",
    f"gno.land/r/{ONYX_NS}/sinopia2/market/v1": "g1k8q3dp7v3aufc5p5hq528gydlwgr0pkdxdfjyp",
    f"gno.land/r/{ONYX_NS}/sinopia3/core": "g14erkreqmw5c26ezqgftwscf8gz77u3858vecnw",
})


def selfcheck(verbose: bool = True) -> bool:
    ok = True
    for path, expected in KNOWN.items():
        got = pkg_addr(path)
        mark = "OK " if got == expected else "FAIL"
        if got != expected:
            ok = False
        if verbose:
            name = "/".join(path.split("/")[4:]) if "/sinopia" in path else path.split("/")[-1]
            print(f"  [{mark}] {name:<22} {got}")
    return ok


if __name__ == "__main__":
    args = sys.argv[1:]
    mode = "text"
    if args and args[0] in ("-q", "--json", "--check"):
        mode = args.pop(0)
    if mode != "text":
        ok = selfcheck(verbose=False)
        if not ok:
            print("pkgaddr self-check FAILED: derivation does not reproduce chain-read addresses", file=sys.stderr)
            sys.exit(1)
        if mode == "--check":
            print(f"pkgaddr self-check: {len(KNOWN)} chain-read addresses reproduced")
        elif mode == "-q":
            for p in args:
                print(pkg_addr(p))
        else:
            print(json.dumps({p: pkg_addr(p) for p in args}, indent=2))
        sys.exit(0)
    print("self-check (Pearl v5.6 + Onyx v1.7.0, adresler zincirden okunmustu):")
    ok = selfcheck()
    print("self-check:", "GECTI" if ok else "KALDI - cikti guvenilmez")
    if not ok:
        sys.exit(1)
    paths = args or [
        f"gno.land/r/{DEPLOYER}/nft57",
        f"gno.land/r/{DEPLOYER}/nftmarket57",
        f"gno.land/r/{DEPLOYER}/nftoffers57",
        f"gno.land/r/{DEPLOYER}/nftgen1",
    ]
    print("\nturetilen adresler:")
    for p in paths:
        print(f"  {p.split('/')[-1]:<14} {pkg_addr(p)}")
