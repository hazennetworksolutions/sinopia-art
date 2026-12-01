# Giornate II ("Wall Scenes") — engine notes

*2026-11-11. Port of the art-direction prototype "Giornate v2 · Duvar Sahnesi" (internal art-direction gallery)
to a frozen Gno art package, a stateless adapter and a byte-identical TypeScript twin, on the sinopia4 core (engine/v2).
Nothing deployed, no transaction, no key, no commit.*

## Files

| What | Path (relative to `platform/`) |
|---|---|
| Art package (frozen `p/`) | `realms/p/art/giornate/v2/giornate.gno` (`gno.land/p/g1jz6j9…ul06/sinopia/art/giornate/v2`) |
| Gno tests | `realms/p/art/giornate/v2/giornate_test.gno`; gas filetests `z1…z5_*_filetest.gno` |
| Adapter realm | `realms/r/engines/giornatev2/{giornatev2,config}.gno` (`gno.land/r/g1jz6j9…ul06/sinopia/engines/giornatev2`) + `giornatev2_test.gno`, `z0…z3_*_filetest.gno` |
| TS twin | `frontend/src/engines/giornatev2.ts` + `giornatev2.test.ts` |
| Golden vectors | `golden` in `giornate_test.gno` = `GOLDEN` in `giornatev2.test.ts` (35 rows) |

The v1 packages (`art/giornate/v1`, `engines/giornate`) are untouched (they back live sinopia3 collections; fingerprint
`44ec27ea…0e2e` stays reserved for v1).

## What the engine does

A 600 × 800 fresco wall (inner picture 40…560 × 40…760, a painted geometric border around it). The scene is built as a list
of *parts*; each part is one element in `<defs>` (`q0`, `q1`, …) and is drawn by `<use>`:

- **Sinopia layer** (shown where the wall is not painted yet): arriccio colour + an `feTurbulence` plaster texture, the
  squaring grid (52 px), centre axis and horizon line, then every part outlined in red ochre `#a8432c` — once at full
  strength and once as a faint "searching" double (`translate(3 -2)`), draperies hatched (`pattern` rotated 35°). The
  outlines live in one `<g id="sn">` used twice, so the double costs ~80 bytes. Hills draw only their ridge line
  (sinopia-only *sketch* parts). Sky: Starry Vault leaves red star marks, Gold Ground the red bole wash laid under gold.
  Spolvero: dotted strokes (`stroke-dasharray="1.2 4"`), no double.
- **Painted layer** (clipped to the finished day-patches): intonaco ground, every part filled with soft dark contours,
  gold haloes with dotted punchwork, the border; seams between days as a light lip + dark line; "today's giornata" (the
  last painted patch) slightly darker, still wet.
- **Day-patches**: v1's integer subdivision (always cut the largest convex patch through its jittered centroid), on the
  600 × 800 wall; patches are painted top-down (centroid y + jitter, stable insertion sort). The drawn count always equals
  the bucket's draw (40,000 seeds checked locally; `TestPatchCounts` in Gno).
- **Scenes**: Procession (4–6 figures), Gathering (5–7 in two rows), Encounter (2–3 + 2–3 at a city gate), Annunciation
  (winged angel with a lily, the Virgin with a book under a loggia, three gold rays and a dove), Lone Figure (one
  monumental haloed saint, the town beside it), Landscape (road, chapel, 4–7 trees in depth, vineyard rows, birds).
  Figures: shadow, optional wings, halo, neck, robe, mantle (left or right), folds, head, hair (5 colours), face, an
  attribute (book, staff, flower, scroll or none) and a hand. Hill town with a campanile on the far hill.
- **Condition**: Craquelure = a crack-network filter over the whole wall (viewer-side, ~0.5 KB). Lacunae = 1–3 losses
  (Ruined: 3–5 losses + cracks): a `mask` cuts them out of the painted layer so the **sinopia shows through**, a light
  rim marks the broken intonaco, and the core of each loss shows the bare wall (visible at every stage).
- **Pentimento**: one figure's robe and head redrawn in red, shifted 20–44 px, over the paint (visible even when
  Finished); in a Landscape an abandoned figure outline.

