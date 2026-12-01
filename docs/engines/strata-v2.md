# Strata v2 · "Derin Zaman" — engine notes

*2026-11-11. Port of the art-direction prototype "Strata v2 · Derin Zaman" (internal art-direction gallery)
to a frozen Gno art package, a stateless engine/v2 adapter and a byte-identical TS twin. Strata v1 (`p/art/strata/v1`,
`r/engines/strata`) is untouched.*

## Files
| Path | What |
|---|---|
| `realms/p/art/strata/v2/strata.gno` | Engine: Manifest, ValidateParams/ParseParams, Traits/TraitsOf, Render/SVG, SectionNumber |
| `realms/p/art/strata/v2/strata_test.gno` | 39 golden vectors, fingerprint, conformance, params, tables, token number, visible-layer checks, allowlist + sizes (47 renders), trait/rarity distribution |
| `realms/p/art/strata/v2/z0..z5_*_filetest.gno` | Gas pins: baseline, Register side, worst raw render, worst TokenURI side, Traits with params, worst params TokenURI side |
| `realms/r/engines/stratav2/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100), engine/v2 methods, `Register`; tests: conformance, static engine, fingerprint, Register/Claim/RenderWith/RenderWithInput/EngineTraits, gas z0/z1 |
| `frontend/src/engines/stratav2.ts`, `stratav2.test.ts` | TS twin: `render(seed, params, tokenId)`, `strataV2Svg`, `strataV2TraitList`, `strataV2TraitString`, `strataV2Traits`, `parseStrataV2Params`, `validateStrataV2Params`, `STRATAV2_PARAMS_SCHEMA`, `STRATAV2_DEFAULT_PARAMS`, `sectionNumber` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2` (package `strata`),
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/stratav2` (package `stratav2`).

## What it draws
- Sheet 640 × 800 on paper `#f3eee4`; section box (16,16)–(496,784), drawn in local coordinates (480 × 768) under a
  clip; the column panel on the right (x 498–636).
- Streams: FNV-1a + splitmix64 exactly as v1 (`seed+"|traits"`, `seed+"|art"`); the v1 quarter-wave sine table
  (256 steps, ×1024). Integer maths only; every division truncates toward zero in both ports.
- Traits stream draw order (the contract): era, folding, faults, intrusion, unconformity (`intn(100) < 28`), fossil,
  event, surface. Params pin era/folding/surface after all draws.
- Art stream order (the contract, mirrored line by line in both ports): bed count (10–14), rock of each bed (event
  overrides: Aquifer bed 3 sandstone; Karst bed 5 limestone; Oil Trap bed 4 shale cap + bed 5 sandstone reservoir),
  bed thicknesses (coal 10–16, others 30–70), formation names (2 draws each), surface base and its two sine terms,
  unconformity index, ages (+ hiatus 60–200 Ma below the unconformity), fold wavelength/phases/tilt, unconformity
  tilt, faults (x, slope, throw, sign), anticline x (Oil Trap), two filter seeds, sun, 14 ridge heights, volcano
  index (Volcanic Arc); then intrusions, fossils, the event, trees.
- Beds: boundary depths are the cumulative thicknesses fitted between the surface and the box bottom, so every named
  formation is visible. Each boundary = depth + fold term (amplitude grows with depth) + a ¼-amplitude short-wave term
  + tilt; below an unconformity a stronger fold plus a tilt, truncated by a wavy erosion surface. Oil Trap adds a
  smooth anticline (raised cosine) that drapes the beds above it. Faults are lines `x = x0 + slope·(y−300)/100`; the
  block right of each fault is thrown by ±16–46 px and every boundary steps along the fault plane. Boundaries stay
  below the land surface (eroded beds pinch out). Each bed is one closed path (`<path id="Lk">` in defs) used twice:
  rock colour with a darker contact stroke, then its texture pattern; one `feDisplacementMap` roughens all edges,
  a fine-grain filter textures the rock.
- Column: bar heights ∝ bed thickness, bar width by rock resistance (limestone 30, conglomerate 28, sandstone 26,
  tuff 22, marl 20, evaporite 18, shale 16, coal 12), leader lines to evenly spaced labels "Name / Age Ma · Rock",
  a wavy unconformity mark, fossil glyphs in the bed where they were placed, event marks left of the bar (aquifer
  wave, cave, oil drop, gold diamond, impact line + "Ir"). Header: "Section <n>", era, "<n> formations · a–b Ma";
  footer: 100 m scale bar and "Derin Zaman".
- Fossils use `<symbol>` with `stroke="currentColor"`; each `<use>` sets `color` to a contrast of its host bed
  (darker on light rock, lighter on dark), so fossils read on every palette.
- Text: Georgia/serif (system font; renders slightly differently per OS). `<title>Strata · Section n</title>` and a
  one-line `<desc>` (era, formation count, top and bottom formation with ages, event).

