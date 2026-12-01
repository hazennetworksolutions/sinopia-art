# Rubrica engine: integrator notes

*2026-11-04. Port of the prototype an internal Python prototype to Gno v1.7.0 plus a
byte-identical TypeScript twin. Measured on the test VM (gno test + filetests) and locally (node / vitest).
Anything not measured is marked **hypothesis**.*

## Files
| Path | What |
|---|---|
| `realms/p/art/rubrica/v1/rubrica.gno` | art package: `Manifest`, `ValidateParams`, `ParseParams`, `Traits`, `Render`, `SVG(seed, params)`, `TraitsOf`, `TraitString` |
| `realms/p/art/rubrica/v1/rubrica_test.gno` | golden vectors, conformance, determinism, params accept/reject, allowlist + size, trait/art consistency, distribution |
| `realms/p/art/rubrica/v1/z0..z5_*_filetest.gno` | gas measurements, pinned with `// Gas:` (z5 = Genesis calibration) |
| `realms/r/engines/rubrica/` | stateless adapter (sinopia4: author + `AuthorFeeBps` 100 in `config.gno`, engine/v2 methods, `Register`; the sinopia3 plan-B `RenderSeed`/`TraitsSeed` are gone) + register/claim/RenderWith test |
| `frontend/src/engines/rubrica.ts` | TS twin: `render(seedHex, params) -> {svg, traits}`, `rubricaTraitString`, `validateParams`, `RUBRICA_PARAMS_SCHEMA` |
| `frontend/src/engines/rubrica.test.ts` | the same 23 golden vectors + Studio schema round-trip |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v1` and
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/rubrica`.

## Manifest
Name `Rubrica`, version `1.0.0`, license `CC-BY-NC-4.0` (sinopia4; `TBD` on sinopia3), `Living=false`, `MaxSVGBytes=28672` (measured max 19,853 B under any
params; ~1.45x margin), FeeBps 100 and Author set by the adapter. Sample fingerprint input: `engine.SampleInput()`
renders a Glossed page, 17,249 B, sha256 `5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04`.

## Traits (9 types: 8 traits + rarity; `Traits()` never renders)
Script (Uncial 26 / Lapidary 22 / Cursive 22 / Runic 18 / Hanging 12) · Layout (Single Column 30 / Two Columns 26 /
Stele 16 / Scroll 16 / Glossed 12) · Hand (Fine / Book / Display) · Rubrication (None / Initials / Rubrics / Full) ·
Vellum (Calfskin / Goatskin / Rag Paper / Purple 6%, shown as `Stone` on a stele) · Ink (Iron Gall / Carbon / Sepia /
Lapis 8%, `Chrysography` on Purple, `Incised` on a stele) · Damage (None / Wormholes / Water Stain / Torn Corner) ·
Alphabet (9-16) · Rarity.

Rarity is computed, never drawn: score = Runic 1, Hanging 2, Stele 1, Scroll 1, Glossed 2, Full 1, Purple 4, Lapis 2,
Wormholes 1, Water Stain 1, Torn Corner 2, Alphabet 16 +1. Tiers: Mythic >= 7, Legendary >= 5, Rare >= 3,
Uncommon 2, Common 0-1. Measured over 1000 `SampleSeed`s in Gno: **Common 43.4% / Uncommon 26.6% / Rare 21.0% /
Legendary 7.4% / Mythic 1.6%** (10,000-seed TS sim: 43 / 26.5 / 23.4 / 5.9 / 1.4). 3 shared trait sets in a 128 drop.

Changes against the prototype (all deliberate):
- `Alphabet` is drawn in the trait stream (it was in the art stream, which would have made `Traits()` render).
- `Ruling` is still drawn in the trait stream and drawn on the page, but not emitted (8-trait limit).
- Traits always match what is drawn: on a stele, Initials -> None and Full -> Rubrics; Torn Corner on a stele or scroll
  -> None; a stele also drops the Purple palette.
- Size work: red first lines are grouped in one translated `<g>` (not x+y+stroke per glyph); the stele's light edge
  reuses the text body with `<use href="#t">` instead of repeating it; the unused torn-edge `jag` draws are gone.
- Glyph budget per page 560 (Glossed 440), shared evenly over the blocks, so the last gloss blocks are no longer empty.

