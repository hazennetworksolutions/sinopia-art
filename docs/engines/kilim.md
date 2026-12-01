# Kilim engine — integrator notes

*2026-11-04. Port of the prototype an internal Python prototype to Gno + a byte-identical TS twin.*

## Files
| Path | What |
|---|---|
| `realms/p/art/kilim/v1/kilim.gno` | Engine: Manifest, ValidateParams/ParseParams, Traits/TraitsOf, Render/SVG |
| `realms/p/art/kilim/v1/kilim_test.gno` | Golden vectors (23), floor helpers, Conformance, params accept/reject, allowlist + sizes (350 renders), trait/rarity distribution, collisions |
| `realms/p/art/kilim/v1/z0..z4_*_filetest.gno` | Gas pins (baseline, Register side, worst render, worst TokenURI side, Traits) |
| `realms/r/engines/kilim/` | Stateless adapter (sinopia4: author + `AuthorFeeBps` 100 in `config.gno`, engine/v2 methods, `Register`; the sinopia3 plan-B `RenderSeed`/`TraitsSeed` are gone) + Register/Claim/RenderWith test |
| `frontend/src/engines/kilim.ts`, `kilim.test.ts` | TS twin: `render(seedHex, params) -> {svg, traits}`, `kilimSvg`, `kilimTraitString`, `parseKilimParams`, `KILIM_PARAMS_SCHEMA` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v1`,
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/kilim`.

## Fingerprint
Sample render (SampleInput, params `""`): 4,638 B, sha256 `a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff`
(Madder & Indigo / Ladder / Star / Open Field / Faint / Mirrored / Loose / Rare).

## Changes vs the prototype (deliberate)
1. **Weaver's Flaw is now visible in every field.** Prototype: in Medallion the whole medallion took `seq2`
   (`i == flaw` was always true), and in Lattice/Banded the flaw did nothing. Now: Medallion = upper-right quadrant
   in the second sequence; Triple/Ladder = one medallion (unchanged); Lattice = one medallion right of centre in
   row `flaw-1` recoloured (every dye index moved one step along 1..5); Banded = one of the three middle bands
   recoloured the same way. The flaw draw is still exactly one draw (`n(3)` instead of `n(1)` for Lattice/Banded),
   so the rest of the stream is the prototype's.
2. **Compact encoding, same pixels.** The most frequent run colour becomes one background rect, every other run is a
   1-cell stroke on the row's centre line (`translate(0 .5)`), same-row runs continue with a relative `m`; the fringe
   path is defined once and drawn twice with `<use href="#f">`. Chrome renders the old and new SVG pixel-identically
   (checked). Median 16.1 KB -> 6.3 KB.
3. Rarity tier and params added (below). Cell centre of the fringe is `cell/2` (10 px on the Fine loom = prototype).

With these off (`legacy=True` in the Python reference) the reference equals the prototype byte for byte over 600 seeds.

## Python vs Go integer semantics
Python `//`/`%` floor; Go truncates. Only the Lattice field feeds negative operands; it uses `floorDiv`/`floorMod`
(Gno) and `Math.floor`/`((a%b)+b)%b` (TS). Everything else has non-negative operands and uses plain `/`/`%`
(`Math.trunc`). Proof: golden vectors come from the Python reference and pass in Gno and vitest; a Go transcription
matched Python on 1,504 cases and the TS twin matched on 2,200 more; swapping the floor helpers for truncation
breaks 118 of 454 cases, so the vectors are sensitive to it.

## Traits (8 types) and rarity
Dyes (8) · Field (Medallion/Triple/Lattice/Banded/Ladder) · Motif (Diamond/Hooked/Star/Comb/Eye) · Border
(Sawtooth/Running Diamonds/Stripes/Double/Open Field) · Abrash (None/Faint/Strong) · Symmetry (Mirrored/Weaver's
Flaw) · Fringe (Loose/Knotted/Bound) · Rarity. Score = sum of per-option scores of the *drawn* traits (a trait fixed
by params scores 0): Night Indigo/Steppe 1, Undyed 2, Sinopia Earth 3, Ladder 1, Eye 1, Double 1, Open Field 3,
Strong 1, Weaver's Flaw 2, Bound 1. Tiers: Mythic >= 7, Legendary >= 5, Rare >= 3, Uncommon >= 1, else Common.
10,000 seeds: Common 23.8 % / Uncommon 47.9 % / Rare 23.0 % / Legendary 4.7 % / Mythic 0.6 % (about 3 of 512).
Trait marginals match the table weights within 0.5 pt. 16 shared trait sets in 512 tokens.
Traits() is seven table draws + a score: it never renders.

