# Giornate engine: integrator notes

*2026-11-04. Port of the prototype an internal Python prototype to Gno v1.7.0, plus a
byte-identical TypeScript twin. Premium showcase collection: supply 64, Dutch auction 250 → 80 GNOT (testnet).*

> A fresco is painted on wet plaster one day-patch, a giornata, at a time, from the top of the wall down. Giornate stops
> the wall partway through: finished patches in pigment, the rest still in the red sinopia drawing that the platform
> is named after.

## Files

| What | Path (relative to `platform/`) |
|---|---|
| Art package (frozen `p/`) | `realms/p/art/giornate/v1/giornate.gno` (`gno.land/p/g1jz6j9…ul06/sinopia/art/giornate/v1`) |
| Gno tests | `realms/p/art/giornate/v1/giornate_test.gno`, gas filetests `z1…z5_*_filetest.gno` |
| Adapter realm | `realms/r/engines/giornate/giornate.gno` (`gno.land/r/g1jz6j9…ul06/sinopia/engines/giornate`) + test |
| TS twin | `frontend/src/engines/giornate.ts` + `giornate.test.ts` |

The adapter mirrors Genesis exactly (author `g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06`, `FeeBps` 100, stateless `impl`,
explicit `Register(cur)`, (sinopia3 only:) plan-B `RenderSeed(seed, params)` / `TraitsSeed(seed, params)`, which, unlike Genesis, pass the
params through).

## Manifest

- Name `Giornate`, version `1.0.0`, license `CC-BY-NC-4.0` (sinopia4; `TBD` on sinopia3), `Living=false`, `MaxSVGBytes` **24,576**.
- Description: "A fresco wall caught mid-work: finished day-patches (giornate) in pigment, the rest still in the red
  sinopia underdrawing."
- Trait types (in order): `Pigments, Giornate, Completion, Motif, Hatch, Construction, Gilding, Craquelure, Rarity`.

## What changed from the Python prototype

The prototype was never deployed, so the port is free to change it. The art language, tables, palettes and drawing
are the prototype's. These things changed:

1. **Traits never render.** The prototype's "Giornate" value carried the real patch count (`"Many (19)"`), which needs
   the subdivision. The trait is now the bucket only (`Few/Several/Many/Countless`). The count is drawn from the art
   stream, and a test checks that the drawn count always stays inside the bucket's range (40,000 renders checked
   locally, 120 in Gno).
