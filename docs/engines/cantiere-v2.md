# Cantiere v2 · "Kasaba Dili" — engine notes

*2026-11-11. Port of the art-direction prototype "Cantiere v2 · Kasaba Dili" (internal art-direction gallery)
to a frozen Gno art package, a stateless engine/v2 adapter and a byte-identical TS twin. Cantiere v1
(`p/art/cantiere/v1`, `r/engines/cantiere`) is untouched.*

## Files
| Path | What |
|---|---|
| `realms/p/art/cantiere/v2/cantiere.gno` | Engine: Manifest, ValidateParams/ParseParams, Traits/TraitsOf/TraitString, Render/SVG, TavNumber |
| `realms/p/art/cantiere/v2/cantiere_test.gno` | 46 golden vectors, fingerprint, floor division, TavNumber, conformance, manifest/tables, params, title-block-only token id, visible traits, allowlist + sizes (52 renders), tier distribution |
| `realms/p/art/cantiere/v2/z0..z5_*_filetest.gno` | Gas pins: baseline, Register side, worst raw render, worst TokenURI side, Traits, worst TokenURI with params |
| `realms/r/engines/cantierev2/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100), engine/v2 methods, `Register`; tests: conformance, static engine, fingerprint, Register/Claim/RenderWith/RenderWithInput/EngineTraits, gas z0/z1 |
| `frontend/src/engines/cantierev2.ts`, `cantierev2.test.ts` | TS twin: `render(seed, params, tokenId)`, `cantiereV2Svg`, `cantiereV2TraitList`, `cantiereV2TraitString`, `cantiereV2Traits`, `parseCantiereV2Params`, `validateCantiereV2Params`, `CANTIEREV2_PARAMS_SCHEMA`, `tavNumber` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2` (package `cantiere`),
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cantierev2` (package `cantierev2`).

## What it draws
- Sheet 704 × 704 (`viewBox` + `width`/`height`): paper with an isometric ruled grid, a sky gradient, sun with a halo
  (Morning left, Noon high, Evening right and orange) or at Night a crescent and 28 stars; the maquette's blurred
  shadow on the sheet, offset away from the sun; title block ("CANTIERE · TAV. n", plan, material, 1:500, light),
  north arrow and scale bar.
- Maquette: 6 × 6 cells of 52 × 26 px, storeys of 26 px, a plinth 18 px deep. Positions are kept in 1/20 cell and
  projected with floor division (`px = 364 + ⌊(u−v)·13/5⌋`, `py = 338 + ⌊(u+v)·13/10⌋ − z`).
- Painter's order: anti-diagonals back to front. Cells on one diagonal never overlap, so each diagonal is written
  as 16 layers (terrain left/right/top, ground details, walls, arcade arches, upper walls, tops, details, three roof
  layers, edges, air) and every layer merges the paths of all its cells by identical attributes. A cell's own
  elements keep their order through the layer numbers; this halves the bytes against one element per face.
- Windows are skewed `<pattern>` tiles (2 bays × 4 storeys, 16 windows, `matrix(1 ±.5 0 1 0 0)`), one per wall colour
  and side; the window shapes are shared `<path id="wd">` (dark) and `id="wl"` (lit at night, white sills by day)
  referenced with `<use>`. Arched windows for tufa, brick and travertine, square ones for the others; whitewash has
  blue windows. At night 16 draws pick the lit windows (at least 3); a ruin stays dark.
- Parcel kinds: house (gable roof along u or v, one of three terracotta tones or basalt slate, an arched door on
  the front face when higher ground does not hide it), tower (crenellations on all four edges), dome (on a
  windowed drum block; lead 4/8, copper 3/8, gilded 1/8, with a radial highlight and a lantern), bell tower
  (narrow, belfry openings, pyramid roof, finial), arcade (ground storey of arches, windowed storeys, parapet),
  garden (1–3 cypresses or round trees, back to front), square (fountain), site (windowed shell, red scaffold
  2–4 storeys high with a plank), wall (citadel; gates in the middle of both front walls), water (coast; ripples,
  30 % a boat).
- Under Painted Plaster every house, arcade, dome and site draws one of seven pastels; towers, walls and the bell
  tower stay in tufa (a citadel of pastel walls looked wrong and cost 2 KB).
- Ruin: houses lose their roofs: broken wall tops (two random drops per house), the floor inside in shadow.
  Other buildings keep a part of their storeys.
- Light: left/right/top face factors per light (Morning 100/70/114, Noon 92/80/120, Evening 72/100/108 plus a 14 %
  orange tint, Night 46/36/58 plus a 35 % blue tint); colours are rounded integer channel maths, cached per colour.

### Streams and the town plan
FNV-1a + splitmix64 as v1. Three streams:
- `seed+"|traits"`: plan, material, light, scaffolding, landmark, event (this order is the contract); params pin
  plan/material/light after all draws.
- `seed+"|town"`: terrain (no draws; Hill Town/Ruin a hill, Terraces a slope, Coast falls to the sea at i+j ≥ 8,
  Citadel a raised core, Courtyard flat), fixed parcels (sea, courtyard square/gardens, citadel walls and corner
  towers of 4 storeys), the landmark on one of the highest free cells and, for two-part landmarks, the second part
  on the highest free neighbour (twin towers share the storeys), then the free parcels (house 50, tower 5 (max 2),
  arcade 9, garden 15, square 6, site 0/9/20 by Scaffolding), then the Scaffolding guarantee (Some ≥ 1 site,
  Heavy ≥ 3: the front-most houses become sites), then the ruin's storeys. `Traits` builds this plan (no SVG) for
  Landmark-consistency and Tallest.
- `seed+"|art"`: lit windows, stars, then per cell in drawing order: boat, trees, pastel, door side, roof tone and
  direction, dome metal, ruin drops, scaffold height; then the birds.

### Changes vs the prototype (deliberate)
uint64 splitmix64 streams instead of mulberry32; integer-only maths (1/20-cell grid, floor division, integer
Bézier for the festival lanterns, a constant crescent path); the town plan has its own stream, so Landmark and
Tallest are computed by `Traits` without rendering; Landmark is a weighted trait (the prototype's emergent
landmark was "Bell Tower" in 78 % of towns) placed on the highest ground; Scaffolding is guaranteed visible;
layered, merged paths (median ~16.6 KB vs ~17 KB with much more detail); arched windows, doors, citadel gates,
gilded domes, roof tones, crenellations on four edges, the ruin's broken shells, stars, sun halo, the maquette's
shadow, a scale bar; the crane stands in the town (at a site) instead of floating over it; the festival string
runs from the highest top to the top that spans furthest; English trait names.

## Traits (8 types, static `TraitTypes`)
| Type | Values (weight %, +score) |
|---|---|
| Plan | Hill Town 28 · Terraces 22 · Courtyard 18 · Coast 16 (+1) · Citadel 9 (+3) · Ruin 7 (+3) |
| Material | Tufa 22 · Brick 20 · Travertine 16 · Painted Plaster 20 · Whitewash 14 · Basalt 8 (+2) |
| Light | Morning 28 · Noon 24 · Evening 30 · Night 18 (+2) |
| Scaffolding | None 24 · Some 46 · Heavy 30 (+1) |
| Landmark | Bell Tower 32 · Dome 30 · Tower 22 · Dome and Bell Tower 10 (+1) · Twin Towers 6 (+2) |
| Event | None 58 · Festival 12 (+2) · Fog 12 (+2) · Birds 12 (+2) · Crane 6 (+3) |
| Tallest | `N storeys` (derived: tallest building; 10,000 seeds: 7 → 41 %, 6 → 28 %, 5 → 17 %, 4 → 14 %, 3 → 0.7 %) |
| Rarity | Common < 2 ≤ Uncommon < 4 ≤ Rare < 6 ≤ Legendary < 8 ≤ Mythic |

Score: sum of the drawn traits' scores; a trait pinned by params scores 0. 10,000 default seeds: Common 31.7 % /
Uncommon 39.3 % / Rare 21.2 % / Legendary 6.6 % / Mythic 1.2 %. 14 shared trait sets in the first 512 tokens (the
art still differs: the town plan and details come from their own streams). `TestVisibleLayersMatchTraits` checks on
40 seeds that sites, landmark kinds, sea, walls, crane, festival, fog, birds and lit windows are in the picture
exactly when the traits say so.

## Params (Studio)
Schema (`cantiere.ParamsSchema`), property order = canonical order:
- `plan`: `Seeded` + Hill Town, Terraces, Courtyard, Coast, Citadel, Ruin
- `material`: `Seeded` + Tufa, Brick, Travertine, Painted Plaster, Whitewash, Basalt
- `light`: `Seeded` + Morning, Noon, Evening, Night

`ValidateParams` accepts `""` and exactly `JSON.stringify` of the values in that order, e.g.
`{"plan":"Seeded","material":"Seeded","light":"Seeded"}` (= `DefaultParams`, renders like `""`). Spaces, `\u`
escapes, other order, extra keys and v1's params are rejected. Render/Traits panic on invalid params.

## Inputs used
`Seed`, `Params`, `TokenID` (title block and `<desc>`: `TavNumber` = the decimal TokenID mod 100,000, anything but
ASCII digits → 0 → "PROVA"). Not living: heights and moves are never read (`engine.Conformance` checks it). Core
passes the token id on `TokenURI`/`TokenMetadata`; `RenderWith`/`RenderWithInput` and the fingerprint use
`TokenID "0"` ("PROVA"). Traits never read `TokenID`.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| 10,000 default seeds (TS twin, TokenID 10000) | 12,133 | 16,640 | 21,065 | **22,131** (SampleSeed(6269), Hill Town, Painted Plaster) |
| Largest per plan | Hill Town 22,131 · Terraces 21,875 · Citadel 21,536 · Courtyard 21,346 · Coast 20,580 · Ruin 19,837 | | | |
| Params sweep: 6 plans × 4 lights × Painted Plaster × 400 seeds (9,600) | | | | **22,345** (SampleSeed(356), Terraces, Night) |
| Gno test, 52 renders through `engine.CheckSVG` | 14,143 | 16,638 | 20,785 | 20,785 |
| TS allowlist twin (`assertSvg.ts`): 19,600 renders above + 1,200 in vitest | | | | 0 failures |

`MaxSVGBytes` = 28,672 (the budget; ~28 % above the measured max). Sample (fingerprint) render 16,490 B.

## Gas (gno v1.7.0, `gno-eng-cantiere`, filetest `Gas:`; runs `eng-cantiere-1`/`-2`)
| What | Gas |
|---|---|
| z0 baseline (package load + trivial call) | 1.12M |
| z2 worst raw render (SampleSeed(6269), 22,131 B) | 202.1M |
| **z3 worst TokenURI engine side, default params** (render + `CheckSVG`) | **260.2M** (target ≤ 1,000M) |
| **z5 worst TokenURI engine side with params** (SampleSeed(356), Terraces / Painted Plaster / Night, 22,345 B) | **260.7M** |
| z1 Register engine side (ValidateParams + sample render + CheckSVG + Traits) | 156.0M |
| z4 one `Traits` call with params (town plan, no render) | 4.4M |
| **Register through the adapter** (`z1_register_gas_filetest` − `z0_baseline`: 170,823,426 − 562,545) | **170.3M** (target ≤ 350M) |

Hypothesis for chain gas: add tx overhead and package loading, ~+25–30M per Register as measured for the v1 engines
(README "sinopia4"), so gas-wanted ~210M for Register. Roughly 58M of the worst TokenURI is the allowlist check of
22 KB; the render itself is string building (no per-pixel work).

## Golden vectors
46 vectors in `realms/p/art/cantiere/v2/cantiere_test.gno` (`golden`) = `frontend/src/engines/cantierev2.test.ts`
(`GOLDEN`): SampleInput (+ canonical defaults), SampleSeed(0..15) with TokenID i+1, the largest default seed and the
largest of each plan, the largest params render, Crane, Festival at night, Ruin at night, Twin Towers citadel, a
Mythic, Birds on the coast, Fog with dome and bell tower, a 3-storey town, empty and non-hex seeds, TokenID edge
cases (99999, 100000 → PROVA, `c/7`, `""`, `0042`) and six params combinations. They passed in Gno (run
`eng-cantiere-1`) and vitest; a Go transliteration of `cantiere.gno` (stub engine package) matched the TS twin byte
for byte on 3,000 renders (default and pinned params, empty/non-hex seeds, odd token ids).

## Fingerprint
`sha256(Render(SampleInput()))` = **`4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c`** (16,490 B;
Hill Town / Basalt / Noon / Heavy / Tower / Festival / 7 storeys / Rare; title block "PROVA"). Printed by
`TestFingerprint` in both the art package and the adapter; the adapter test pins it.

## Open points
- Text (title block) is drawn in the viewer's Georgia/serif; it differs per OS (as the prototype).
- `<use href>` is SVG2 plain `href` (as Kilim's fringe); very old renderers may drop the window shapes inside the
  patterns, the walls stay (hypothesis).
- Gas pins are exact; re-pin with `-update-golden-tests` if the gno build changes.
- Core's own suite was not run in `gno-eng-cantiere`; core and its imports were only synced from this repo
  (including `r/engines/upload`, which is stale in the base tree) so the adapter compiles. Core is not changed.

## Integration
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is outside this task's files; the integration step adds it.
1. **Fingerprint reservation** (`realms/r/core/config.gno` `reservedFingerprints`): name `cantierev2`, fingerprint
   `4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c`, author = `platformAuthor` (the adapter's
   `author`, `// stage:engineAuthor`). Reserve before the p/ package is public.
