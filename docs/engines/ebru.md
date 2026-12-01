# Ebru engine — integrator notes

*2026-11-11. New engine (engine/v2, sinopia4). Port of the "Ebru · computing on water" prototype in the engine gallery
(internal art-direction gallery) to a frozen Gno art package, a stateless adapter and a
byte-identical TypeScript twin. Measured first, then redesigned for the gas budget. Nothing deployed, no transaction,
no key, no commit.*

## Files
| Path | What |
|---|---|
| `realms/p/art/ebru/v1/ebru.gno` | Engine: Manifest, ParseParams/ValidateParams, Traits/TraitsOf, Render/SVG, the bath simulation |
| `realms/p/art/ebru/v1/ebru_test.gno` | 33 golden vectors (+ allowlist and trait marks per row), fingerprint, Conformance, manifest, params accept/reject (66 canonical forms), params pin, integer tables, trait distribution, collisions |
| `realms/p/art/ebru/v1/z0..z4_*_filetest.gno` | Gas locks: baseline, Register engine side, worst raw render, worst TokenURI engine side, Traits |
| `realms/r/engines/ebru/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100; seven engine/v2 methods; `Register`), test (conformance, static engine, fingerprint, author-only Register, Claim, policy closed, RenderWith/EngineTraits with params), gas filetests z0/z1 (Register) and z2 (Register + worst RenderWith) |
| `frontend/src/engines/ebru.ts`, `ebru.test.ts` | TS twin: `renderEbru(seed, params) -> {svg, traits}`, `ebruSvg`, `ebruTraits`, `ebruTraitList`, `ebruTraitString`, `parseEbruParams`, `validateEbruParams`, `EBRU_PARAMS_SCHEMA`, `EBRU_DEFAULT_PARAMS`, `EBRU_TRAIT_TYPES` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/ebru/v1`,
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/ebru` (engine id; staging rewrites `sinopia`).

## Fingerprint
Sample render (`SampleInput()`, params `""`): **10,570 B, sha256 `bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8`**
(Battal / Spring / Celadon / Small / Still / Clean / Full Sheet / Common). Printed and asserted by the art test
(`TestFingerprint`), the adapter test and the TS twin test. Not yet in core's reserved table (see Integration).

## Measure first: what the prototype cost, and the redesign
All numbers are the raw `Render` of the worst seeds on the test VM (gno v1.7.0, `gno-eng-ebru`).

| Version | Battal | Taraklı | Hatip | Bülbül Yuvası | Çiçekli / Şal | Verdict |
|---|---|---|---|---|---|---|
| Prototype, ported 1:1 (two `isqrt` per point per drop, 2 refinement passes per drop, one pass per tine, 3,600 points) — run `eng-ebru-1` | 3.31B | 4.02B | — | 4.90B | — | 3.3–4.9× over |
| v1: factor table, one comb pass per comb, margin pruning | 1.40B | 1.37B | 2.88B | 1.49B | — | over |
| v2: drop influence cut at 4r + bbox culling, refinement only near the drop | 0.50B | 0.72B | 0.92B | 0.86B | 0.96B | too close |
| v3 (shipped): 3r influence, fewer circle points, 2,800-point budget, inlined hot paths, even disc refinement, stroke culling, trimmed Small stones | 0.42B | 0.52B | 0.51B | 0.55B | 0.58B / **0.583B** | **in budget** |

Micro-benchmarks behind the redesign (`eng-ebru-4`, `eng-ebru-6`, per point on the test VM): an empty `for` loop
iteration ≈ 3.6k gas, read + write back ≈ 5.4k, the drop core ≈ 8–11k; a function call (`zone`, `num`) ≈ 6–7k;
`append([]byte, string...)` ≈ 23k per call (never used); string `+=` of short pieces ≈ 2.8k. `CheckSVG` (safe/v2)
costs only ~0.5k gas/B. So the cost is points × passes, not output bytes.

Trade-offs (deliberate, all visible only on close inspection):
1. **Drop stretch from a table.** `flut[t] = sqrt(1024/(t+½))` (Q12) for the bucket `t = ⌊1024·d²/(d²+r²)⌋`;
   exact `isqrt` below bucket 32 (points within ~0.18r of the centre). Error ≤ ~0.5 px at 600 px distance.
2. **Local drops.** A drop pushes paint only within 3r: the exact area-preserving stretch up to 1.5r, then the push
   fades linearly in d² to 0 at 3r. Far paint no longer drifts by a few px; the packing of stones and veins looks
   the same (contact sheets compared at every step). Polygons whose box misses the 3r box are skipped (exact).
3. **Refinement only within 1.5r** (one compare per point instead of an L1 test), inside the point budget.
4. **Combs are tables.** Parallel tines commute, so a whole comb is one pass: `y += T[x]` (gelgit), `x += T[y]`
   (tarak), `x += T[y − wave(x)]` (şal). Each tine's drag `z·λ/(d+λ)` is tapered to 0 at 3 (gelgit) or 2 (tarak)
   tine spacings. Table index is the pixel (≤ ~0.9 px error on the steepest part).
5. **Margin pruning.** Runs of points beyond one edge of a 160 px margin keep only their end points (exact: drops
   only move outside points further out; the combs move them parallel to that edge).
6. **Point budget 2,800** (Bülbül Yuvası reserves 1,400 for its spirals; a counting pass spreads them evenly over
   the 12 discs). Circles: r/4 points (first stones), r/3 (second), fixed counts for motifs.
7. **Fewer drops:** Small stones 24 + 12 (prototype up to 30–34 rows), Battal's last sprinkle 5–8, Hatip ≤ 9 motifs.

## How it draws (technical)
- Canvas 600×800 (a marbled sheet). RNG = every Sinopia engine's (FNV-1a over the seed, splitmix64); traits from
  `seed|traits` (seven table draws, never renders), art from `seed|art`. Coordinates are px × 8 (Q8). Integer maths
  only; Go truncating `/` (`Math.trunc` in TS); the 256-step Q10 sine table built from the quarter wave every engine
  uses; `isqrt` bit by bit.
- **Bath.** Every drop is a polygon (painter's order = drop order: a later drop sits inside the paint it pushed).
  `drop` → push the existing boundaries (above) → float a new circle. `resample` prunes margin runs and halves long
  edges inside the budget; it runs after each stone layer and between gelgit half-strokes.
- **Patterns.** Battal: two stone layers (big, then half-size in between) + a sprinkle of small drops. Gelgit: stones,
  then a stylus back and forth along lines 34–46 px apart (alternate directions, drag 110–150 px, applied as two
  half strokes with a resample between). Taraklı: gelgit + a fine one-way comb across (22–28 px teeth). Şal: gelgit
  + a wide comb across whose teeth follow a sine wave (amplitude 16–26 px, period 70–110 px). Hatip: lighter stones,
  then 2–3 × 3 motifs of four concentric drops, each pulled through by a stylus stroke (all down or all up), giving
  hearts. Bülbül Yuvası: stones + gelgit, then 3 × 4 stylus spirals (each turns the paint by
  `a·(1−d²/R²)²`, 0.6–0.9 turn, all one way). Çiçekli: lighter stones, then 3–4 tulips: stem and two leaf drops in
  the palette's leaf paint, a cup of three drops; three upward strokes make the petal tips, a long downward stroke
  the stem, two upward strokes the leaves.
- **Output.** Each polygon is rounded to px, steps under 2 px are merged, then written as one relative path
  (`M x y l dx dy…z`, a minus sign doubles as a separator). Paint group: `feTurbulence` + `feDisplacementMap`
  (scale 5) for the soft edges of paint on water, a faint dark outline; paper grain overlay. Neftli: a turbulence
  threshold filter punches small cells in the paint. Zerefşan: two rotated dot patterns in gold. Cetvel: double gold
  rule. Kenar: a plain 360×480 field ruled in gold with gilt corner pieces (köşebent), the ebru as its margin.
  No `mix-blend-mode`, no images, no style; passes `p/safe/v2`.

## Traits (8 types, static) and weights
Distribution over 10,000 `SampleSeed`s (TS twin), `%`:

| Type | Values (weight → measured %) |
|---|---|
| Pattern | Battal 24 → 24.3 · Gelgit 18 → 17.4 · Taraklı 15 → 15.3 · Şal 13 → 12.9 · Hatip 12 → 12.3 · Bülbül Yuvası 10 → 10.1 · Çiçekli 8 → 7.8 |
| Palette | Lahore & Ochre 20 → 22.3 · Spring 16 → 17.8 · Earth 14 → 15.6 · Night 14 → 15.3 · Sea 13 → 14.6 · Soot & Gold 8 → 8.5 · Sinopia 5 → 5.8 |
| Ground | Cream 40.5 · Celadon 18.1 · Rose 15.8 · Mustard 13.9 · Indigo 11.7 |
| Stones | Medium 44.0 · Large 30.2 · Small 25.9 |
| Flow | Still 44.4 (Battal, Hatip, Çiçekli) · Vertical 33.2 · Horizontal 22.4 |
| Finish | Clean 71.9 · Zerefşan 14.2 · Neftli 13.9 |
| Frame | Full Sheet 72.0 · Cetvel 17.4 · Kenar 10.6 |
| Rarity | Common 44.1 · Uncommon 34.1 · Rare 16.4 · Legendary 4.7 · Mythic 0.6 |

Rarity = score from the final traits: Bülbül Yuvası/Çiçekli 3, Hatip 2, Şal 1; Sinopia 3, Soot & Gold 2; Indigo
ground 1; any finish 1; Kenar 3, Cetvel 1; tiers at 2/4/6/8. Palettes (five paints in throwing order + the leaf
paint for Çiçekli): `palettes` in `ebru.gno`. Shared full trait sets in a 512-token drop: **52** (Gno
`TestCollisions`); the art never repeats (drop positions, radii and strokes are continuous draws), but collectors
should not expect unique trait sets — a marbling engine's traits are its style, not an identity.

## Params (Studio)
Schema (`ebru.ParamsSchema`): `pattern` (enum `Seeded` + the 7 patterns) and `palette` (enum `Seeded` + the 7
palettes), both default `Seeded`. `ValidateParams` accepts `""` and exactly `{"pattern":"<enum>","palette":"<enum>"}`
(JSON.stringify, no spaces, no escapes, UTF-8 names such as `Taraklı`); `{"pattern":"Seeded","palette":"Seeded"}`
(= `DefaultParams`) renders identically to `""`. Pins apply after the trait draws, so the seed's other traits
never move (Flow becomes `Still` for Battal/Hatip/Çiçekli; Rarity is recomputed).

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| 10,000 default seeds (TS twin, all pass `assertSvg`) | 9,611 | 14,236 | 15,691 | 16,454 (SampleSeed(3609)) |
| 4,000 seeds × each pattern pinned (TS) | — | — | — | **16,697** (Şal, SampleSeed(3609)) |
| Gno golden rows (33, all through `engine.CheckSVG`) | — | — | — | 16,454 |

Manifest `MaxSVGBytes` = 28,672 (the brief's cap; 1.7× the measured max; the point budget bounds the output).

## Gas (test VM, gno v1.7.0, tree `gno-eng-ebru`, run `eng-ebru-15`, rc 0)
| What | Filetest | Gas | minus baseline |
|---|---|---|---|
| Art baseline | `p/art/ebru/v1/z0_baseline` | 1,269,157 | — |
| Register engine side (ValidateParams + sample render + CheckSVG + Traits) | `z1_register` | 216,625,679 | 215.4M |
| Worst raw render (Şal pinned, SampleSeed(3959), 15,356 B) | `z2_worst_render` | 583,546,088 | 582.3M |
| Worst TokenURI engine side (render + CheckSVG) | `z3_worst_tokenuri` | 590,869,233 | 589.6M |
| Traits (canonical params path) | `z4_traits` | 2,079,680 | 0.81M |
| Adapter baseline | `r/engines/ebru/z0_baseline` | 561,354 | — |
| **Register through the adapter** (whole call incl. record + indexes + event) | `z1_register_gas` | 228,054,701 | **227.5M** (budget 350M) |
| **Worst RenderWith through the adapter** (= TokenURI's render path: Render + CheckSVG + base64) | `z2_worst_renderwith_gas` − z1 | 876,027,220 | **648.0M** (budget 1.0B) |

Worst-seed search: 4,000 sample seeds × 7 pinned patterns scored by drop work and size in the twin, the top 11
candidates measured on the VM (`eng-ebru-10`): Şal 3959 582M, Çiçekli 1529 581M, Şal 2720 575M, Çiçekli 3329
568M, Bülbül Yuvası 3959 549M, Şal 3871 537M, Taraklı 3871 518M, Hatip 1529 512M, Hatip 3329 504M, Battal 3959
415M (Battal measured before the Small-stones trim, which only lowers it). The true maximum over all seeds is not
proven; hypothesis: ≤ ~0.62B raw (the spread between candidates is small because the point budget caps the work).
Traits per token 0.81M (reader 200–500 per query: fine). Storage: p/ package +131,108 B at deploy (≈ 13 GNOT
deposit at 100 ugnot/B, hypothesis for Onyx; the 1,024-entry factor table and the source dominate); per Register core
+7,684 B, adapter +178 B.

## Golden vectors
33 rows (SampleInput ± canonical defaults, SampleSeed(0..7), 9 seeds that together cover every value of every trait
table, the largest of 10,000, the gas-worst inputs per pattern, every pattern and three palettes pinned by params,
empty seed, non-hex seed `çü|ebru`). Same table in `realms/p/art/ebru/v1/ebru_test.gno` (`golden`) and
`frontend/src/engines/ebru.test.ts` (`GOLDEN`). Before every Gno run a native Go build of `ebru.gno` matched the
TS twin on 1,502 inputs (size, sha256, traits; ⅓ with params).

## Tests run
- Gno (`TREE=gno-eng-ebru`): run `eng-ebru-11` synced `types/v2`, `safe/v2`, `engine/v2`, `r/core`
  and both ebru packages (base packages ok; `r/core` does not lint in that tree because its stale
  `r/engines/upload` is still on types/v1 — not an ebru file, core's own suite was not this task). Final run
  `eng-ebru-15`: `gno lint` clean, `p/art/ebru/v1` ok (10 tests + 5 gas filetests), `r/engines/ebru` ok (4 tests +
  3 gas filetests), **rc 0**.
- Frontend: `npx vitest run src/engines/ebru.test.ts` 38/38 passed (33 golden rows + fingerprint, render(), Studio
  canonical forms for all 64 pattern × palette pins, rejects, 1,050 renders through `svgProblem(svg, 28672)`);
  `npm run typecheck` clean; `npm run lint` clean (whole repo at the time of the run).

## Open issues / hypothesis
- Filters (displacement, grain, Neftli cells) render per browser; wallets that drop filters show crisp flat paint
  (still correct colours; Neftli then shows no cells). Not tested in wallets.
- Gas locks are exact; re-pin with `-update-golden-tests` if the gno build changes. On chain add tx overhead and
  package loading (≈ +25–30M per call on sinopia3, hypothesis for sinopia4).
- The worst seed is a searched maximum, not a proof (above).

## Integration
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is for the integration step (shared files this task must not edit):
1. **Fingerprint reservation:** add `{name: "ebru", fingerprint: "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8", author: platformAuthor}`
   to `realms/r/core/config.gno` `reservedFingerprints` (or, if not reserved in source, `ReserveFingerprint` before
   publishing the p/ package). **Then update the adapter test** `realms/r/engines/ebru/ebru_test.gno`:
   `TestFingerprint` → `uassert.Equal(t, author, core.ReservedAuthor(fingerprint))`; `TestRegisterClaimRender` →
   squatter error `"is reserved for"` (as kilim) and `"reservation":"source"`; re-pin `z1_register_gas` /
   `z2_worst_renderwith_gas` (the reservation path changes gas slightly).
2. `realms/r/core/config.gno` `staticDeniedRealms`: add `engines/ebru`.
3. `docs/engines/README.md`: row `Ebru | ebru.md | p/art/ebru/v1 | r/engines/ebru | pattern, palette | bb69fb3b…c6d8 | 28,672 | — | 227.5M | 1 %`.
4. `frontend/src/engines/bundled.ts`: entry for `platformEngineId("ebru")`: `paramsSchema: EBRU_PARAMS_SCHEMA`,
   `validateParams: validateEbruParams`, `render: (seed, params) => ebruSvg(seed, params)`,
   `traits: (seed, params) => ebruTraitList(seed, params)` (the twin's combined helper is `renderEbru`, not
   `render`); `bundled.test.ts` fingerprint table. A local render takes ~3 ms in Node (twin).
5. Deploy profile (`deploy/realms/<chain>.json`): engine `ebru`, **policy `closed`** (signature engine), author =
   engine-author key, `AuthorFeeBps` 100 (source value), `registerGas` ≈ 400M (1.5 × 227.5M + 30M ≈ 371M, rounded
   up; hypothesis for on-chain). The p/ package deploy stores ~131 KB (deposit hypothesis ≈ 13 GNOT).
6. Deploy wave: `p/art/ebru/v1` (imports only `engine/v2`, `errors`, `strconv`, `strings`) before `r/engines/ebru`
   (imports the art package, `engine/v2`, `r/core`); then `Register` signed by the engine-author key, then `ClaimEngine`.
7. Core API needs: none (static engine: `TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`, not living).
   TokenURI of the heaviest tokens (~0.65B in the test VM) is well under the 3B query cap; if core caches rendered
   URIs, Ebru benefits more than the lighter engines.