Changes vs the prototype (deliberate): uint64 splitmix64 streams instead of mulberry32; integer-only maths; bed
thicknesses fitted to the box (no formation hidden below the frame); boundaries clamped below the land surface;
fault steps follow the fault plane (the prototype's vertical steps drifted off the fault line); a real erosion surface
for the unconformity; the column has true thicknesses, a weathering profile, leader lines, fossil and event marks;
a smooth draping anticline and a flat oil-water contact for the Oil Trap; a vaulted cave with dripstones and a pool;
pale quartz veins for Vein Swarm; distant ridges and a volcano; plate frame, depth ticks and title block; English
trait and column text (formation names stay Turkish place-name style); 10 traits merged to 8 (Faults + Unconformity →
Tectonics; formation count only in the picture and `<desc>`).

## Traits (8 types, static `TraitTypes`)
| Type | Values (weight %, rarity score in brackets) |
|---|---|
| Era | Red Beds 22 · Chalk Sea 18 · Volcanic Arc 14 · Coal Age 14 · Desert Dunes 14 · Ice Age 10 (+1) · Lapis Vein 6 (+4) — weights sum to 98 as in the prototype |
| Event | None 64 · Aquifer 9 (+3) · Karst Cave 9 (+3) · Oil Trap 6 (+3) · Gold Vein 6 (+3) · Impact Boundary 6 (+3) |
| Fossil | None 34 · Ammonite 20 · Fish 14 · Leaf 14 · Sea Urchin 12 · Fossil Bed 6 (+2) |
| Intrusion | None 46 · Dike 24 · Sill 16 · Dike & Sill 10 (+1) · Vein Swarm 4 (+3) |
| Folding | Flat 22 · Gentle 34 · Folded 30 · Contorted 14 (+1) |
| Tectonics | faults 0/1/2 (30/44/26 %, two faults +1) × unconformity 28 % (+1): Undisturbed · One Fault · Two Faults · Unconformity · Unconformity + One Fault · Unconformity + Two Faults |
| Surface | Meadow 40 · Forest 26 · Bare Rock 22 · Snow 12 |
| Rarity | Common < 2 ≤ Uncommon < 4 ≤ Rare < 6 ≤ Legendary < 8 ≤ Mythic |

Score: sum of the bracketed values of drawn traits; a trait pinned by params scores 0. 10,000 default seeds: Common
42.7 % / Uncommon 27.1 % / Rare 23.5 % / Legendary 4.9 % / Mythic 1.9 %; events None 64.4 / Aquifer 8.5 / Karst 9.1 /
Oil 5.3 / Gold 6.1 / Impact 6.6 %. Over SampleSeed(0..999): 442 / 275 / 220 / 38 / 25 (pinned in both test suites);
13 shared trait sets in 512 (the pictures still differ: geometry, names and ages are continuous). Every trait value
≤ 25 bytes. `Traits()` never renders: 1.9M gas with params parsing (z4).

## Params (Studio)
Schema (`strata.ParamsSchema`), property order = canonical order:
- `era`: `Seeded` + the 7 eras
- `folding`: `Seeded` + Flat, Gentle, Folded, Contorted
- `surface`: `Seeded` + Meadow, Forest, Bare Rock, Snow

`ValidateParams` accepts `""` and exactly `JSON.stringify` of the values in that order, e.g.
`{"era":"Lapis Vein","folding":"Contorted","surface":"Snow"}`; `DefaultParams`
(`{"era":"Seeded","folding":"Seeded","surface":"Seeded"}`) renders like `""`. Spaces, other order, extra keys or
`\u` escapes are rejected; Render/Traits panic on invalid params (`stratav2: params ...`).

## Inputs used
`Seed`, `Params`, `TokenID` (the column title). `SectionNumber(TokenID)` = the decimal TokenID mod 1,000,000;
anything but ASCII digits (or `""`) is 0. Not living: heights and moves are never read (`engine.Conformance` checks
it). Core passes the token id on `TokenURI`/`TokenMetadata`; `RenderWith`/`RenderWithInput` and the fingerprint use
`TokenID "0"` ("Section 0"). Traits never read `TokenID`; the token number changes only the two "Section n" strings.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| TS twin, 10,000 default seeds (TokenID 10000) | 8,945 | 12,006 | 15,325 | **16,677** (SampleSeed(9101)) |
| TS twin, 8,000 params renders (Lapis / Volcanic / Desert × Contorted × Forest, Coal × Folded; TokenID 999999) | | 11,928–12,451 | 15,463–16,028 | **16,755** (SampleSeed(1741), Desert Dunes / Contorted / Forest) |
| Gno test, 47 renders through `engine.CheckSVG` | 9,534 | 12,161 | 15,107 | 15,107 |
| TS allowlist twin (`assertSvg.ts`): the 18,000 renders above + 1,200 in vitest | | | | 0 failures |

`MaxSVGBytes` = 28,672 (1.7× the measured max, within the 28 KB budget). Sample (fingerprint) render 13,214 B.

## Gas (gno v1.7.0, `gno-eng-strata`, filetest `Gas:`; runs `eng-strata-3`/`-4`)
| What | Gas |
|---|---|
| z0 baseline (package load + trivial call) | 1.14M |
| z2 worst raw render (SampleSeed(9101), 16,677 B) | 159.9M |
| z3 worst default TokenURI engine side (render + `CheckSVG`) | 202.9M |
| **z5 worst params TokenURI engine side** (SampleSeed(1741), 16,755 B) | **211.9M** (target ≤ 1,000M) |
| z1 Register engine side (ValidateParams + sample render + CheckSVG + Traits) | 164.0M |
| z4 one `Traits` call with params | 1.9M |
| **Register through the adapter** (`z1_register_gas_filetest` − `z0_baseline`: 179,266,049 − 562,128) | **178.7M** (target ≤ 350M) |

Hypothesis for chain gas: add tx overhead and package loading, ~+25–30M per Register as measured for the v1 engines
(README "sinopia4"), so gas-wanted ~250M for Register. The v1 engine's worst TokenURI was ≈1.08B; v2 is ~5× cheaper
at similar bytes (one path per bed reused through `<use>`, no per-fault-block re-rendering, safe/v2's cheaper check).

## Golden vectors
39 vectors in `realms/p/art/strata/v2/strata_test.gno` (`golden`) = `frontend/src/engines/stratav2.test.ts`
(`GOLDEN`): SampleInput (+ canonical defaults), SampleSeed(0..15) with TokenID i+1, the largest default seed, the
largest params render, one seed per event (Aquifer, Karst Cave, Gold Vein, Impact Boundary; Oil Trap is SampleSeed(1)
and (2)), Fossil Bed, Vein Swarm, a Lapis Mythic with unconformity and two faults, empty and non-hex seeds, TokenID
edge cases (999999, 1000000 → 0, `c/7`, `""`, `0042`), and five params combinations. They passed in Gno (run
`eng-strata-4`) and vitest; an independent Go transliteration of `strata.gno` matched the TS twin byte for byte on
3,000 renders (default and four params sets, hex and non-hex seeds, TokenIDs up to 1,000,002).

## Fingerprint
`sha256(Render(SampleInput()))` = **`93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41`** (13,214 B;
Chalk Sea / no event / Fish / Vein Swarm / Contorted / One Fault / Meadow / Rare). Printed by `TestFingerprint` in
both the art package and the adapter; the adapter test pins it.

## Open points
- Text uses system fonts (Georgia, serif fallback); label widths vary slightly per OS. Long formation names fit the
  90 px label lane at 9.5 px (the longest, e.g. "Dikmenyayla", ~60 px in Georgia).
- `color` + `currentColor` on fossil symbols: standard SVG, rendered by Chromium, WebKit, Firefox and librsvg
  (checked with librsvg via sharp). A viewer that ignores `color` would draw fossils black (hypothesis).
- Filters (displacement, grain) are computed by the viewer; pixels may differ across browsers, bytes never do.
- Gas pins are exact; re-pin with `-update-golden-tests` if the gno build changes.
- Core's own suite was not run in `gno-eng-strata`: the repo's `r/engines/upload` tests import `market/v1` and sibling
  packages that are stale in this tree. Core was synced from the repo (lint clean) so the adapter compiles; core is
  not changed by this work.

## Integration
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is outside this task's files; the integration step adds it.
1. **Fingerprint reservation** (`realms/r/core/config.gno` `reservedFingerprints`): name `stratav2`, fingerprint
   `93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41`, author = `platformAuthor` (the adapter's
   `author`, `// stage:engineAuthor`). Reserve before the p/ package is public.
2. **staticDeniedRealms**: add `engines/stratav2` (payee deny set, like the other adapters).
3. **Policy**: `closed` (signature engine) in `deploy/realms/<chain>.json` `engines.stratav2.policy`.
4. **Deploy wave**: addpkg `p/…/sinopia/art/strata/v2`, then `r/…/engines/stratav2`, then `Register` signed by the
   engine-author key (gas-wanted ~250M; test VM 178.7M), then `ClaimEngine`. No core API change needed.
5. **Frontend registry** (`frontend/src/engines/bundled.ts` `ENGINE_TWINS`, key `platformEngineId("stratav2")`):
   `paramsSchema: STRATAV2_PARAMS_SCHEMA`, `validateParams: validateStrataV2Params`,
   `render: (seed, params) => strataV2Svg(seed, params, tokenId)`, `traits: (seed, params) => strataV2TraitList(seed, params)`.
   **The art depends on TokenID** (the "Section n" title), the same need as Kilim v2: pass the token id for token
   art (Studio/RenderWith use `"0"`), and `twin-check.mjs` / `e2e-onyx.sh engine stratav2` must pass it too.
   Fingerprint row in `bundled.test.ts` and `docs/engines/README.md` (MaxSVGBytes 28,672, Register 178.7M test VM,
   fee 1 %).