2. **Honest traits for hidden layers.** `Pure Sinopia` shows no pigment and no gold, so `Pigments=Unpainted` and
   `Gilding=None` (this fixes the prototype's known issue). `Finished` shows no underdrawing, so `Hatch=None` and
   `Construction=None`. Hidden traits add nothing to the rarity score.
3. **Subdivision cuts the largest patch with a linear max** instead of re-sorting every try, and splits it in place.
   The painting order is a stable insertion sort.
4. **Empty layers are skipped.** No clipPath and no empty group is emitted for `Pure Sinopia` or `Finished`, which
   makes those SVGs smaller.
5. **Polish:** "today's giornata", the last painted patch, carries a faint wet-plaster tint (`opacity .09`).
6. The plaster-grain filter is optional (params).

## Params (no-code engine)

`""` is the showcase look. The schema, also exported as `GIORNATE_PARAMS_SCHEMA` in TS:

| key | type | values | default |
|---|---|---|---|
| `palette` | enum | `Seeded`, Terra Verde, Lapis & Ochre, Cinnabar, Pompeian, Umber, Rose Madder, Verdaccio, Giotto Blue | `Seeded` |
| `stage` | enum | `Seeded`, Pure Sinopia, Fresh Start, Half Wall, Advanced, Nearly Done, Finished | `Seeded` |
| `patches` | enum | `Seeded`, Few, Several, Many, Countless | `Seeded` |
| `grain` | boolean | plaster-grain filter | `true` |

- `Seeded` leaves that trait to the seed.
- `ValidateParams` accepts **only** `""` and the exact canonical JSON Studio emits (`encodeParams`: keys in schema
  order, no whitespace). An example is `{"palette":"Seeded","stage":"Pure Sinopia","patches":"Seeded","grain":true}`.
  Everything else is rejected: `{}`, a missing or reordered key, extra keys, whitespace, a string `"true"`, unknown or
  lower-case values, JSON escapes.
- The all-defaults JSON renders **byte-identical** to `""` (tested in Gno and in vitest), so a creator who leaves the
  form untouched gets the showcase art.
- **Rarity under params.** All eight seed draws always happen, then params override. A fixed trait never shifts the
  seed's other traits, and a fixed trait scores 0 because it is not rare inside its own collection.
- Example collections: a "Cartoons" set with `stage=Pure Sinopia`, a "Giotto Blue" chapel, "Countless" small-patch
  walls, a grain-free print set.

## Measurements

### SVG size (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| Gno, 300 default seeds (`TestAllowlistAndSizes`) | 2,316 | 6,514 | 12,698 | 13,045 |
| Go transcription, 10,000 default seeds | 1,877 | 6,384 | 12,440 | 14,663 |
| Worst default seed over 20,000 (`ba9d0706…`) | | | | **14,663** |
| All 630 params combos × 300 seeds | | | | 14,480 |
| `patches=Countless`, 2,000 seeds | 2,452 | 7,414 | 13,399 | **15,005** |

- Every Gno-rendered SVG in the tests passes the real `engine.CheckSVG` → `p/safe/v1.AssertSVG`: 300 default seeds,
  5 params extremes × 30 seeds, conformance and golden vectors.
- The fingerprint sample (`SampleInput()`, seed `abeba026…`) is 7,861 B; its sha256 is `44ec27ea…0e2e`, which is the
  engine fingerprint core will store.

### Gas (gno v1.7.0 filetests on the test VM, `// Gas:` directive)
| Measurement | Gas | Target |
|---|---|---|
| Sample render + `AssertSVG` + `Traits` (the engine's share of `Register`), `z1` | **309.4M** | |
| → `Register` estimate (+ core ValidateManifest / fingerprint / record write, ~15–25M, hypothesis) | **≈ 325–335M** | ≤ 1,000M |
| Worst default seed found, 14,663 B: render + `AssertSVG` + `Traits` (`z2`) | **579.9M** | ≤ 1,000M |
| Worst params render found, 14,480 B (`z3`) | 575.2M | ≤ 1,000M |
| `Traits()` per token: (`z4` 66.74M − `z5` seed-loop baseline 14.57M) / 100 | **0.52M** | ≤ 1M |
| → `reader.TraitCounts` 500 tokens, engine share | ≈ 261M | ≪ 3B query cap |

- Rate: ≈ 39.5k gas per output byte, all-in.
- An estimated theoretical worst of ~18 KB gives ≈ 710M, still under 1B.
- `Traits` never touches geometry: one 71-byte FNV pass, 8 table draws and the trait slice. The weight tables are
  built once at package init (this cut it from ~0.9M to 0.52M).
- The filetests pin these gas numbers as a regression guard, so a gno upgrade that changes op costs fails them on
  purpose: re-measure and re-pin then.
- `p/` source is 28.8 KB (`giornate.gno`; tests are not deployed). The filetest storage line shows +87.6 KB for the
  package, so the deploy deposit is ≈ 8–9 GNOT (hypothesis, ≈ 3 × source like Genesis).

### Traits and rarity (10,000 seeds, default params; Gno 1,000-seed run agrees)
| Trait | Distribution |
|---|---|
| Pigments | Terra Verde 19.5, Lapis & Ochre 16.9, Cinnabar 14.2, Pompeian 13.1, Umber 11.9, Rose Madder 9.2, Verdaccio 6.9, Unpainted 4.8, Giotto Blue 3.7 % |
| Giornate | Several 44.1, Few 24.2, Many 24.2, Countless 7.6 % |
| Completion | Advanced 30.1, Half Wall 28.2, Nearly Done 17.7, Fresh Start 14.3, Finished 4.9, Pure Sinopia 4.8 % |
| Motif | Procession 24.2, Tondi 19.6, Arcade 19.7, Stair 14.0, Mandorla 14.2, Annunciation 8.4 % |
| Hatch | Parallel 47.1, Cross 30.4, Stipple 17.5, None 4.9 % |
| Construction | Axes 43.0, Squaring Grid 33.1, Compass Arcs 19.0, None 4.9 % |
| Gilding | None 79.0, Leaf Halos 15.9, Gold Ground 5.1 % |
| Craquelure | None 56.0, Light 32.5, Heavy 11.5 % |
| **Rarity** | **Common 22.6 / Uncommon 42.3 / Rare 26.6 / Legendary 7.4 / Mythic 1.1 %** (Gno, 1,000 seeds: 228 / 427 / 266 / 70 / 9) |

- **Scores** (summed over visible, seed-chosen traits):
  - Pigments: Rose Madder 1, Verdaccio 2, Giotto Blue 3.
  - Giornate: Few 1, Many 1, Countless 2.
  - Completion: Fresh Start 1, Nearly Done 1, Pure Sinopia 3, Finished 3.
  - Motif: Stair 1, Mandorla 1, Annunciation 2.
  - Other traits: Stipple 1, Compass Arcs 1, Leaf Halos 1, Gold Ground 3, Heavy craquelure 2.
- **Tiers:** Common 0–1, Uncommon 2–3, Rare 4–5, Legendary 6–7, Mythic ≥ 8.
- At supply 64, expect roughly 14 / 27 / 17 / 5 / 0–1.

## TS twin and golden vectors

- `render(seedHex, params) → {svg, traits}`. Also exported: `giornateSvg`, `giornateTraits` (Studio shape
  `{trait_type, value}`), `giornateTraitSet`, `validateGiornateParams`, `GIORNATE_TRAIT_TYPES`,
  `GIORNATE_PARAMS_SCHEMA`.
- There are 23 golden vectors (seed | params | len | sha256 | traits):
  - the fingerprint sample, `SampleSeed(1..12)`;
  - the edge seeds `""`, `"çü"` and `"abc"`, and the worst seed;
  - 6 params sets.
- They are pinned in `giornate_test.gno` (`TestGoldenVectors` recomputes them on gno v1.7.0; run with `-v` to print)
  and asserted in `giornate.test.ts`.
- A local Go transcription matched the TS twin on 2,400 + 1,800 renders across 6 params sets.

## Integration TODO (not done here: those files belong to others)

1. `frontend/src/engines/localArt.ts` `BUNDLED`: add the id
   `gno.land/r/g1jz6j9…ul06/sinopia/engines/giornate` → `{ render: (seed) => giornateSvg(seed) }`.
2. `frontend/src/engines/studio.ts` `LOCAL_ENGINES`: add the same id →
   `{ svg: (s) => giornateSvg(s), traits: (s) => giornateTraits(s) }`.
3. A params collection needs the planned `render(seed, params)` / `engineTrust` change (constraints §4). The twin
   already takes params.
4. the private sinopia3 deploy tool:
   - add both packages to `PKGS`;
   - Register needs **gas-wanted ≥ 450M** (see the gas table): today's 400M default is too tight or only
     just enough;
   - publish the `p/`, the adapter and `Register` in one tx (code review L3 squatting).
5. Deploy-time path rewrite: the adapter imports `…/sinopia/core` like Genesis, so `deploy-onyx.sh`'s `$SUB` rewrite
   applies unchanged.

## Open issues / hypothesis

- Gas numbers are `gno test` filetest gas (same op-cost table as the chain, hypothesis that they match on-chain
  exactly). Register's core overhead (ValidateManifest, fingerprint, record write, ~11–20M) is estimated, not measured.
- Raw size is not capped by construction: the largest output seen is 15,005 B, and the theoretical worst is estimated
  at < 18 KB (Countless + Procession 7 + Compass Arcs + Heavy). `MaxSVGBytes` 24,576 leaves ≥ 1.6× margin, and
  `AssertSVG` would turn a hypothetical overflow into core's placeholder rather than a bad token.
- Browser rendering of `feTurbulence` grain differs slightly between engines (viewer-side only, does not affect bytes).

## sinopia4 (engine/v2 re-issue, 2026-11-10, WP-E)
- `p/art/giornate/v1` imports `engine/v2`; render code byte-for-byte unchanged (only the import, `License: "CC-BY-NC-4.0"` and
  `Kind: engine.KindSVG` in `Manifest()`), fingerprint unchanged (golden tests, adapter `TestFingerprintReserved`,
  core's reserved table, TS twin).
- Adapter `r/engines/giornate`: seven engine/v2 methods (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`),
  `config.gno` (`author` = engine-author key, `AuthorFeeBps` 100), no plan-B reads; `Register(cur)` must be signed by the
  engine-author key (reserved fingerprint, I-14).
- Gas with `p/safe/v2` (test VM, runs `wpe-1`/`wpe-2`): z1 sample render+check+traits 309.4M → **64.0M** · z2 worst default 579.9M → **126.6M** · z3 worst params 575.2M → **128.5M** · z4 100× Traits 66.7M → 66.8M · z5 seed loop 14.6M → 14.6M.
- **Register (adapter, test VM): 77.7M** (`z1_register_gas_filetest` − `z0_baseline`); the sinopia3 numbers above are history.
