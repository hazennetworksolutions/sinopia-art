# Pafta engine — integrator notes

*2026-11-11. New engine (engine/v2, sinopia4). Port of the "Pafta · koleksiyon tek harita" prototype in the engine
gallery (internal art-direction gallery) to a frozen Gno art package, a stateless adapter and a
byte-identical TypeScript twin. Nothing deployed, no transaction, no key, no commit.*

## Files
| Path | What |
|---|---|
| `realms/p/art/pafta/v1/pafta.gno` | Engine: Manifest, params, Placement/MapSeed/PermKey, Standalone, SheetSVG/SheetTraits, Render/Traits |
| `realms/p/art/pafta/v1/pafta_test.gno` | 35 golden vectors, placement vectors, bijection, salt dependence, 480-edge lattice seams ×4 maps, Conformance, params, allowlist + sizes, one collection's traits |
| `realms/p/art/pafta/v1/z0..z4_*_filetest.gno` | Gas locks: baseline, Register engine side, worst standalone render, worst placed sheet + placement, placed traits |
| `realms/r/engines/pafta/` | Adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100; seven engine/v2 methods; `Register`; reads `Sheet`, `Sheets`, `SelfPath`), fixture + tests on the real core, gas filetests z0–z4 |
| `frontend/src/engines/pafta.ts`, `pafta.test.ts` | TS twin: `paftaSvg`/`paftaTraits` (standalone = RenderWith), `paftaSheetSvg`/`paftaSheetTraits` (placed), `paftaPlacement` (async, uses `chain/perm.ts`), `paftaMapSeed`, `paftaPermKey`, `paftaStandalonePlace`, `sheetCode`, `PAFTA_MAP_BOX`, `PAFTA_PARAMS_SCHEMA`, `PAFTA_DEFAULT_PARAMS`, `PAFTA_TRAIT_TYPES`, `validatePaftaParams`, `render` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1`,
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/pafta` (engine id; staging rewrites `sinopia`).

