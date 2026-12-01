# Rubrica v2 · "Living Language": engine notes

*2026-11-11. Port of the gallery prototype "Rubrica v2 · Living Language" (internal art-direction gallery) to a
frozen Gno art package, a stateless engine/v2 adapter and a byte-identical TypeScript twin. Measured on the test VM
(tree `gno-eng-rubricav2`) (gno v1.7.0, run `eng-rubricav2-9`, all green) and locally (vitest, a Go build of
the Gno source). Anything not measured is marked **hypothesis**.*

## Files
| Path | What |
|---|---|
| `realms/p/art/rubrica/v2/rubrica.gno` | art package: `Manifest`, `ValidateParams`, `ParseParams`, `Traits`, `Render`, `SVG(seed, params, tokenID)`, `TraitsOf`, `TraitString`, `RomanFolio`, `FolioNumber` |
| `realms/p/art/rubrica/v2/rubrica_test.gno` | 40 golden vectors, fingerprint, conformance, determinism, params accept/reject (240 valid combos), defaults = canonical, overrides, folio, allowlist + size (300 default + 5 forced sets x 16), traits drawn = traits listed (120 seeds), rarity distribution |
| `realms/p/art/rubrica/v2/z0..z4_*_filetest.gno` | gas pins (baseline, Register side, worst render, worst render + CheckSVG, 100 x Traits) |
| `realms/r/engines/rubricav2/` | stateless adapter: `config.gno` (`author` with `// stage:engineAuthor`, `AuthorFeeBps` 100), seven engine/v2 methods, `Register`; test (conformance, static trait types, fingerprint, author-only Register, Claim, policy closed, RenderWith/EngineTraits); gas filetests z0 baseline, z1 Register, z2 worst RenderWith |
| `frontend/src/engines/rubricav2.ts` | TS twin: `render(seedHex, params, tokenId) -> {svg, traits}`, `rubricaV2Svg`, `rubricaV2Traits`, `rubricaV2TraitList`, `rubricaV2TraitString`, `parseRubricaV2Params`, `validateRubricaV2Params`, `RUBRICAV2_PARAMS_SCHEMA`, `RUBRICAV2_TRAIT_TYPES`, `RUBRICAV2_DEFAULT_PARAMS`, `romanFolio`, `folioNumber` |
| `frontend/src/engines/rubricav2.test.ts` | the same 40 golden vectors, fingerprint, Studio schema round-trip, params, folio, allowlist (`assertSvg`) + size over 1,450 renders |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v2` and
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/rubricav2`. v1 (`art/rubrica/v1`,
`engines/rubrica`) is untouched.

## Manifest
Name `Rubrica v2 · Living Language` (contains U+00B7), version `2.0.0`, licence `CC-BY-NC-4.0`, `Kind` svg,
`Living=false`, `MaxSVGBytes` 28,672, author and `FeeBps` 100 set by the adapter. Intended access policy: **closed**
(signature engine).

**Chain inputs used:** `Seed`, `Params` and `TokenID` (the folio number). Not living: `MintHeight`, `LastMoveHeight`,
`Moves`, `Height` are never read (Conformance checks it). `TokenID` "1".."99999" is written as the folio; anything else
("0" on `RenderWith`/Studio/the fingerprint, "", junk, > 99999) draws a folio 1..240 from the seed, so previews still
vary. Only the folio text depends on `TokenID` (tested: f. xiij → f. xiv is the only byte change).

## Traits (8 types; `Traits()` never renders)
| Type | Values (weight %) | Score |
|---|---|---|
| Hand | Angular 26 · Round 24 · Hooked 18 · Dotted 16 · Slanted 16 | 0 |
| Layout | Single Column 40 · Two Columns 36 · Glossed 24 | Glossed 2 |
| Decoration | Plain 20 · Rubricated 28 · Lombards 22 · Gilded 16 · Vine Border 9 · Full Illumination 5 | Gilded 1, Vine 2, Full 4 |
| Vellum | Calfskin 38 · Goatskin 28 · Rag Paper 26 · Purple 8 (gold ink, silver rubrics) | Purple 4 |
| Marginalia | None 44 · Pointing Hand 16 · Snail 14 · Bird 14 · Flower 12 | any 1 |
| Condition | Fine 40 · Wormholes 18 · Water Stain 17 · Torn Corner 12 · Palimpsest 8 · Burnt Edge 5 | 1 / 1 / 1 / 3 / 3 |
| Alphabet | "12 letters" … "20 letters" (uniform) | 19 or 20: +1 |
| Rarity | Common < 3 ≤ Uncommon < 5 ≤ Rare < 7 ≤ Legendary < 9 ≤ Mythic | computed |