## Params (no-code engine)
`""` = showcase look. Schema (integer/enum/bool subset, in this key order):
`script` enum Any/Uncial/Lapidary/Cursive/Runic/Hanging · `layout` enum Any/Single Column/Two Columns/Stele/Scroll/
Glossed · `vellum` enum Any/Calfskin/Goatskin/Rag Paper/Purple · `damage` boolean (default true).
`ValidateParams` accepts `""` and exactly Studio's `JSON.stringify` form, e.g.
`{"script":"Any","layout":"Any","vellum":"Any","damage":true}`; anything else (other order, spaces, `{}`, unknown
keys/values) is refused. The canonical defaults render byte-identical to `""` (tested both sides). Every seeded draw
happens whatever the params, so a forced value only replaces its own trait; Hand and Alphabet always come from the
seed. Rarity is computed from the final traits, so a collection that forces e.g. Glossed shifts its tiers upward.

## Size (bytes)
| Set | min | p50 | p99 | max |
|---|---|---|---|---|
| Gno, 300 SampleSeeds, `""` | 3,846 | 9,088 | 18,973 | 19,240 |
| TS, 1000 SampleSeeds, `""` | 3,846 | 9,150 | 18,830 | 19,308 |
| TS, 1000 seeds, forced Cursive + Two Columns (worst set) | 5,867 | 10,537 | 19,283 | 19,853 |
| TS, 1000 seeds, forced Glossed | 12,243 | 15,961 | 18,982 | 19,366 |

All Gno outputs tested pass `engine.CheckSVG` (300 default seeds + 5 forced sets x 16 seeds + conformance).

## Gas (filetests, the test VM, gno v1.7.0)
| Filetest | Gas | Net of baseline |
|---|---|---|
| z0 baseline (load packages, Manifest) | 0.96M | — |
| z1 Register work: sample Render + CheckSVG + Traits (17,249 B) | 584.6M | 583.6M |
| z2 worst default render only (SampleSeed 849, 19,308 B) | 84.3M | 83.3M |
| z3 worst render + CheckSVG (SampleSeed 690, forced Cursive/Two Columns, 19,853 B) | 730.6M | 729.6M |
| z4 100 x Traits | 59.1M | **~0.58M per token** |
| z5 Genesis z1 equivalent (calibration) | 130.8M | — (on-chain Register 155M) |

Reading: rendering is cheap (~4.4k gas/byte); core's allowlist check `safe.AssertSVG` costs ~32k gas/byte and dominates
every read. **Estimated on-chain Register ~610-700M** (hypothesis: z1 plus Genesis's on-chain overhead, additive vs
proportional to z5). `deploy-onyx.sh`'s 400M gas-wanted for Register is **not enough: use ~850M** for this engine.
Worst TokenURI/RenderWith ~0.75-0.8B (hypothesis: z3 plus core's base64 and lookup), under the 1B target and 3B query cap.
TraitCounts at 500 tokens ~290M engine-side.

## Integration still to do (not my files)
1. `localArt.ts` `BUNDLED` and `studio.ts` `LOCAL_ENGINES`: add `render`/`rubricaSvg` keyed by the adapter path.
   `BundledEngine.render(seed)` has no params argument and trust requires `params === ""` (engine-constraints §4); the
   twin already takes `(seed, params)`.
2. `deploy-onyx.sh` `PKGS`: add the p/ and r/ packages; Register gas-wanted ~850M; publish p/ + adapter + Register in
   one tx (code review L3 squatting), then `ClaimEngine` from the author key.
3. Size knobs if gas must drop: `GlyphBudget`/`GlossBudget` (24 B and ~0.8M gas per placed glyph incl. AssertSVG).
   Lowering them changes outputs, so it must happen before deploy and the golden vectors must be regenerated.

## sinopia4 (engine/v2 re-issue, 2026-11-10, WP-E)
- `p/art/rubrica/v1` imports `engine/v2`; render code byte-for-byte unchanged (only the import, `License: "CC-BY-NC-4.0"` and
  `Kind: engine.KindSVG` in `Manifest()`), fingerprint unchanged (golden tests, adapter `TestFingerprintReserved`,
  core's reserved table, TS twin).
- Adapter `r/engines/rubrica`: seven engine/v2 methods (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`),
  `config.gno` (`author` = engine-author key, `AuthorFeeBps` 100), no plan-B reads; `Register(cur)` must be signed by the
  engine-author key (reserved fingerprint, I-14).
- Gas with `p/safe/v2` (test VM, runs `wpe-1`/`wpe-2`): z0 0.96M → 1.00M · z1 Register engine side 584.6M → **122.9M** · z2 worst raw render 84.3M → 84.3M · z3 worst TokenURI engine side 730.6M → **153.0M** · z4 100× Traits 59.1M → 59.1M · z5 Genesis calibration 130.8M → 53.3M.
- **Register (adapter, test VM): 135.4M** (`z1_register_gas_filetest` − `z0_baseline`); the sinopia3 numbers above are history.
