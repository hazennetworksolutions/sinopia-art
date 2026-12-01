# Onyx spike (design §5.5) — engine registry, sub-realm token, transfer veto

Throw-away realms that prove or disprove the three risky assumptions the
platform design rests on. Nothing here is product code; after the spike the
realms stay on Onyx as evidence and are never deployed to mainnet. The 2026-10-31 run is on chain
under the previous working name's namespace (exact paths in `../../docs/spike-results.md`); the sources
now name `…/sinopia/spike/…` and are not redeployed.

| Realm (`gno.land/r/g19dzk54hhsdc3gllpksuj6gu4a3e6fl8cr6rn4w/sinopia/spike/…`) | Question |
|---|---|
| `registry` | (a) Can a realm store an interface value from another realm and call it later? What can that foreign code do to the registry? |
| `engine` | (a) honest engine: zero-size `impl{}` registered from its own realm (selfreg pattern) |
| `evil` | (a) adversarial engine: write, mutator call, panic, loop, huge output, script, art change after registration |
| `privengine` | §5.5-5: is a `private = true` engine refused? |
| `subtoken` | (b) `grc721.NewToken(…, cur.Sub("c/1"))`, royalty to `roy/1` sub-address, sub-treasury spend · (c) Extension veto until reveal · §5.5-6 data-URI image in gnoweb |
| `mover` | (b)+(c) another realm moving an approved token through `RealmTeller` (market/v1's exact call) |

`registry.SharedBoard`, `registry.UnsafeBump` and `registry.RenderInTx` are
**deliberately unsafe probes**. Production `core` has no equivalent: it
returns no pointer into mutable state, exports no non-crossing mutator and
never calls engine code from a write path except the two exceptions of I-12.

## Status (2026-10-31)

Written against upstream source (Onyx `vm/qfile` for `p/nt/grc721/v0`,
`royalty/v0`; gno `v1.7.0-rc.1` stdlibs and `gno-interrealm-v2.md`), then
**run on gno v1.7.0 (e4c2e7d9fe0f)** with `gno test`:
`gno lint` clean, all tests pass. In-process (test-mode) results:

| Row | Test | Result on v1.7.0 |
|---|---|---|
| A1, A5 | `registry_test`, `z_evil_filetest` | PASS — foreign value stored and called; a panicking engine only aborts that read |
| A3 | `z_evil_filetest` | PASS — write through `SharedBoard()` from the foreign engine is refused |
| A4 | `z_evil_filetest` | PASS — the non-crossing `UnsafeBump()` **succeeds** from foreign code (the I-12 hazard is real) |
| A9 | ad-hoc test (removed) | private engine registration **aborts** with an unrecoverable VM panic at `registry.Register`'s return (realm finalization); `revive` cannot catch it, so no unit test can assert it — confirm the tx error text on Onyx |
| B1, B2, B3 | `subtoken_test` | PASS — `NewToken(…, cur.Sub("c/1"))` accepted, id keeps `#c/1`; royalty receiver = derived `roy/1`; sub-treasury spend via `banker(cur.Sub)` works |
| C1–C4 | `subtoken_test`, `mover_test` | PASS — mint allowed while locked, transfer/burn and RealmTeller move vetoed, both unlocked after reveal |

Not testable in-process (Onyx only): A6/A7 query gas cap, D1 gnoweb image,
the exact on-chain error texts, inert-policy parking.

## Acceptance criteria

Each row is PASS only if the observed result equals the expected one.
"→ plan" says what the design does if the row fails.

| # | Check | Expected | → if it fails |
|---|---|---|---|
| A1 | `engine.Register` tx | succeeds; `registry.IsRegistered(".../spike/engine")` = `true`; `RenderWith(…,"x")` = SVG containing `x`; `VerifyFingerprint` = `true` | plan B (§5.6): core stores engineID + fingerprint only, renders off-core |
| A2 | `evil.Register` tx | succeeds (evil behaves for the sample seed) | — |
| A3 | qeval `RenderWith(evil,"write")` and tx `RenderInTx(evil,"write")` | both fail with a readonly/"cannot modify" style error; `BoardCount()` stays `0` | **stop**: borrow rule #1 does not isolate engines; plan B |
| A4 | tx `RenderInTx(evil,"bump")` | succeeds and `Bumps()` becomes `1` (non-crossing exports are writable by foreign code) | if refused: I-12 still holds, the rule is just stricter than documented |
| A5 | qeval `RenderWith(evil,"panic")` | query error; `IsRegistered(evil)` still `true`; `RenderWith(engine,"x")` still works | — |
| A6 | qeval `RenderWith(evil,"loop")` | out-of-gas error within seconds; node keeps serving | record the qeval gas cap (S-4) |
| A7 | qeval `RenderWith(evil,"huge")` | record: 1 MiB answer or gas error (feeds `MaxSVGBytes`, S-4) | lower `engine.MaxSVGBytes` |
| A8 | tx `evil.Mutate`, then qeval `VerifyFingerprint(evil)` | `false` (art changed after registration is detectable) | — |
| A9 | `privengine.Register` tx | **fails** (private realm data cannot be retained by registry); `IsRegistered(privengine)` = `false` | if it succeeds: aggregator must flag engines whose `vm/qpkgmeta_json` says `private`, and core review policy must refuse them |
| B1 | `subtoken.Create` tx | succeeds; `TokenID()` starts with `gno.land/r/…/spike/subtoken#c/1.SPK.` | core uses `NewToken(…, cur)` (host identity); ids stay unique via seqid |
| B2 | `RoyaltyInfo("1",10000)` | `(RoyaltyAddress(), 500, nil)`; `RoyaltyAddress()` = `chain.DerivePkgSubAddr(subtoken, "roy/1")` | — |
| B3 | send 1000ugnot to `RoyaltyAddress()`, then `Sweep(<addr>)` tx | `Sweep` returns `1000`; `<addr>` +1000ugnot; `RoyaltyBalance()` = `0` | royalty receiver = first royalty payee directly; no `DistributeRoyalties` |
| C1 | `Mint` tx while locked | succeeds | — |
| C2 | `Transfer` / `Burn` while locked | fail with `spike-lock: … locked until reveal` | **stop**: reveal lock impossible via Extension → design §4 change |
| C3 | `Approve(tid, mover)`, then `mover.Move` while locked | fails with the lock message | same as C2 |
| C4 | `Reveal`, then `Transfer` and `mover.Move` (approved) | both succeed; `Moves()` counts both | — |
| D1 | open gnoweb `…/spike/subtoken` | the green square renders | gallery links to `reader.Art` qeval and the site instead of inline images (S-7) |

## Commands (Onyx, `maketx call` only — `maketx run` is restricted)

```sh
NS=g19dzk54hhsdc3gllpksuj6gu4a3e6fl8cr6rn4w
R=gno.land/r/$NS/sinopia/spike
RPC=https://gnoland-onyx-rpc.hazennetworksolutions.com:443
KEY=<gnokey key name that controls $NS>
TX="-gas-fee 1000000ugnot -gas-wanted 30000000 -broadcast -chainid onyx-1 -remote $RPC"
Q="-remote $RPC"

# Deploy copies without test files (they would be stored and charged, RA L-10).
stage() { d=$(mktemp -d); rsync -a --exclude '*_test.gno' --exclude 'filetests' "spike/$1/" "$d/"; echo "$d"; }

# 1. addpkg, in this order; the policy is inert, so after EACH one wait until
#    the path leaves the park list before deploying a package that imports it.
for p in registry engine evil privengine subtoken mover; do
  gnokey maketx addpkg -pkgpath $R/$p -pkgdir "$(stage $p)" -max-deposit 20000000ugnot $TX $KEY
  gnokey query vm/qinertpaths -data "$R/$p" $Q   # repeat until empty
done

# 2. (a) engine registry
gnokey maketx call -pkgpath $R/engine -func Register $TX $KEY                         # A1
gnokey query vm/qeval -data "$R/registry.IsRegistered(\"$R/engine\")" $Q
gnokey query vm/qeval -data "$R/registry.RenderWith(\"$R/engine\", \"x\")" $Q
gnokey query vm/qeval -data "$R/registry.VerifyFingerprint(\"$R/engine\")" $Q
gnokey maketx call -pkgpath $R/evil -func Register $TX $KEY                           # A2
gnokey query vm/qeval -data "$R/registry.RenderWith(\"$R/evil\", \"write\")" $Q        # A3 (expect error)
gnokey maketx call -pkgpath $R/registry -func RenderInTx -args "$R/evil" -args write $TX $KEY   # A3 (expect fail)
gnokey query vm/qeval -data "$R/registry.BoardCount()" $Q                              # A3 (expect 0)
gnokey maketx call -pkgpath $R/registry -func RenderInTx -args "$R/evil" -args bump $TX $KEY    # A4
gnokey query vm/qeval -data "$R/registry.Bumps()" $Q                                   # A4 (expect 1)
gnokey query vm/qeval -data "$R/registry.RenderWith(\"$R/evil\", \"panic\")" $Q        # A5
gnokey query vm/qeval -data "$R/registry.IsRegistered(\"$R/evil\")" $Q
time gnokey query vm/qeval -data "$R/registry.RenderWith(\"$R/evil\", \"loop\")" $Q    # A6
gnokey query vm/qeval -data "$R/registry.RenderWith(\"$R/evil\", \"huge\")" $Q | wc -c # A7
gnokey maketx call -pkgpath $R/evil -func Mutate $TX $KEY                             # A8
gnokey query vm/qeval -data "$R/registry.VerifyFingerprint(\"$R/evil\")" $Q            # A8 (expect false)
gnokey maketx call -pkgpath $R/privengine -func Register $TX $KEY                     # A9 (expect fail)
gnokey query vm/qeval -data "$R/registry.IsRegistered(\"$R/privengine\")" $Q

# 3. (b) sub-realm token and sub-treasury
gnokey maketx call -pkgpath $R/subtoken -func Create $TX $KEY                         # B1
gnokey query vm/qeval -data "$R/subtoken.TokenID()" $Q
gnokey query vm/qeval -data "$R/subtoken.RoyaltyAddress()" $Q                          # -> <ROY>
gnokey maketx send -to <ROY> -send 1000ugnot $TX $KEY                                  # B3
gnokey query vm/qeval -data "$R/subtoken.RoyaltyBalance()" $Q                          # 1000
gnokey maketx call -pkgpath $R/subtoken -func Sweep -args <YOUR_ADDR> $TX $KEY        # B3
gnokey query vm/qeval -data "$R/subtoken.RoyaltyBalance()" $Q                          # 0

# 4. (c) veto until reveal (tid 1 and 2 belong to $KEY after two mints)
gnokey maketx call -pkgpath $R/subtoken -func Mint $TX $KEY                           # C1 -> "1"
gnokey maketx call -pkgpath $R/subtoken -func Mint $TX $KEY                           #    -> "2"
gnokey query vm/qeval -data "$R/subtoken.RoyaltyInfo(\"1\", 10000)" $Q                 # B2
gnokey maketx call -pkgpath $R/subtoken -func Transfer -args 1 -args <OTHER_ADDR> $TX $KEY   # C2 (expect fail)
gnokey maketx call -pkgpath $R/subtoken -func Burn -args 1 $TX $KEY                         # C2 (expect fail)
# <MOVER_ADDR> = g10tvy28wf48j4s65md3lrrckdhvefvc5mms49gn (pkgaddr.py, self-checked)
gnokey maketx call -pkgpath $R/subtoken -func Approve -args 2 -args <MOVER_ADDR> $TX $KEY    # C3
gnokey maketx call -pkgpath $R/mover -func Move -args 2 -args <YOUR_ADDR> -args <OTHER_ADDR> $TX $KEY  # C3 (expect fail)
gnokey maketx call -pkgpath $R/subtoken -func Reveal $TX $KEY                         # C4
gnokey maketx call -pkgpath $R/subtoken -func Transfer -args 1 -args <OTHER_ADDR> $TX $KEY   # C4
gnokey maketx call -pkgpath $R/mover -func Move -args 2 -args <YOUR_ADDR> -args <OTHER_ADDR> $TX $KEY  # C4
gnokey query vm/qeval -data "$R/subtoken.Moves()" $Q                                   # 2

# 5. gnoweb image (D1): https://onyx.testnets.gno.land/r/$NS/sinopia/spike/subtoken
```

The mover address is `chain.PackageAddress("$R/mover")`; derive it offline
with `scripts/pkgaddr.py` (self-checked against live addresses) —
there is no MsgRun to ask the chain (RA H-5).

Record every observed result (tx hash, error text, gas used) in
`../../docs/spike-results.md` and decide §5 primary vs §5.6 plan B from rows
A1/A3, B1, C2.

## Local / server tests

```sh
cd platform/realms && gno test ./spike/...
```

`registry/filetests/z_evil_filetest.gno` plays the evil engine from a foreign
realm path and asserts A3–A5 in-process. Note: `revive()` does not roll back
state in test mode and grc721 runs hooks after the ledger write, so the unit
tests use a fresh token for every vetoed move.