2. **staticDeniedRealms**: add `engines/cantierev2` (payee deny set, like the other adapters).
3. **Policy**: `closed` (signature engine) in `deploy/realms/<chain>.json` `engines.cantierev2.policy`.
4. **Deploy wave**: addpkg `p/…/sinopia/art/cantiere/v2`, then `r/…/engines/cantierev2`, then `Register` signed by
   the engine-author key (gas-wanted ~210M; test VM 170.3M), then `ClaimEngine`. No core API change needed.
5. **Frontend registry** (`frontend/src/engines/bundled.ts` `ENGINE_TWINS`, key `platformEngineId("cantierev2")`):
   `paramsSchema: CANTIEREV2_PARAMS_SCHEMA`, `validateParams: validateCantiereV2Params`,
   `render: (seed, params) => cantiereV2Svg(seed, params, tokenId)`,
   `traits: (seed, params) => cantiereV2TraitList(seed, params)`.
   **The art depends on TokenID** (title block "TAV. n"): like Kilim v2, `EngineTwin.render(seed, params)` needs an
   optional `tokenId` (default `"0"`, what Studio/RenderWith use, "PROVA") passed from `localArt.ts` for token art;
   otherwise trust the local copy only for Studio previews. `twin-check.mjs` / `e2e-onyx.sh engine cantierev2` must
   pass the token id too. Fingerprint row in `bundled.test.ts` and `docs/engines/README.md` (MaxSVGBytes 28,672,
   Register 170.3M test VM, worst TokenURI 260.7M, fee 1 %).
