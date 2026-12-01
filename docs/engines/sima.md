# Sima engine — integrator notes

*2026-11-11. New engine (engine/v2, sinopia4). Port of the "Sima · on-chain PFP" prototype in the engine gallery
(internal art-direction gallery) to a frozen Gno art package, a stateless adapter and a
byte-identical TypeScript twin. Nothing deployed, no transaction, no key, no commit.*

## Files
| Path | What |
|---|---|
| `realms/p/art/sima/v1/sima.gno` | Engine: Manifest, ParseParams/ValidateParams, Traits/TraitsOf, Render/SVG |
| `realms/p/art/sima/v1/sima_test.gno` | 33 golden vectors, fingerprint, Conformance, params accept/reject, layers↔traits, overprint maths, allowlist + sizes (336 renders), trait distribution, collisions |
| `realms/p/art/sima/v1/z0..z4_*_filetest.gno` | Gas locks: baseline, Register engine side, worst raw render, worst TokenURI engine side, Traits |
| `realms/r/engines/sima/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100; seven engine/v2 methods; `Register`), tests, gas filetests z0/z1 (Register) and z2 (Register + worst RenderWith) |
| `frontend/src/engines/sima.ts`, `sima.test.ts` | TS twin: `render(seedHex, params) -> {svg, traits}`, `simaSvg`, `simaTraits`, `simaTraitList`, `simaTraitString`, `parseSimaParams`, `validateSimaParams`, `SIMA_PARAMS_SCHEMA`, `SIMA_DEFAULT_PARAMS`, `SIMA_TRAIT_TYPES` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/sima/v1`,
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/sima` (engine id; staging rewrites `sinopia`).

## Fingerprint
Sample render (`SampleInput()`, params `""`): **3,835 B, sha256 `bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc`**
(Tangerine & Teal / Plain / Bean / Buzz / Sly / Jacket / None / Clean). Printed and asserted by the art test
(`TestFingerprint`), the adapter test and the TS twin test. Not yet in core's reserved table (see Integration).

## How it draws (technical)
- Canvas 600×600. RNG = every Sinopia engine's (FNV-1a over the seed, splitmix64); traits from `seed|traits`
  (eight table draws, never renders), art from `seed|art`. Integer maths only: `pc(v,p) = v*p/100` with v, p ≥ 0,
  Go truncating `/` (`Math.trunc` in TS), a 65-entry quarter-wave sine table (Q10) for the cloud hair and the
  flower crown.
- **Plates.** C (skin ink: neck, head, ear), A (accent: backdrop, collars, lips, pins, hats of A), B (hair, body,
  hats of B, blot), K (key line: nose, eyes, brows, mouth, details). Each plate has its own translate (misregistration
  −5..5 px; key −2..2; *Shifted Plate* moves B by 12–18 / 6–12 px).
- **Overprint without blending.** After the single plates, each overlap is drawn again in the channel product of
  its inks (`mul` = `(a·b + 127) / 255` per channel): AC and BC inside the skin clip, AB inside the A clip, ABC inside
  both (nested clips; every clip is a `clipPath` of `<use>`s of single shapes, so the clip geometry is exact and
  winding rules never matter). Halftone shading sits on skin only, so its dot colours are pre-multiplied (BC for
  the head shadow, the head's cast shadow on the neck and the buzz cut; AC for the cheek). The backdrop is knocked
  out under the figure in paper colour at the A offset (as a riso designer would), so the backdrop never needs an
  overlap pass. Output contains no `mix-blend-mode` (asserted in Gno and TS). Viewers that ignore filters still
  get the full colour image; only the ink grain and paper grain (feTurbulence) drop out.
- **Neck shadow** = the head path moved down 28 px, clipped to the neck and to *outside* the head (an even-odd
  clip `M-50-50h700v700h-700z` + head path).
- Facing (left/right mirror) and nose shape (Straight/Hooked/Upturned/Button) are art-stream draws, not traits;
  head proportions, shoulder width and offsets vary continuously, so two tokens with the same trait set still differ.
- Registration marks (one per ink, each at its plate's offset) replace the prototype's pencil token number: the
  twin renders from (seed, params) only, and TokenID is not in that contract.

## Changes vs the prototype (deliberate)
1. Overprint emulated with explicit colour layers (above), no `mix-blend-mode`. `mix-blend-mode` **is** in the
   safe/v2 attribute allowlist (`realms/p/safe/v2/svg.gno`), it is just not used.
2. 15 trait columns → 8 trait types: ink pair + skin + paper become one curated **Inks** set (12 named sets with
   harmonious colours instead of random pairs); eyes + mouth become a named **Expression**; hat and accessory share
   one **Accessory** slot; nose and facing are untraited variation; no rarity tier column.
3. Near/far eye corrected for the three-quarter view (near eye left of the nose at 100 %, far eye beyond it at
   80 %); the cheek moves to the near side.
4. Neck shadow added; ink grain thinner (`-14·a + 11.4`, the prototype's snow was heavy); *Starved Ink* is a
   heavier grain filter on the B plate instead of a gradient mask; new rare misprint *Ghost* (faint second B image).
5. Pencil tucked behind the ear, bob cut cleared from the near eye, shoulder bird seated on the shoulder,
   evil-eye pin with a paper-colour ring (B over B would vanish in a real overprint), bigger ink blot.

## Traits (8 types, static) and weights
Distribution over 10,000 `SampleSeed`s (TS twin), `%`:

| Type | Values (weight → measured %) |
|---|---|
| Inks | Pink & Blue 14 → 14.7 · Tangerine & Teal 12 → 11.6 · Red & Federal Blue 11 → 10.7 · Green & Violet 10 → 9.9 · Sunflower & Blue 10 → 10.0 · Aqua & Burgundy 9 → 8.9 · Pink & Green 8 → 8.1 · Orange & Violet 8 → 8.2 · Kraft Press 6 → 6.0 · Blue on Blush 5 → 5.0 · Blueprint 4 → 4.0 · Sinopia Earth 3 → 2.8 |
| Backdrop | Sun 24.2 · Arch 17.8 · Stripes 16.4 · Halftone 16.0 · Twin Circles 12.1 · Plain 13.5 |
| Head | Egg 30.4 · Bean 22.5 · Block 17.7 · Long 15.5 · Round 13.9 |
| Hair | Bangs 16.8 · Bun 13.4 · Cloud 12.7 · Bob 14.0 · Quiff 11.3 · Braid 11.5 · Long Wave 10.9 · Buzz 9.4 |
| Expression | Calm 13.9 · Content 12.2 · Bright 11.8 · Dreamy 9.9 · Pensive 9.9 · Drowsy 8.3 · Whistling 8.0 · Sly 7.5 · Surprised 6.8 · Cheeky 6.3 · Serene 5.4 |
| Outfit | Turtleneck 20.0 · Shirt Collar 18.3 · Kaftan 15.8 · Jacket 17.8 · Overalls 14.2 · Scarf 13.9 |
| Accessory | None 29.4 · Hoop Earring 11.8 · Ear Flower 9.6 · Pencil 6.6 · Evil-Eye Pin 7.7 · Star Pin 5.0 · Beret 7.7 · Cap 6.8 · Flower Crown 5.1 · Headphones 3.7 · Bandana 3.9 · Shoulder Bird 2.8 |
| Print | Clean 71.0 · Shifted Plate 8.7 · Double Key 8.8 · Ink Blot 5.4 · Starved Ink 4.0 · Ghost 2.1 |

Inks sets (A / B / skin / key / paper): see `inkSets` in `sima.gno`. Expressions map to eyes + mouth (Calm = dot +
flat, Content = closed + smile, Bright = almond + smile, Dreamy = sleepy + lips, Pensive = almond + flat, Drowsy =
sleepy + O, Whistling = dot + whistle, Sly = almond + grin, Surprised = round + O with raised brows, Cheeky = wink
+ grin, Serene = closed + lips). Shared full trait sets in a 512-token drop: **0** (Gno `TestCollisions`).

## Params (Studio)
Schema (`sima.ParamsSchema`): one property `inks`, enum `Seeded` + the 12 set names, default `Seeded`.
`ValidateParams` accepts `""` and exactly `{"inks":"<enum>"}` (JSON.stringify, no spaces, no escapes);
`{"inks":"Seeded"}` (= `DefaultParams`) renders identically to `""`. The pin applies after the trait draws, so
every other trait of a seed is unchanged (tested over 200 seeds in Gno and for all 12 sets in TS).

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| 10,000 default seeds (TS twin, all pass `assertSvg`) | 3,308 | 4,220 | 4,863 | **5,243** (SampleSeed(5539)) |
| Gno `TestAllowlistAndSizes`, 336 renders through `engine.CheckSVG` | 3,405 | 4,225 | 4,839 | 4,991 |
| TS test, 1,200 renders × all ink params, `svgProblem(svg, 12288)` | — | — | — | ≤ 6,000 (asserted) |

Manifest `MaxSVGBytes` = 12,288 (2.3× the measured max; brief cap 28 KB).

## Gas (test VM, gno v1.7.0, tree `gno-eng-sima`, run `eng-sima-2`, rc 0)
| What | Filetest | Gas | minus baseline |
|---|---|---|---|
| Art baseline | `p/art/sima/v1/z0_baseline` | 1,110,109 | — |
| Register engine side (ValidateParams + sample render + CheckSVG + Traits) | `z1_register` | 19,086,997 | 17.98M |
| Worst raw render (SampleSeed(5539), 5,243 B) | `z2_worst_render` | 9,039,283 | 7.93M |
| Worst TokenURI engine side (render + CheckSVG) | `z3_worst_tokenuri` | 24,224,382 | 23.11M |
| Traits (canonical params path) | `z4_traits` | 1,843,786 | 0.73M |
| Adapter baseline | `r/engines/sima/z0_baseline` | 561,354 | — |
| **Register through the adapter** (whole call incl. record + indexes + event) | `z1_register_gas` | 29,698,874 | **29.14M** (budget 350M) |
| **Worst RenderWith through the adapter** (= TokenURI's render path: Render + CheckSVG + base64) | `z2_worst_renderwith_gas` − z1 | 72,807,793 | **43.11M** (budget 1.0B) |

Storage per Register: core +7,630 B, adapter +178 B. On chain add tx overhead and package loading (sinopia3:
≈ +25–30M per Register, hypothesis for sinopia4). Sima is the cheapest engine so far (Genesis Register 59.4M).

## Golden vectors
33 rows (SampleInput ± canonical defaults, SampleSeed(0..7), 16 seeds that together cover every value of every
trait table, the largest of 10,000, empty seed, non-hex seed `çü|sima`, four `inks` params). Same table in
`realms/p/art/sima/v1/sima_test.gno` (`golden`) and `frontend/src/engines/sima.test.ts` (`GOLDEN`). Before the Gno
run, a native Go build of `sima.gno` matched the TS twin on 3,003 inputs (traits, length, sha256).

## Tests run
- Gno (`TREE=gno-eng-sima`): run `eng-sima-1` synced `types/v2`, `safe/v2`, `engine/v2`, `r/core` and
  the two sima packages (those base packages: ok; `r/core` did not lint in that tree because the tree's stale
  `r/engines/upload` is still on types/v1 — not a sima file, core's suite was not this task); run `eng-sima-2`:
  `gno lint` clean, `p/art/sima/v1` ok, `r/engines/sima` ok, **rc 0**.
- Frontend: `npx vitest run src/engines/sima.test.ts` 38/38 passed; `npm run typecheck` clean; eslint on the two
  sima files clean. `npm run lint` over the repo shows two problems in other agents' files (`giornatev2.ts` unused
  `itoa` warning, `rubricav2.ts:538` prefer-const error) — not touched.

## Open issues / hypothesis
- Filter grain (feTurbulence) renders per browser; wallets that disable filters show clean flat inks (still correct
  colours). Not tested in wallets.
- Gas locks are exact; re-pin with `-update-golden-tests` if the gno build changes.

## Integration
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is for the integration step (shared files this task must not edit):
1. **Fingerprint reservation:** add `{name: "sima", fingerprint: "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc", author: platformAuthor}`
   to `realms/r/core/config.gno` `reservedFingerprints` (or, if not reserved in source, `ReserveFingerprint` before
   publishing the p/ package). **Then update the adapter test** `realms/r/engines/sima/sima_test.gno`:
   `TestFingerprint` → `uassert.Equal(t, author, core.ReservedAuthor(fingerprint))`; `TestRegisterClaimRender` →
   squatter error `"is reserved for"` (as kilim) and `"reservation":"source"`; re-pin `z1_register_gas` /
   `z2_worst_renderwith_gas` (the reservation path changes gas slightly).
2. `realms/r/core/config.gno` `staticDeniedRealms`: add `engines/sima`.
3. `docs/engines/README.md`: row `Sima | sima.md | p/art/sima/v1 | r/engines/sima | inks | bbc39e8d…f7cc | 12,288 | — | 29.1M | 1 %`.
4. `frontend/src/engines/bundled.ts`: entry for `platformEngineId("sima")`: `paramsSchema: SIMA_PARAMS_SCHEMA`,
   `validateParams: validateSimaParams`, `render: (seed, params) => simaSvg(seed, params)`,
   `traits: (seed, params) => simaTraitList(seed, params)`; `bundled.test.ts` fingerprint table.
5. Deploy profile (`deploy/realms/<chain>.json`): engine `sima`, **policy `closed`** (signature engine), author =
   engine-author key, `AuthorFeeBps` 100 (source value), `registerGas` ≈ 80M (1.5 × 29.1M + 30M, hypothesis for on-chain).
6. Deploy wave: `p/art/sima/v1` (imports only `engine/v2`, `errors`, `strconv`, `strings`) before `r/engines/sima`
   (imports the art package, `engine/v2`, `r/core`); then `Register` signed by the engine-author key, then `ClaimEngine`.
7. Core API needs: none (static engine: `TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`, not living).