### Changes vs the prototype (deliberate)
1. PRNG = v1's FNV-1a + splitmix64 with `seed|traits` / `seed|art` streams (brief: same pattern as v1); the prototype's
   mulberry32 is gone, so pictures differ from the gallery for the same seed. Integer maths only (64-step quarter-sine
   table, truncating division); the prototype's fractional factors became integer ratios.
2. ≤ 8 trait types: the prototype's Figure (count), Halo and Event traits were folded: haloes are an art draw,
   Pentimento moved into **Drawing**, the winged figure became the rare **Annunciation** scene.
3. Honest hidden traits (v1 lesson): Pure Sinopia → Pigments `Unpainted`, Giornate `None`; Finished with an intact or
   only cracked wall and no pentimento → Drawing `Covered`. Hidden traits score 0. The sky stays visible in a pure
   sinopia (red stars / bole wash), lacunae stay visible at every stage (bare-wall cores), Pentimento shows through paint.
4. Lacunae reveal the sinopia (mask) instead of flat patches; hills draw ridge lines only in the sinopia; parts are
   defined once and drawn twice with `<use>` (size); added cast shadows, noses, gold rays + dove, chapel/vineyard/birds,
   town beside the lone saint, near trees larger; plaster texture also over the paint (`opacity .3`).
5. Giornate trait = bucket only (`Few/Several/Many/Countless`), never the exact count (Traits never renders).

## Manifest

- Name `Giornate II`, version `2.0.0`, license `CC-BY-NC-4.0`, kind `svg`, `Living=false`, `MaxSVGBytes` **28,672**.
- Description: "A fresco wall with a real scene, caught mid-work: finished day-patches (giornate) in pigment, the rest still
  in the red sinopia underdrawing the platform is named after."
- Trait types (order): `Scene, Pigments, Sky, Completion, Giornate, Drawing, Condition, Rarity` (8).
- Author/fee from the adapter's `config.gno` (`// stage:engineAuthor`, `AuthorFeeBps = 100`).

## Traits and rarity (10,000 sample seeds, default params; Go transcription = TS twin)

| Trait | Values (weight %, score) | Measured % |
|---|---|---|
| Scene | Procession 24/0, Gathering 22/0, Encounter 20/0, Annunciation 8/3, Lone Figure 14/2, Landscape 12/2 | 24.2 / 21.8 / 20.2 / 8.2 / 14.0 / 11.7 |
| Pigments | Terra Verde 18/0, Lapis & Ochre 17/0, Cinnabar 15/0, Pompeian 13/1, Umber 14/0, Rose Madder 13/1, Verdaccio 10/2; `Unpainted` (Pure Sinopia) | 17.1 / 15.7 / 14.0 / 12.1 / 13.5 / 11.9 / 9.4 / 6.1 |
| Sky | Clear Sky 40/0, Starry Vault 36/1, Gold Ground 24/2 | 40.5 / 36.1 / 23.4 |
| Completion | Pure Sinopia 6/3, Fresh Start 16/1, Half Wall 26/0, Advanced 26/0, Nearly Done 18/1, Finished 8/2 | 6.1 / 16.1 / 25.3 / 25.6 / 18.4 / 8.4 |
| Giornate | Few 18/1 (6–9 patches), Several 34/0 (10–14), Many 32/0 (15–20), Countless 16/1 (21–28); `None` (Pure Sinopia) | 16.9 / 31.6 / 30.0 / 15.3 / 6.1 |
| Drawing | Sinopia Line 72/0, Spolvero 16/2, Pentimento 12/3; `Covered` (hidden) | 67.8 / 15.1 / 11.8 / 5.2 |
| Condition | Intact 40/0, Craquelure 30/0, Lacunae 20/1, Ruined 10/2 | 40.0 / 29.7 / 19.7 / 10.6 |
| **Rarity** | Common 0–2, Uncommon 3–4, Rare 5–6, Legendary 7–8, Mythic ≥ 9 | **24.0 / 35.6 / 26.5 / 10.8 / 3.0** |

Gno, 1,000 seeds (`TestTraitDistribution`): Common 240 / Uncommon 352 / Rare 265 / Legendary 111 / Mythic 32.
Score = sum of the seed-chosen, visible traits (a trait pinned by params or hidden by the stage scores 0). At supply 64:
≈ 15 / 23 / 17 / 7 / 2. Traits = 7 table draws + a score, never geometry.

