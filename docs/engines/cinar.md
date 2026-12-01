# Çınar engine — integrator notes

*2026-11-11. New living engine, port of the engine-v2 gallery prototype "Çınar · living tree"
(internal art-direction gallery) to Gno + a byte-identical TS twin. Intended policy: **closed** (signature engine).*

## Files

| Path | What |
|---|---|
| `realms/p/art/cinar/v1/cinar.gno` | Engine: Manifest (`Living: true`), ParseParams/ValidateParams, `ClockOf`, Traits/TraitsOf, Render/SVG, `Fingerprint` |
| `realms/p/art/cinar/v1/cinar_test.gno` | 52 golden vectors, fingerprint (printed), Conformance, manifest, params accept/reject, params pin after draws, clock mapping + clamps, living dependence, trait thresholds, allowlist + sizes, rarity distribution |
| `realms/p/art/cinar/v1/z0..z5_*_filetest.gno` | Gas pins: baseline, Register side, worst raw render, worst TokenURI side, Traits, worst params render |
| `realms/r/engines/cinar/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100), seven engine/v2 methods, `Register`; tests: conformance, static trait types, fingerprint, Register by author (squatter refused), Claim, closed policy, `core.RenderWithInput` = art for 6 inputs; gas pins z0/z1/z2 |
| `frontend/src/engines/cinar.ts` | TS twin: `cinarSvg(input)`, `cinarTraits`/`cinarTraitList`/`cinarTraitString`, `render(input)`, `cinarClock(input)` (for the time slider), `cinarSampleInput`, `parseCinarParams`/`validateCinarParams`, `CINAR_PARAMS_SCHEMA`, chain-time constants |
| `frontend/src/engines/cinar.test.ts` | Same 52 golden vectors, sample seeds + fingerprint, params (Studio canonical form), clock, living dependence, 4,000 renders through `chain/assertSvg.ts` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1`,
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cinar`. Manifest name is ASCII `Cinar`
(version 1.0.0, licence `CC-BY-NC-4.0`, kind svg, MaxSVGBytes 28,672).

## Fingerprint

Sample render (`engine.SampleInput()`: Height = MintHeight = LastMoveHeight = 1, Moves 0, params `""`): 4,028 B,
sha256 **`95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83`** (a staked sapling on the steppe in late
summer; Oriental Plane / Steppe / Summer / Sapling / Fresh / First Owner / None / Common). Stable: SampleInput is fixed.
Printed by `TestFingerprint` in both Gno packages; equals `cinar.Fingerprint` and the TS test's `FINGERPRINT`.

## Chain inputs (exactly what core passes)

Read from `realms/r/core/tokens.gno` `tokenInput` and `engines.gno` `studioInput` / `RenderWithInput`:

| `engine.Input` field | What core puts there | Used for |
|---|---|---|
| `Seed` | `safe.Seed(cid, tid, salt)` after Final ("" before; core shows its placeholder then) | everything seeded |
| `Params` | collection params | species/setting pins |
| `MintHeight` | packed per-token u32, set at mint | age |
| `LastMoveHeight` | height of the last transfer; **= MintHeight if never moved** | holding time |
| `Moves` | transfer counter (H-2), bumped in `OnTransfer` (gifts, sales, any `TransferFrom`; not burns) | notches, ribbons |
| `Height` | height of the read (TokenURI/TokenCard/TokenTraitList) | season, growth, daily sky |
| `CollectionID`, `TokenID` | ids | **not read** (RenderWithInput passes "0"/"0", so it equals the token's art for the same inputs) |

Studio / `core.RenderWith` / `TraitsWith`: SampleInput with `Height = now`, MintHeight = LastMoveHeight = 1. So the
Studio preview is a tree of age `now/24,000` days (Onyx at 1.06M ≈ 44 days "Young"; gnoland-1 at 1.48M ≈ 61 days),
first owner, today's season. Before Final tokens cannot move (I-11), so Moves = 0 until reveal.

Normalisation (both ports, `ClockOf` / `cinarClock`): every field clamped to 0..2^32−1 (core stores u32), then
`MintHeight ≤ Height`, `MintHeight ≤ LastMoveHeight ≤ Height` enforced. Any `RenderWithInput` value renders.

### Chain time (deterministic, integer only)
- `BlocksPerDay = 24,000` (3.6 s; measured 2026-11-11: Onyx 3.62 s, gnoland-1 3.55 s). `BlocksPerYear = 365 × 24,000
  = 8,760,000`, `BlocksPerSeason = 2,190,000`.
- `t = (Height + 4,184,000) mod 8,760,000`; `season = t / 2,190,000` (0 Spring, 1 Summer, 2 Autumn, 3 Winter);
  `progress = (t mod 2,190,000) × 1000 / 2,190,000` (0..999); `yearAngle = t × 256 / 8,760,000` (sun height, dial);
  `day = (Height + 4,184,000) / 24,000` (daily stream: clouds, birds, snowfall).
- Anchor: gnoland-1 height 1,480,355 (2026-11-11) → chain day 236 after the spring equinox (≈ 11 Nov). On Onyx the same
  date is chain day 218 (≈ 24 Oct, also autumn). Block-time drift (~1.4 %/year on mainnet) slowly shifts the chain
  calendar against the real one — these are *chain* seasons, documented as such.
- Age days = `(Height − MintHeight) / 24,000`; hold days = `(Height − LastMoveHeight) / 24,000`.
- Growth `g = isqrt(min(age, 1095) × 10^6 / 1095)` ‰ (fast early, full at 3 years); visible branch depth
  `1.6 + (maxDepth − 1.6) × g`, scale 52 % → 100 %. Roots: current depth from hold days (full at 365), ghost from age
  (full at 730), same seeded structure (breadth first, so the current roots are a prefix of the ghost).
- How often the art changes: growth, holding, daily sky once per chain day; season colours every 2,190 blocks
  (~2.2 h, `progress` step); Moves on transfer. A 60 s TokenURI cache (render-cache plan) is more than enough;
  anything up to ~1 h is visually fine.

## Traits (8 types, static `TraitTypes`)

`Species` (Oriental Plane 34 / Olive 24 / Judas Tree 24 / Cypress 18) · `Setting` (Hill 30 / Courtyard 24 / Shore 24 /
Steppe 22) · `Season` (Spring/Summer/Autumn/Winter — living) · `Stage` (Sapling < 30 d, Young < 180, Mature < 730,
Venerable — living) · `Roots` (Fresh < 30 d held, Settled < 180, Deep < 365, Ancient — living; Ancient = nest) ·
`Notches` (First Owner, 1 Notch, 2-4 Notches, 5-9 Notches, 10+ Notches — living, from Moves) · `Mark` (None 88 /
Lightning Scar 5 / Wish Tree 4 / White Tree 3) · `Rarity`.

Rarity is **seed only** (never drifts with time): score = Mark (Lightning 2, Wish 3, White 4) + Cypress 1 + Shore 1
(a trait pinned by params scores 0); Mythic ≥ 5, Legendary ≥ 4, Rare ≥ 2, Uncommon ≥ 1, else Common. 2,000 sample
seeds: Common 55.0 % / Uncommon 29.4 % / Rare 11.0 % / Legendary 3.5 % / Mythic 1.2 %. `Traits()` never renders
(three table draws + the clock; 0.73 M gas). The four living traits drift: marketplace metadata caches and
`reader.TraitCounts` show the value at their read height.

## Params (Studio, no-code engine)

Schema (`cinar.ParamsSchema`), property order = canonical order: `species` (Seeded + 4 species), `setting` (Seeded +
4 settings), defaults `Seeded`. `ValidateParams` accepts `""` and exactly `{"species":"<enum>","setting":"<enum>"}`
(= Studio `encodeParams`; `DefaultParams` renders identically to `""`). Params pin after all seed draws.

## Art (what changed vs the prototype)

Kept: the idea and every living mapping of the prototype (age → stage and branching, height → season for everyone at
once, holding → roots/moss/nest, moves → notches or the first owner's seal, block strip), species/settings/marks.
Changed / added (deliberate):
1. **PRNG**: the v1 engines' FNV-1a 64 + splitmix64 streams (`seed|traits`, `|tree`, `|leaf`, `|land`, `|roots`,
   `|marks`, `|fall|<season>`, `|sky|<day>`, `|snow|<day>`) instead of the prototype's mulberry32; integer sine LUT.
2. **Breadth-first tree** (cap 250 branches) so the cap trims the crown evenly; quadratic (curved) branches; partial
   growth of the outermost level by de Casteljau split; **fit to frame** (the prototype clipped wide crowns).
3. **Crown**: per-tip dot clusters drawn three times from `<defs>` (shadow, colour groups, highlight) — dense,
   painterly foliage at ~11 B per dot; per-tip stable thresholds so leaves appear/turn/fall progressively through a
   season instead of flickering; cypress gets a flame silhouette; plane gets mottled bark and hanging seed balls;
   olive gets spring flowers and autumn fruit; Judas tree blooms magenta before its leaves.
4. **Seasons blend** continuously (sky, sun, grass, sea, wall) across season boundaries; sun height follows the year;
   daily clouds/birds/snowfall; snow on branches, ground and evergreen crowns.
5. **Roots**: current owner's (solid, tapered) over the tree's lifetime roots (faint ghost).
6. New rare mark **Wish Tree** (Anatolian *dilek ağacı*): ribbons tied on the low branches, 4 + 3 per transfer (max 28).
7. Bark highlight, trunk flare, sapling stake, vignette, year dial in the strip.

## Sizes (bytes)

| Set | min | median | p99 | max |
|---|---|---|---|---|
| Offline scan: 1,000 seeds × 4 seasons × 3 points × 2 holding states, age 1,200 d, 30/200 moves (24,000 renders) | 10,621 | 18,171 | 21,603 | **22,524** (SampleSeed(590), golden "worst size") |
| Pinned species × setting, 300 seeds × 4 seasons | — | — | — | 22,655 (Olive/Courtyard, SampleSeed(201)) |
| vitest, 4,000 renders through `assertSvg.ts` | — | — | — | < 28,672, 0 rejections |
| Gno, 24 renders through `engine.CheckSVG` | — | — | — | 21,322 |
| Fingerprint (sapling) | | | | 4,028 |

Manifest `MaxSVGBytes` = 28,672 (budget 28 KB; ~27 % headroom). Young trees are 4–12 KB.

## Gas (gno v1.7.0 test VM, `gno-eng-cinar`, runs `eng-cinar-3..5`)

| What | Filetest | Gas (raw) | minus baseline |
|---|---|---|---|
| Baseline (art pkg) | `p/…/z0_baseline` | 1,078,436 | — |
| Register engine side (ValidateParams + sample render + CheckSVG + Traits) | `z1_register` | 73,137,071 | 72.1M |
| Worst raw render (22,524 B) | `z2_worst_render` | 269,242,499 | 268.2M |
| **Worst TokenURI engine side** (render + CheckSVG) | `z3_worst_tokenuri` | 289,492,358 | **288.4M** |
| Traits (canonical params) | `z4_traits` | 1,807,472 | 0.73M |
| Worst params render + CheckSVG (22,655 B) | `z5_olive_tokenuri` | 258,054,991 | 257.0M |
| Adapter baseline | `r/…/z0_baseline` | 561,549 | — |
| **Register through the adapter** (record write incl.) | `z1_register_gas` | 83,528,478 | **83.0M** |
| Register + worst `core.RenderWithInput` (ValidateParams, render, CheckSVG, base64 data URI) | `z2_render_input_gas` | 457,247,914 | **373.7M** above z1 = worst living read through core |

Budgets: TokenURI ≤ 1.0B → worst 0.37B (2.7× headroom); Register ≤ 350M → 83M. Compute dominates (tree of 250
branches, ~1,500 RNG draws); the allowlist check is ~20M for 22.5 KB.

## Golden vectors

52 vectors in `realms/p/art/cinar/v1/cinar_test.gno` (`golden`) and `frontend/src/engines/cinar.test.ts` (`GOLDEN`),
generated by the TS twin and passing unchanged in the Gno VM: SampleInput and its canonical-params twin, SampleSeed(0..7)
at Studio's Onyx input, today on gnoland-1, six ages (0 d … 2,000 d), every season early and late, each species in
spring and autumn (pinned), each setting in winter, many transfers just sold (250), first owner for 3 years (nest),
Moves = 2^32−1, each mark (Lightning Scar, Wish Tree with 6 and 12 transfers, White Tree), both largest outputs, empty
and non-hex seeds, and the clamp cases (mint > height, last < mint, negative and > u32 inputs, height 0). An offline
Go build of `cinar.gno` also matched the twin on 603 random inputs.

## Integration
> **Core-final round 2026-11-12** ([../mainnet/core-final-round.md](../mainnet/core-final-round.md)): core now records
> each token's first owner (`core.FirstOwner`, `TokenState.firstOwner`, `engine.Input.FirstOwner`). A distinct-owner
> count was **not** added (it needs a per-token owner history, unbounded storage; see that file). Cinar v1 is frozen and
> reads neither; a later Cinar version could use `Input.FirstOwner` (e.g. "still with its first owner").
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).

What the integration step must add (this task did not touch shared files):

1. **Fingerprint reservation** — `realms/r/core/config.gno` `reservedFingerprints`:
   `{"cinar", "95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83", platformAuthor}`.
   (Not reserved yet: until then Register only requires signer == manifest author; the adapter test switches its
   expected squatter error to "is reserved for" automatically once reserved.)
2. **staticDeniedRealms** (core `config.gno`): add `"engines/cinar"`.
3. **Policy**: `closed` (signature engine) — deploy profile `engines.cinar.policy = "closed"`; no bootstrap
   `SetEnginePolicy` needed.
4. **Deploy wave**: `p/…/sinopia/art/cinar/v1` (imports only `engine/v2`) after engine/v2, then
   `r/…/engines/cinar` after core; then `Register` + `ClaimEngine` signed by the engine-author key. **Register
   gas-wanted: 200M** (test VM 83.0M + expected ~25–30M chain overhead, hypothesis until measured on Onyx).
5. **docs/engines/README.md**: row `Cinar | cinar.md | p/art/cinar/v1 | r/engines/cinar | species, setting |
   95d4922c… | 28,672 | — | 83.0M | 1 %`, and mark it **living**.
6. **Frontend** (`bundled.ts`, `localArt.ts`, `studio.ts` untouched here):
   - Do **not** add Cinar to `ENGINE_TWINS` as a trusted local render: `engineTrust` returns "untrusted" for living
     engines, and `EngineTwin.render(seed, params)` has no chain inputs. Token art stays the chain's TokenURI.
   - The twin is for the token page's "today" view and **time slider**: read `core.TokenState(cid, tid)`
     (`{mintHeight, lastMoveHeight, moves}`) + the latest block height, call `cinarSvg({seed, params, mintHeight,
     lastMoveHeight, moves, height})`; the slider moves `height` (1 day = `CINAR_BLOCKS_PER_DAY`), and "what if sold
     now" sets `lastMoveHeight = height, moves + 1`. `cinarClock(input)` gives season/progress/age/hold for labels.
     Verify a local frame with `core.RenderWithInput(id, params, seed, mint, last, moves, height, "")` at the same height
     (byte-equal: Cinar ignores CollectionID/TokenID).
   - Studio preview: `cinarSvg({ ...cinarSampleInput(seed), params, height: now })` equals `core.RenderWith`.
   - `frontend/scripts/twin-check.mjs` / `e2e-onyx.sh engine cinar`: compare TokenURI with the twin at the
     query height (needs the height passed in; a living engine cannot be compared with a fixed input).
7. **Core API**: nothing required. **Missing inputs (not invented; art degrades gracefully):**
   - *distinct owner count* — `Moves` counts transfers (A→B→A is 2; a self-transfer or a transfer between one's own
     wallets counts too). The trait is therefore named **Notches** ("transfers"), not "owners".
   - *transfer history* — only the last transfer height exists; earlier owners' holding times, sale vs gift and prices
     are unknown. The "ghost roots" use the token's age instead of a per-owner history.
   - *collection reveal/launch height* — age counts from mint, which for an open edition can predate reveal; fine
     because tokens are locked until Final (Moves = 0, LastMoveHeight = MintHeight until then).
   A future core could add per-token `owners` (distinct count) or a small ring of recent move heights; Cinar v1 would
   not read them (frozen), a v2 could.
8. **Render cache**: TTL 60 s as planned for living engines is fine (art changes at most every ~2.2 h except on a
   transfer). Traits drift — do not cache `TokenTraitList` permanently.

## Open issues
- Gas pins in `z*_filetest.gno` are exact; re-pin with `-update-golden-tests` if the gno build changes.
- Text strip uses the system monospace font ("Menlo, monospace"); `<use href>` (SVG2) as in Kilim — very old
  renderers that only know `xlink:href` would drop the crown/branches (hypothesis, not tested in wallets).
- Mainnet calendar offset is tuned to gnoland-1 as of 2026-11-11; the package is frozen, so the anchor never moves.