## Params (Studio, no-code engine)
Schema (`kilim.ParamsSchema`, 495 B), property order = canonical order:
- `dyes`: enum `Seeded` + the 8 dye names (default `Seeded`)
- `field`: enum `Seeded`, Medallion, Triple, Lattice, Banded, Ladder (default `Seeded`)
- `loom`: enum `Fine` (37 x 55 cells, 20 px, 800 x 1260) / `Coarse` (27 x 41 cells, 26 px, 762 x 1226) (default Fine)
- `abrash`: boolean (default true; false = no dye-lot bands, Abrash "None")

`ValidateParams` accepts `""` and exactly `JSON.stringify` output in that order with no spaces, e.g.
`{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":true}` (= `DefaultParams`, renders identically to `""`).
Anything else (`{}`, spaces, other order, escaped `&`, missing/extra keys) is rejected; Render/Traits panic on
invalid params (core validates at CreateCollection). Params override traits *after* the draws, so a fixed-field
collection keeps every other trait of the seed.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| Default, 10,000 seeds (Go/Python) | 3,361 | 6,271 | 7,866 | **8,514** (SampleSeed(2341)) |
| Gno test, 350 renders through `engine.CheckSVG` | 3,710 | 6,232 | 7,693 | 7,891 |
| Coarse loom, 2,000 seeds x each field | 2,415 | ~4,200 | ~5,300 | 5,984 |
Manifest `MaxSVGBytes` = 16,384 (about 2x the measured max). All renders pass the real allowlist.

## Gas (gno v1.7.0 on the test VM, filetest `Gas:`; baseline z0 = 0.93M)
| What | Gas |
|---|---|
| Worst render alone (SampleSeed(2341), 8,514 B) | 376M |
| Worst TokenURI engine side (render + AssertSVG) | **763M** (target <= 1,000M; AssertSVG is ~387M of it, ~45k gas/byte) |
| Register engine side (ValidateParams("") + sample render + AssertSVG + Traits) | 496M |
| Traits() incl. canonical-JSON parse | 1.67M total, ~0.74M above baseline |

**Register estimate: ~0.51-0.53B** (engine side + ~11M core call + record write). This is over the 400M
gas-wanted in `deploy-onyx.sh:39` — use ~650M gas-wanted for Kilim's Register.
TokenURI p50 (6.3 KB) is roughly 550M; Coarse-loom collections are ~35 % cheaper.
Headroom on the worst seed is only ~1.3x against the 1B target, but 3.9x against the 3B query cap.

## Frontend wiring (not done; outside this task's files)
`localArt.ts` BUNDLED / `studio.ts` LOCAL_ENGINES: add `render: (seed) => kilimSvg(seed)` for `params === ""`.
Params-driven local rendering needs the `render(seed, params)` change in `localArt.ts` described in
`engine-constraints.md` §4 (the twin already takes params).

## Open issues
- Gas pins in `z*_filetest.gno` are exact: re-pin with `-update-golden-tests` if the gno build changes.
- Fringe `<use href>` (SVG2 plain href): fine in current browsers; very old renderers that only know `xlink:href`
  would drop the fringe (hypothesis, not tested in wallets).

## sinopia4 (engine/v2 re-issue, 2026-11-10, WP-E)
- `p/art/kilim/v1` imports `engine/v2`; render code byte-for-byte unchanged (only the import, `License: "CC-BY-NC-4.0"` and
  `Kind: engine.KindSVG` in `Manifest()`), fingerprint unchanged (golden tests, adapter `TestFingerprintReserved`,
  core's reserved table, TS twin).
- Adapter `r/engines/kilim`: seven engine/v2 methods (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`),
  `config.gno` (`author` = engine-author key, `AuthorFeeBps` 100), no plan-B reads; `Register(cur)` must be signed by the
  engine-author key (reserved fingerprint, I-14).
- Gas with `p/safe/v2` (test VM, runs `wpe-1`/`wpe-2`): z0 baseline 0.93M → 0.97M · z1 Register engine side 496.1M → **288.6M** · z2 worst raw render 376.0M → 376.1M · z3 worst TokenURI engine side 763.4M → **383.3M** · z4 Traits 1.67M → 1.70M.
- **Register (adapter, test VM): 300.7M** (`z1_register_gas_filetest` − `z0_baseline`); the sinopia3 numbers above are history.