## Params (no-code engine)

`""` is the showcase look. Schema (`GIORNATEV2_PARAMS_SCHEMA` in TS), canonical order `palette, scene, sky, stage`:

| key | values | default |
|---|---|---|
| `palette` (title Pigments) | `Seeded` + the 7 pigment names | `Seeded` |
| `scene` | `Seeded`, Procession, Gathering, Encounter, Annunciation, Lone Figure, Landscape | `Seeded` |
| `sky` | `Seeded`, Clear Sky, Starry Vault, Gold Ground | `Seeded` |
| `stage` (title Completion) | `Seeded`, Pure Sinopia, Fresh Start, Half Wall, Advanced, Nearly Done, Finished | `Seeded` |

`ValidateParams` accepts `""` and exactly `{"palette":"…","scene":"…","sky":"…","stage":"…"}` (no whitespace, no escapes,
no extra keys); all-`Seeded` renders byte-identical to `""` (Gno + vitest). Params override after all seven draws, so the
seed's other traits never move. Example collections: "Cartoons" (`stage=Pure Sinopia`), an Annunciation chapel in Gold
Ground, Starry Vault processions.

## Sizes (bytes)

| Set | min | median | p99 | max |
|---|---|---|---|---|
| Default, 10,000 sample seeds (Go = TS) | 4,015 | 12,217 | 17,607 | 19,212 |
| Gno `TestAllowlistAndSizes`, 300 default seeds through `engine.CheckSVG` | 4,525 | 10,985 | 17,553 | 18,891 |
| Default, 50,000 sample seeds | | | | **19,382** (SampleSeed(41700), Gathering) |
| Params grid (2 palettes × 7 scenes × 4 skies × 7 stages × 300 seeds) | | | | 19,042 |
| Gathering × sky × stage, 20,000 seeds each | | | | **19,997** (`a7e96ba4…`, Starry Vault, Nearly Done) |

Theoretical worst ≈ 21 KB (7-figure Gathering, all attributes, Ruined, Countless). `MaxSVGBytes` 28,672 = 1.43× the
measured max, inside the 28 KB budget. Allowlist: every render passes `p/safe/v2` — Gno `engine.CheckSVG` on 300 default
seeds + 5 params sets × 30 + conformance; TS `assertSvg` twin on 1,200 renders in vitest (900 default + 300 params), and
locally (node, `assertSvg.ts`) on 5,000 default seeds: 0 problems, max 19,212 B.

## Gas (gno v1.7.0, test VM, `gno-eng-giornatev2`)

Runs `eng-giornatev2-3` (measure) and `eng-giornatev2-4` (pinned `// Gas:` locks, all green). Whole-program filetest gas.

| Measurement | Gas | Budget |
|---|---|---|
| Art z1: sample render + `CheckSVG` (safe/v2) + `Traits` (engine side of Register), 5,433 B | 42.0M | |
| Art z2: worst default render (19,382 B) + `CheckSVG` + `Traits` | 158.8M | |
| Art z3: worst params render (19,997 B) + `CheckSVG` + `Traits` | 166.5M | |
| Art z4 − z5: `Traits` per token ((65.69M − 14.65M) / 100) | **0.51M** | ≤ 6M/token (TraitCounts 500 → ≈ 255M engine share) |
| Adapter z0 baseline | 0.56M | |
| **Register** (adapter z1 − z0: Manifest, ValidateParams, sample Render, CheckSVG, Traits, sha256, record write) | **56.8M** | ≤ 350M |
| **Worst TokenURI through the adapter**: `core.RenderWith` of the worst params render (z2 − z1: Render + CheckSVG + base64 data URI) | **240.6M** | ≤ 1,000M |
| Same for the worst default render (z3 − z1) | 230.5M | ≤ 1,000M |
| Storage: p/ package +83.7 KB; per Register core +8.0 KB, adapter +178 B | | |

- `TokenURI` adds core's token/collection reads on top of `RenderWith` (a few M, hypothesis); headroom ≈ 4× on the 1B
  target and ≈ 12× on the 3B query cap. Rate ≈ 12k gas per output byte all-in (render + check + base64).
