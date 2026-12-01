# Strata engine: integrator notes

*2026-11-04. Gno v1.7.0 on the test VM (gno test -print-runtime-metrics), TS twin under vitest.*

## Files
| What | Path |
|---|---|
| Art (p/, frozen) | `realms/p/art/strata/v1/` (`strata.gno`, `strata_test.gno`, `zz_gas_test.gno`) — module `gno.land/p/g1jz6j9…ul06/sinopia/art/strata/v1` |
| Adapter (r/) | `realms/r/engines/strata/` — module `gno.land/r/g1jz6j9…ul06/sinopia/engines/strata` |
| TS twin | `frontend/src/engines/strata.ts` (`render(seed, params) -> {svg, traits}`, `strataSvg`, `strataTraitList`, `strataTraits`, `validateStrataParams`, `STRATA_PARAMS_SCHEMA`) + `strata.test.ts` |

Not touched (integrator's job): `localArt.ts` `BUNDLED`, `studio.ts` `LOCAL_ENGINES`, `deploy-onyx.sh` `PKGS`, chain json, README.
`LOCAL_ENGINES` entry: `{ svg: (s, p) => strataSvg(s, p), traits: (s, p) => strataTraitList(s, p) }`.
`BUNDLED` needs the `render(seed, params)` change from engine-constraints §4 to use params locally.

## Manifest
Name `Strata`, version `1.0.0`, description "Cross-sections of an invented earth: folded red beds, faults, dikes and
unconformities in earth pigments.", license `CC-BY-NC-4.0` (sinopia4; `TBD` on sinopia3), author `g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06` and
FeeBps 100 (set in the adapter, as Genesis), living=false, MaxSVGBytes **24,576**.
Fingerprint (sha256 of the sample render, 9,559 B): `6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af`.

## Fidelity to the prototype
Same FNV-1a + splitmix64 streams (`seed|traits`, `seed|art`), tables, draw order and geometry as
`koleksiyon-fikirleri/strata/strata.py`. Two deliberate output changes:
1. Curves are written as an absolute first point then relative 25 px steps (`l25-3 25 4 …`): identical geometry,
   ~20% fewer bytes (worst default 18,917 → 15,657 B), so less render and AssertSVG gas.
2. Trait `Bedding` is the class only (`Bedded`, not `Bedded (14)`), plus a computed `Rarity` trait.
Checked: TS == Python (relative-step rewrite done independently by regex in Python) on 2,011 seeds; Gno == TS on
31 golden vectors (seed, params, len, sha256, traits) incl. `""`, `"x"`, `"çü"`, the worst seeds and 7 param sets.

## Traits (9) and rarity
Era (7, Lapis Vein 6%) · Section (Cliff/Outcrop/Cores 20%) · Folding (Flat/Gentle/Folded/Contorted 14%) ·
Faults (0–3; 3 = 8%) · Intrusion (None/Dike/Sill/Dike & Sill/Vein Swarm 6%) · Bedding (Massive/Bedded/Laminated) ·
Unconformity (None/Angular 16%) · Fossil (None/Ammonite 12%) · Rarity.
Rarity = sum of per-value scores (rarer values score 1–3), cut-offs Uncommon ≥3, Rare ≥5, Legendary ≥7, Mythic ≥9.
Expected (20,000-seed sim, empty params): Common 39.9% / Uncommon 37.7% / Rare 17.6% / Legendary 4.2% / Mythic 0.6%.
Gno 1,000 seeds: 404 / 380 / 181 / 30 / 5. Traits() never renders (it only runs the `|traits` stream).

## Params (no-code engine)
Four enum props, all default `Any` (= by seed): `era` (Any + 7 eras), `section` (Any/Cliff/Outcrop/Cores),
`bedding` (Any/Massive/Bedded/Laminated), `folding` (Any/Flat/Gentle/Folded/Contorted).
ValidateParams accepts only `""` and the exact canonical JSON Studio sends (all four keys, schema order, no spaces),
e.g. `{"era":"Lapis Vein","section":"Outcrop","bedding":"Laminated","folding":"Contorted"}`. All-`Any` renders
byte-identical to `""`. A forced trait is still drawn first, so it never shifts the other traits. Rarity is
computed from the final (forced) traits, so forcing e.g. Lapis Vein skews a collection's tiers upward.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| Gno, 300 default seeds (AssertSVG via engine.CheckSVG, 0 failures) | 3,179 | 7,733 | 14,003 | 14,680 |
| TS, 3,000 default seeds | 3,150 | 7,499 | 14,006 | 15,657 |
| TS, 640 param combos × 40 seeds | | 7,988 | 14,661 | 15,842 |
| TS, Cores+Laminated+Contorted × 3,000 seeds (heaviest) | | | | 17,083 |

## Gas (CPU gas = test cycles; baseline test 0.35M)
| What | Gas |
|---|---|
| Render worst default seed (15,657 B, SampleSeed(1007)) | 292M |
| Render worst params (17,083 B) | 337M |
| Render + AssertSVG worst params (≈ TokenURI/RenderWith engine part) | **1.08B** (AssertSVG ≈ 43k gas/B) |
| Traits(), default params | 0.52M per call |
| Traits(), forced params (parser included) | 0.83M per call |
| Register engine work (manifest, ValidateParams, sample render 9,559 B, CheckSVG, traits, sha256) | 562M |
| **Register estimate** (+ core overhead ~11–20M + record write) | **≈ 0.58–0.6B** — `deploy-onyx.sh` gas-wanted 400M is too low; use ~700M |
| Adapter TestRegisterClaimRender (Register + Verify + Claim + 2 RenderWith + 2 RenderSeed) | 2.68B total |

Worst TokenURI ≈ 1.1B incl. core: under the 3B query cap (~2.7× margin), slightly over the 1B guideline of
engine-constraints §2.3 (hypothesis target). Remaining knob if needed: sample step 25 → 40 px (cuts bed paths ~35%
but makes Contorted folds visibly jagged; not applied).

## Open points
- Fingerprint/VerifyEngine cover `""` only; param renders rely on per-render verification (§4).
- Genesis-style tier names; the frontend's `RARITY_TIERS` list matches.

## sinopia4 (engine/v2 re-issue, 2026-11-10, WP-E)
- `p/art/strata/v1` imports `engine/v2`; render code byte-for-byte unchanged (only the import, `License: "CC-BY-NC-4.0"` and
  `Kind: engine.KindSVG` in `Manifest()`), fingerprint unchanged (golden tests, adapter `TestFingerprintReserved`,
  core's reserved table, TS twin).
- Adapter `r/engines/strata`: seven engine/v2 methods (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`),
  `config.gno` (`author` = engine-author key, `AuthorFeeBps` 100), no plan-B reads; `Register(cur)` must be signed by the
  engine-author key (reserved fingerprint, I-14).
- Gas with `p/safe/v2` (test VM, runs `wpe-1`/`wpe-2`): no `// Gas:` locks (probes in `zz_gas_test.gno`, `-print-runtime-metrics`); TestGas6RegisterEngineWork 174.3M cycles in run `wpe-1`.
- **Register (adapter, test VM): 180.5M** (`z1_register_gas_filetest` − `z0_baseline`); the sinopia3 numbers above are history.