## Fingerprint
Sample render (`SampleInput()`, params `""`, a standalone sheet H9 of the sample seed's own map): **9,522 B, sha256
`ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7`**. Printed/asserted by the art test
(`TestFingerprint`), the adapter test and the TS twin test. Not yet in core's reserved table (see Integration).

## Fairness design (the key requirement)

**Inputs.** Core's TokenURI/TokenTraits call passes `engine.Input{Seed: safe.Seed(cid, tid, salt), Params, CollectionID:
cid, TokenID: tid, …}` and calls the engine only after Final (before Final: placeholder / `Unrevealed`). The engine
Input has no collection-level revealed seed, so the adapter reads it back from core (as `r/engines/upload` does):

| What | Decided by | Known from |
|---|---|---|
| The map (terrain, palette and landform when params say "Seeded", atlas name, soundings, index map) | `mapSeed = sha256hex("art|pafta|map|v1|" + cid + "|" + salt)` | Final (salt) |
| Token → sheet | `tile = media.Permute(sha256hex("art|pafta|perm|v1|" + cid + "|" + salt), 256, tid-1)` — a bijection, so the 256 tokens take the 256 sheets once | Final (salt) |
| What is drawn on the sheet (settlement kind and place, landmark, place name, rose) | the token seed `safe.Seed(cid, tid, salt)` | Final |
| Palette / landform pins | params (`"Seeded"` = from the map seed) | Create (public, but they fix only the look, not where anything is) |

`salt = sha256("art|salt|v2|" + cid + "|" + creatorSecret + "|" + beaconSecret + "|" + acc)` exists only after the sale
closed and the secrets were revealed, so before Final nobody — buyers or the creator (with the beacon) — can compute
the map or any token's sheet. Without a beacon the core badge is "creator-only" (first audit M2: the creator knows its own
secret and the mint entropy is public, so it could grind the last mint); launch Pafta collections **with the beacon**.

**Adapter rule (`placed`).** Render/Traits are "placed" only when: `CollectionID ∉ {"", "0"}`, `core.Info(cid)` says
engine = this realm, state Final, mode reveal, maxSupply 256, salt is 64-hex, `Params` equal the collection's, tid is
1..256 and `Seed == safe.Seed(cid, tid, salt)` (= exactly core's own call). Everything else gets the **standalone**
sheet of the seed (its own map; sheet drawn among the sheets with land at the centre): `core.RenderWith` /
`RenderWithInput` / `EngineTraits` (CollectionID "0"), the registration sample, Conformance, any forged input, and
**open-mode** collections (their salt `sha256("art|open|v1|"+chainId+"|"+cid)` is public from Launch, so a shared map
would be targetable by timing mints; each token instead gets a sheet of its own seed's map — no map value to snipe).

**Proofs in tests.**
- `r/engines/pafta` `TestNothingIsKnownBeforeTheReveal` (real core, two collections A and B identical except the
  creator secret, 12 of 256 minted): before Final `Salt`, `TokenSeed`, `Sheet`, `Sheets` are empty/null, TokenTraits is
  `Unrevealed`, TokenURI is core's placeholder **and byte-identical for A and B**, and for every guessed seed the
  engine's Render/Traits with the real cid equal the standalone render (the collection adds nothing). After the
  reveal: `TokenURI(A, 1)` = `SheetSVG(seed, Placement(A, 1, salt))`, the Sheet trait = the placed code, the two
  collections get different maps and sheets, a forged seed is not placed, `Sheets` lists the 12 minted tokens.
- `TestOpenModeIsNotPlaced`: open collection renders standalone, `Sheet`/`Sheets` null.
- `TestLaunchNeeds256` / `TestCheckLaunchSupply`: Launch with any supply but 256 is refused by the engine.
- Art: `TestPlacementIsABijection`, `TestPlacementDependsOnTheSalt` (64 salts → 64 maps, token 1 on ≥ 48 distinct
  sheets), `TestTokenSeedOnlyDecoratesTheSheet`; TS: the same plus "max 4 hits of one sheet over 64 salts".

## Seams
- One global elevation field: value noise (6 octaves, cell sizes 96…3 lattice units, node values scaled by amplitude,
  smoothstep Q10) + the landform's large-scale shape, sampled at world lattice points; a sheet is 24 × 24 cells of
  20 px (480 px face) plus a one-cell margin.
- Fills (deep sea, land, 500/1000/1500 m tints, woodland, hill shading) are per-cell marching-squares polygons on the
  sheet's own cells; crossings are computed from the edge's canonical end and clamped to 1..19 px (never onto a
  corner), so two sheets cover exactly the same intervals of their shared edge. Strokes (coast + water lining,
  bathymetry, 100 m / 500 m contours) are traced over the margin too, so a stroke near an edge is drawn by both sheets.
  Patterns (hatching 8 px, woodland 12 px) and the km grid (120 px) divide 480, so they continue across sheets.
- **Tests:** Gno `TestSeamlessLattice` compares the shared lattice columns/rows (incl. margin) on all **480** interior
  edges (16·15 horizontal + 15·16 vertical; "2×255" in the task counted row wraps that are not neighbours) for 2 maps ×
  2 landforms. TS "joins every pair of neighbouring sheets" parses the **rendered SVG** of all 256 sheets of 5 maps
  (all 4 landforms and palettes): for every one of the 480 edges each fill layer covers the same intervals of the
  shared edge and every stroke layer has the same vertices in the shared margin strip. Byte-identity (goldens)
  carries this to the Gno output. (The first version failed this test on sub-pixel slivers from crossings rounded onto
  a corner; fixed by the clamp.)
- Token marks (peak, settlement + name, landmark, rose) and soundings stay ≥ 2 cells inside the face.

## Traits (8 types, static) and weights
Distribution over 40 maps × 256 placed sheets (default params), `%`:

| Type | Values |
|---|---|
| Sheet | A1 … P16 (row letter + column); unique within a collection |
| Terrain | Coast 44.0 · Open Sea 35.6 · Inland 20.0 · Islet 0.3 (whole island inside the sheet) · Lake 0.2 (water enclosed by land) |
| Relief | Hills 23.4 · Open Water 17.1 · Lowland 15.2 · Uplands 12.6 · Deep Water 10.8 · Mountains 9.7 · Shoals 7.7 · High Peaks 3.5 |
| Settlement | None 53.0 · Hamlet 19.2 · Village 15.0 · Town 9.2 · Port 3.5 (weights Hamlet 40 / Village 38 / Town 22 on 20–300 m ground; coastal Village/Town → Port) |
| Landmark | None 78.4 · Wreck 6.1 · Ruins 4.2 · Castle 3.6 · Lighthouse 3.5 · Windmill 2.6 · Treasure 1.6 (weights 60/9/8/8/7/5/3; "None" also when the sheet has no fitting ground) |
| Palette | Survey 35 · Atlas 25 · Admiralty 25 · Antique 15 (per map, so one value per collection unless pinned) |
| Landform | Island 40 · Archipelago 25 · Mainland Coast 20 · Inland Sea 15 (per map) |
| Rarity | Common 73.0 · Uncommon 19.6 · Rare 6.4 · Legendary 1.0 · Mythic < 0.1 (score: Islet/Lake 4, Open Sea/Coast 1; High Peaks 3, Mountains 2, Uplands/Deep Water 1; Treasure 5, Lighthouse/Wreck/Castle 3, Ruins/Windmill 2; Port/Town 1; cuts 3/5/7/9) |

Rarity is mostly natural (the terrain of the sheet), and it is fixed only at the reveal — nobody can buy "the summit".

## Params (Studio)
Schema (`pafta.ParamsSchema`): `palette` ∈ Seeded, Survey, Atlas, Admiralty, Antique; `landform` ∈ Seeded, Island,
Archipelago, Mainland Coast, Inland Sea; defaults "Seeded". `ValidateParams` accepts `""` and exactly
`{"palette":"<enum>","landform":"<enum>"}`; `DefaultParams` renders like `""`. Pins apply after all map draws (the
other traits do not move; tested). Params are collection-wide, so all 256 sheets keep the same look.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| 10,000 standalone sample seeds (native Go build = Gno code) | 6,393 | 11,493 | 15,581 | **18,224** (SampleSeed(9885)) |
| 40 maps × 256 placed sheets | 4,671 | 9,052 | 15,239 | **17,660** (map `pafta-map|29`, B3) |
| TS test: 1,024 standalone + 512 placed (all palettes/landforms) through `svgProblem(svg, 28672)` | — | ≤ 15,000 (asserted) | — | ≤ 20,000 (asserted) |
| Gno `TestAllowlistAndSizes` (32 renders through `engine.CheckSVG`) | 5,969 | 11,201 | — | 15,315 |

Manifest `MaxSVGBytes` = 28,672 (brief cap; 1.57× the measured max).

## Gas (test VM, gno v1.7.0, tree `gno-eng-pafta`, run `eng-pafta-12`, rc 0)
| What | Filetest | Gas | minus baseline |
|---|---|---|---|
| Art baseline | `p/art/pafta/v1/z0_baseline` | 1,398,752 | — |
| Register engine side (ValidateParams + sample render + CheckSVG + Traits) | `z1_register` | 260,913,525 | 259.5M |
| Worst standalone render + CheckSVG (SampleSeed(9885), 18,224 B) | `z2_worst_render` | 275,061,728 | 273.7M |
| Worst placed sheet + Placement + CheckSVG (17,660 B) | `z3_worst_tokenuri` | 266,582,961 | 265.2M |
| Placed traits (Placement + survey) | `z4_traits` | 42,544,727 | 41.1M |
| Adapter baseline | `r/engines/pafta/z0_baseline` | 570,735 | — |
| **Register through the adapter** | `z1_register_gas` | 271,395,711 | **270.8M** (budget 350M) |
| **Worst RenderWith** (Render + CheckSVG + base64) | `z2_worst_renderwith_gas` − z1 | 613,965,579 | **342.6M** (budget 1.0B) |
| **Placed TokenURI on the real core**, token 1 (7.5 KB sheet) | `z3_tokenuri_gas` − `z4_lifecycle_base` | 477,542,438 − 288,738,099 | **188.8M** |
| Worst placed TokenURI (estimate: z3 art 265.2M + core's per-byte overhead ≈ 70M from z2 + Info/seed check) | — | — | **≈ 0.35B** (hypothesis; < 1.0B) |

Storage per Register: core +7,625 B, adapter +179 B. The p/ package itself stores ≈ 162 KB (source + the 1,041-entry
number table). On chain add tx overhead and package loading (≈ +25–30M per Register on sinopia3; hypothesis for
sinopia4). How it fits: the first port was 1.3B per Register; component probes showed number formatting
(`strconv`/`strings.Builder`), per-cell calls and per-level contour passes dominate, so the render uses a precomputed
number table with plain concatenation, separable noise with pre-scaled nodes, a 16 × 16 index map from the three
coarsest octaves, one multi-band region pass and one multi-level contour pass, and a single (shadow) hill-shade layer.

## Golden vectors
35 rows (SampleInput ± canonical defaults, SampleSeed(0..12), largest standalone of 10,000, empty seed, non-hex
seed `çü|pafta`, 6 params rows, the largest placed sheet, placed sheets that cover every value of every trait) +
6 placement vectors (cid, salt, tid → mapSeed, tile). Same tables in `realms/p/art/pafta/v1/pafta_test.gno`
(`golden`, `placements`) and `frontend/src/engines/pafta.test.ts` (`GOLDEN`, `PLACEMENTS`). Before the Gno run a native
Go build of `pafta.gno` matched the TS twin on 600 mixed standalone/placed inputs (traits, length, sha256).

## Tests run
- Gno (`TREE=gno-eng-pafta`, base packages `types/v2`, `engine/v2`, `safe/v2`, `media/v2`, `r/core`
  synced from this repo first): run `eng-pafta-12`: `gno lint` clean, `p/art/pafta/v1` ok (14 tests + 5 filetests),
  `r/engines/pafta` ok (7 tests + 5 filetests), **rc 0**.
- Frontend: `npx vitest run src/engines/pafta.test.ts` 44/44 passed; `npm run lint` clean (whole repo at the time of
  the run); `npm run typecheck` clean.

## Open issues / hypothesis
- Sheets render text in system fonts (Georgia); filters (paper grain) per browser. Not checked in wallets.
- Unsold sheets (sale ends below 256) and burned tokens leave holes in the map; the composite view should draw them
  as blank "unsurveyed" squares.
- Gas locks are exact for gno v1.7.0; re-pin with `-update-golden-tests` if the VM changes.

## Integration
> **Core-final round 2026-11-12** ([../mainnet/core-final-round.md](../mainnet/core-final-round.md)): item 8 is
> resolved. The adapter implements `engine.LaunchGate` — `GateLaunch` refuses `ModeOpen` ("launch refused by engine:
> pafta: a Pafta map stays hidden until the reveal…"), so every Pafta collection is a 256-sheet commit-reveal one — and
> `placed()` takes the salt from `engine.Input.Salt` instead of reading `core.Info` back (`Sheet`/`Sheets` still read
> `core.Info`: they have no engine input). Art package, fingerprint and goldens unchanged.
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is for the integration step (shared files this task must not edit):
1. **Fingerprint reservation:** `realms/r/core/config.gno` `reservedFingerprints` += `{name: "pafta", fingerprint:
   "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7", author: platformAuthor}`; then in
   `realms/r/engines/pafta/pafta_test.gno` the squatter error becomes `"is reserved for"` and `TestFingerprint`
   already accepts a reserved author; re-pin `z1_register_gas` / `z2` / `z3` / `z4` (reservation path changes gas slightly).
2. `realms/r/core/config.gno` `staticDeniedRealms`: add `engines/pafta`.
3. `docs/engines/README.md`: row `Pafta | pafta.md | p/art/pafta/v1 | r/engines/pafta | palette, landform | ecba9be9…c4d7 |
   28,672 | — | 270.8M | 1 %`, with the note "collection engine: maxSupply 256, sheet placed after the reveal".
4. **Deploy profile** (`deploy/realms/<chain>.json`): engine `pafta`, **policy `closed`** (signature engine), author =
   engine-author key, `AuthorFeeBps` 100, `registerGas` ≈ 450M (1.5 × 270.8M + 30M; hypothesis for on-chain).
   Launch Pafta collections in **reveal mode with the beacon** and **maxSupply 256** (the mint UI should preset both).
5. **Deploy wave:** `p/art/pafta/v1` (imports `engine/v2`, `media/v2`, `safe/v2`, `errors`, `strconv`, `strings`) after
   those packages; `r/engines/pafta` (imports the art package, `engine/v2`, `safe/v2`, `types/v2`, `r/core`) after core;
   then `Register` signed by the engine-author key, then `ClaimEngine`.
6. **Frontend (`bundled.ts`, `localArt.ts`, reader/gallery untouched here).** `EngineTwin.render(seed, params)` has no
   collection inputs, and Pafta's token art is not a function of (seed, params):
   - Add Pafta to `ENGINE_TWINS` for **Studio / RenderWith only**: `paramsSchema: PAFTA_PARAMS_SCHEMA`,
     `validateParams: validatePaftaParams`, `render: (s, p) => paftaSvg(s, p)`, `traits: (s, p) => paftaTraitList(s, p)`
     (= core.RenderWith / EngineTraits; fingerprint table in `bundled.test.ts`).
   - Token art (`localArt.ts` trust): **do not** stand the twin's `render(seed, params)` in for TokenURI of a Pafta
     collection. Either treat the engine like a living one (always the chain's TokenURI), or extend `EngineTwin` with
     an optional `renderToken(seed, params, {cid, tid, salt, mode})` that, for a Final reveal-mode collection, calls
     `paftaPlacement(cid, tid, salt)` (salt = `core.Salt(cid)` or Provenance `salt`; async: sha256 + Feistel) and
     `paftaSheetSvg(seed, params, place)` / `paftaSheetTraits(…)`; open mode and anything else → `paftaSvg`. The
     background compare with the chain's TokenURI stays as for other engines.
   - `frontend/scripts/twin-check.mjs` / `e2e-onyx.sh engine pafta`: the same placed path (needs cid, tid,
     salt) — a free 256-supply collection, reveal, compare all minted tokens.
7. **Whole-map view (reader/gallery, design only):** after Final, `pafta.Sheets(cid)` returns
   `{"cid","mapSeed","tiles":[tid or "" for sheets 0..255]}` (row-major, 16 × 16) and `pafta.Sheet(cid, tid)` returns
   `{"tile","sheet","col","row"}`; before Final both are `null`. Each sheet's map face is the box x 40, y 96, 480 × 480
   of the 560 × 660 SVG (`art.MapX/MapY/MapSize`, TS `PAFTA_MAP_BOX`), so a composite needs no new rendering: place
   each token's TokenURI in a 16 × 16 grid cropped to that box — HTML: a square cell with `overflow:hidden` and the
   image at width 116.67 %, left −8.33 %, top −20 % of the cell; or an inline `<svg viewBox="40 96 480 480">` per cell
   — and draw "unsurveyed" blanks for empty tiles. Prefer integer device-pixel cell sizes (multiples of 6 px) to avoid
   hairlines between images. The frontend can also render the faces locally with the twin (`paftaSheetSvg` + the
   placement), e.g. for a zoomable map; the on-chain gnoweb reader can list the grid as a table of sheet links.
8. **Core API notes (no change made):**
   - `CheckLaunch(cid, params, maxSupply)` cannot see the launch **mode** (core sets `c.mode` after calling it), so the
     engine cannot refuse an open launch; it renders open collections standalone instead. If core later passes the
     mode (or stores it before `checkLaunch`), Pafta should refuse `ModeOpen`. Until then the closed policy (only the
     author key creates Pafta collections) and the deploy profile keep it in reveal mode.
   - The engine `Input` has no collection-level revealed seed; the adapter reads `core.Info(cid)` (salt, mode, state,
     params, supply) on every placed Render/Traits, as `r/engines/upload` does. A `Salt` field in `engine.Input`
     (empty before Final) would remove that read-back; not needed for correctness.