- The `// Gas:` lines are exact regression locks: a gno build with other op costs fails them on purpose (re-measure,
  re-pin). Gno: art package 11 tests + 5 filetests, adapter 4 tests + 4 filetests, `gno lint` clean.

## Fingerprint

Sample render (`SampleInput()`, params `""`): 5,433 B, sha256 **`d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1`**
(Landscape, Terra Verde, Starry Vault, Finished, Many, Covered, Intact, Rare). Printed by `TestFingerprint` (art) and the
adapter's `TestFingerprint`; equal in the Gno goldens and the TS twin.

## Determinism / twin

- TS twin `giornatev2Svg(seed, params)`, `giornatev2Traits`, `giornatev2TraitSet`, `validateGiornatev2Params`,
  `render(seed, params) → {svg, traits}`, `GIORNATEV2_TRAIT_TYPES`, `GIORNATEV2_PARAMS_SCHEMA`.
- A Go transcription of the Gno source (stub `engine` package) matched the TS twin byte for byte on 6,000 default seeds
  and 7 params sets × 1,500 seeds (16,500 renders, sha256 + traits). The Gno run recomputes all 35 goldens.
- `vitest run src/engines/giornatev2.test.ts`: 41 tests green; `npm run typecheck` clean; `npm run lint` clean for these
  files (one error in another agent's `rubricav2.ts`, `prefer-const` at 538 — not mine, not touched).

## Integration (for the integration step; shared files I did not edit)
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).

1. **Fingerprint reservation** — `realms/r/core/config.gno` `reservedFingerprints`: add
   `{"giornatev2", "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1", platformAuthor}` (before any deploy:
   I-14 squat protection). The adapter test already accepts both states (`reservation` `"source"` when reserved, `""`
   when not; `ReservedAuthor(fp)` must then equal `author`).
2. **Static denied payees** — core `staticDeniedRealms`: add `engines/giornatev2`.
3. **Registry / site** — `frontend/src/engines/bundled.ts` `ENGINE_TWINS[platformEngineId("giornatev2")]`:
   `{ paramsSchema: GIORNATEV2_PARAMS_SCHEMA, validateParams: validateGiornatev2Params, render: (s, p) => giornatev2Svg(s, p), traits: (s, p) => giornatev2Traits(s, p) }`;
   `bundled.test.ts` fingerprint table; `docs/engines/README.md` row (Giornate II, `p/art/giornate/v2`,
   `r/engines/giornatev2`, params palette/scene/sky/stage, fp above, MaxSVGBytes 28,672, fee 1 %).
4. **Policy** — intended `closed` (signature engine; the platform's namesake). Deploy profile
   `engines.giornatev2.policy = "closed"` (core default; nothing to open).
5. **Register gas** — test VM 56.8M (+25–30M tx overhead on chain, hypothesis); profile `registerGas` ≈ 120M (≈ 1.5× + 30M).
6. **Deploy wave** — p/ `art/giornate/v2` (needs `engine/v2`, `safe/v2` live) right before the adapter
   `engines/giornatev2` (needs core), then `register giornatev2` signed by the engine-author key, then `ClaimEngine`.
   p/ source ≈ 40 KB (`giornate.gno`); storage deposit hypothesis ≈ 3 × source.
7. **Showcase sale** — keep v1's premium character: supply 64, Dutch auction (v1: 250 → 80 GNOT on testnet), author-only
   collection (closed policy). Suggested chapters via params: an Annunciation/Gold Ground set, a Pure Sinopia "cartoons" set.
8. No core API need: static engine (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`), not living, no chain input.

## Open issues / hypothesis

- Chain gas = test-VM gas (same v1.7.0 op table), plus tx overhead (+25–30M on Register, hypothesis from sinopia3).
- Filters (`feTurbulence` plaster, crack network), `mask` and `<use>` inside `clipPath`/`mask` render in the viewer's
  browser; checked in WebKit (QuickLook) only. Wallets that disable filters show the wall without texture/cracks (the
  art stays legible).
- The QuickLook previews used for art review are in the agent scratchpad, not in the repo.