Decoration is the leaf's decoration programme, as in a real scriptorium: Plain (red-framed initial, first word red),
Rubricated (pen-flourished red initial, red paragraph heads, dotted line fillers), Lombards (blue pen-flourished initial,
alternating red/blue lombards with pen flourish), Gilded (gold diapered initial + lombards), Vine Border (+ vine with
leaves and gold bezants, red heads), Full Illumination (+ gold/red frame closing the vine, bottom bar of leaves).
Drawn but not traits (8-trait limit): ink (Iron Gall / Carbon / Sepia / Lapis), lexicon size (22-40 words).
Distribution: TS 10,000 SampleSeeds **Common 48.3 % / Uncommon 30.7 % / Rare 14.4 % / Legendary 5.0 % / Mythic 1.5 %**;
Gno 1,000: 49.3 / 30.4 / 14.7 / 4.9 / 0.7. One shared trait set in a 128 drop.

Changes against the prototype (deliberate): English trait names; 12 → 8 trait types (Rubrication folded into
Decoration, Palimpsest into Condition as an exclusive value, Ink and Lexicon untraited); Lexicon drawn in the trait
stream so the art reads it; floats removed (slant = `floorDiv(5 - 3y, 10)`, scales as x100 integers, truncating
division); justified lines with up to three draws per line end and a `MaxGap` cap; lexicon sorted by length (stable)
so frequent words are short; punctus marks; ink fading per line (opacity .70-1, re-dip); lombard pen flourishes;
line fillers; folio from `TokenID` in medieval numerals (final i → j) with a superscript r/v; running head centred;
catchword and header moved off the Full frame; bas-de-page drawings on Glossed/Full leaves; the Glossed vine and frame
run outside the gloss; one-letter word ids (A–Z, a–n; never "v", the texture filter); `WordBudget` 500.

## Params (Studio, no-code engine)
`""` = showcase look. Schema (in this key order): `hand` enum Any/Angular/Round/Hooked/Dotted/Slanted · `layout` enum
Any/Single Column/Two Columns/Glossed · `vellum` enum Any/Calfskin/Goatskin/Rag Paper/Purple · `damage` boolean
(default true; false = Condition Fine). `ValidateParams` accepts `""` and exactly Studio's `JSON.stringify` form, e.g.
`{"hand":"Any","layout":"Any","vellum":"Any","damage":true}` (renders byte-identical to `""`, tested both sides);
anything else is refused. Every seeded draw happens whatever the params, so a forced value only replaces its own trait;
rarity is computed from the final traits.

## Golden vectors
`realms/p/art/rubrica/v2/rubrica_test.gno` `goldens` = `frontend/src/engines/rubricav2.test.ts` `GOLDEN`: 40 rows
(seed | params | TokenID | TraitString | bytes | sha256): row 0 = `engine.SampleInput()` (fingerprint), rows 1-24 =
`SampleSeed(0..23)` with TokenID i+1, edge seeds (`""`, all-zero, all-f, `"çü"`), edge token ids (0, 1, 99999, 100000,
3888, `abc`, `""`), the largest leaf found (row 32) and 8 forced-params rows. Green in Gno (`eng-rubricav2-9`) and
vitest. Before that, a Go build of the Gno source matched the TS twin byte for byte on 3,000 default seeds + 5 x 600
forced-params seeds.

## Fingerprint
Sample render (`SampleInput`, params `""`, TokenID "0"): 19,736 B, Angular / Glossed / Lombards / Purple / Snail /
Fine / 18 letters / Legendary. **sha256 `94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f`**
(printed by `TestFingerprint` in both Gno packages; not yet in core's reserved table).

## Size (bytes)
| Set | min | p50 | p99 | max |
|---|---|---|---|---|
| Gno test, 300 SampleSeeds, `""` | 11,767 | 17,729 | 21,818 | 22,719 |
| Go build of the Gno source (= TS), 10,000 SampleSeeds, `""` | 11,274 | 17,285 | 22,270 | 24,711 |
| Same, 4,000 seeds x 24 forced hand/layout sets (96,000 renders) | | | | **25,666** (SampleSeed(3254), Angular + Glossed, Full Illumination) |
| TS vitest, 1,000 default + 3 x 150 forced, all through `assertSvg` | | | | ≤ 26,624 asserted |

All Gno outputs tested pass `engine.CheckSVG`; all TS outputs pass the TS allowlist twin. `MaxSVGBytes` 28,672 = 1.12x
the measured max; `WordBudget` (500 placed words per leaf; it binds only on the densest glossed leaves) bounds the text bytes.

## Gas (filetests, test VM, gno v1.7.0, run `eng-rubricav2-9`)
| Filetest | Gas | Net |
|---|---|---|
| art z0 baseline (load, Manifest) | 1.05M | — |
| art z1 Register work: sample Render + CheckSVG + Traits (19,736 B) | 124.8M | 123.7M |
| art z2 worst render only (25,666 B) | 82.9M | 81.9M (~3.2k gas/B) |
| art z3 worst render + CheckSVG | 158.5M | 157.4M |
| art z4 100 x Traits | 55.8M | **~0.55M per token** |
| adapter z0 baseline | 0.56M | — |
| adapter z1 Register (author-signed, full core path) | 138.9M | **Register 138.4M** (budget 350M) |
| adapter z2 Register + worst `core.RenderWith` (render, CheckSVG, base64 data URI; 34,246-char URI) | 393.7M | **worst read 254.8M** (budget 1.0B) |

`TokenURI` runs the same Render + CheckSVG + data URI as `RenderWith` plus the token lookups, so the worst TokenURI is
≈ 0.26-0.3B on chain (hypothesis). On-chain Register ≈ 165M (test VM + ~25-30M tx/package overhead as for the six
engines, hypothesis). p/ package storage in the test VM: +64,505 B (≈ 6.5 GNOT deposit at 100 ugnot/B, hypothesis for Onyx).

Gas note for later engines: in GnoVM a call costs more than the arithmetic, and `strconv.Itoa` is the dearest
primitive an SVG writer uses (~25k gas). The first Gno version cost 280M for the worst render; replacing `strconv.Itoa`
with a slice of a constant "00".."99" table, inlining splitmix into `n`, drawing Zipf words by bisection over running
sums (same index as the linear scan), precomputing word widths and writing one string per line instead of one
`Builder` call per token cut it to 83M with byte-identical output.

## Integration (for the integration step; not my files)
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
1. **Core reserved table** (`realms/r/core/config.gno` `reservedFingerprints`): add
   `{"rubricav2", "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f", platformAuthor}`; and
   `staticDeniedRealms`: add `"engines/rubricav2"`. The adapter test already accepts `"reservation":"source"` once the
   fingerprint is in the table. Until then Register is a plain author-signed registration (salt ""), so publish p/ +
   adapter + Register back to back.
2. **Deploy profile / wave**: `p/art/rubrica/v2` right before `r/engines/rubricav2`; Register gas-wanted **~200M**
   (138.4M test VM + on-chain overhead + 20 %); then `ClaimEngine` from the engine-author key; policy **closed** (signature
   engine) in `deploy/realms/<chain>.json` `engines.rubricav2.policy`. Author key = `// stage:engineAuthor` in
   `realms/r/engines/rubricav2/config.gno`.
3. **`frontend/src/engines/bundled.ts`**: this engine reads `Input.TokenID`, but `EngineTwin.render(seed, params)` has no
   token id. Needed: `render(seed, params, tokenId)` (default "0" = Studio/`RenderWith`), and `localArt.ts` passing the
   token's id for token art. Without it every local token render differs from the chain's in the folio and the
   background check falls back to the chain's art (safe, but no instant art). Entry:
   `paramsSchema: RUBRICAV2_PARAMS_SCHEMA`, `validateParams: validateRubricaV2Params`,
   `render: (seed, params, tid) => rubricaV2Svg(seed, params, tid)`, `traits: (seed, params) => rubricaV2TraitList(seed, params)`
   (traits never depend on the token id). `frontend/scripts/twin-check.mjs` must pass the token id too.
4. **`docs/engines/README.md`**: row Rubrica v2 · `p/art/rubrica/v2` · `r/engines/rubricav2` · params hand, layout,
   vellum, damage · fingerprint above · MaxSVGBytes 28,672 · Register 138.4M (test VM) · 1 %.
5. No core API change needed (static svg engine; `TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`).
6. Not run by me: core's own test suite (`realms/r/core` tests in my tree fail to build because that tree's
   `engines/upload` copy is stale against `types/v2`; unrelated to this engine, my packages only use core's non-test code).
