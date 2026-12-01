# Kilim v2 · "Niyet" — engine notes

*2026-11-11. Port of the art-direction prototype "Kilim v2 · Niyet" (internal art-direction gallery) to a
frozen Gno art package, a stateless engine/v2 adapter and a byte-identical TS twin. Kilim v1 (`p/art/kilim/v1`,
`r/engines/kilim`) is untouched.*

## Files
| Path | What |
|---|---|
| `realms/p/art/kilim/v2/kilim.gno` | Engine: Manifest, ValidateParams/ParseParams, Traits/TraitsOf, Render/SVG, MotifMeaning, KunyeNumber |
| `realms/p/art/kilim/v2/kilim_test.gno` | 39 golden vectors, fingerprint, conformance, params, motif dictionary, künye, allowlist + sizes (90 renders), trait/rarity distribution |
| `realms/p/art/kilim/v2/z0..z6_*_filetest.gno` | Gas pins: baseline, Register side, worst raw render, worst TokenURI side, Traits, worst Mihrab, worst Great Göl |
| `realms/r/engines/kilimv2/` | Stateless adapter (`config.gno`: author `// stage:engineAuthor`, `AuthorFeeBps` 100), engine/v2 methods, `Register`; tests: conformance, static engine, fingerprint, Register/Claim/RenderWith/RenderWithInput/EngineTraits, gas z0/z1 |
| `frontend/src/engines/kilimv2.ts`, `kilimv2.test.ts` | TS twin: `render(seed, params, tokenId)`, `kilimV2Svg`, `kilimV2TraitList`, `kilimV2TraitString`, `parseKilimV2Params`, `KILIMV2_PARAMS_SCHEMA`, `KILIMV2_MOTIFS` (the dictionary), `kunyeNumber` |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2` (package `kilim`),
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/kilimv2` (package `kilimv2`).

## What it draws
- Loom: 49 × 75 cells of 11 px; page 587 × 897 (`viewBox` + `width`/`height`). Border 7 cells (dark line, a 6-row
  border band, dark frame line) with corner rosettes; field 33 × 59 cells.
- Streams: FNV-1a + splitmix64 exactly as v1 (`seed+"|traits"` for traits, `seed+"|art"` for the art), so trait draws
  never shift the art.
- Traits stream draw order (the contract): intent, r0=intn(60), r1=intn(60), r2=intn(100), r3=intn(60), layout,
  border, dyes, abrash, fringe, nazar (`intn(100) < 9`), loom (`intn(100) < 5`). Main = family[r0 % n], second = the
  rest of the family [r1 % (n−1)], third = any other motif (r2 < 55) or the rest of the family, [r3 % len]. Params pin
  intent/layout/dyes after all draws, so a seed's border, mark, abrash and fringe never move.
- Art stream order: border ground (m or light), abrash bands, nazar tries (≤ 40), loom cut, noise seed, 98 fringe
  lengths, loose weft position.
- Layouts (each draws all three motifs):
  - **Three Göls**: three stepped hexagonal göls; top to bottom second, main, third; seed fillers inside and beside.
  - **Great Göl**: end panels [second, third, second] and a great göl with the main motif at 2×.
  - **Lattice**: diagonal lattice; centre column main with the third above and below, the sides carry the second.
  - **Bands**: four bands main, second, third, main on ground/madder/accent/ground, zigzag separators.
  - **Mihrab**: stepped prayer niche; second in the arch, main at 2× in the niche, third pair in the base panel.
- Borders: Kurt Ağzı (interlocking teeth), Su Yolu (zigzag water), Göz Dizisi (eye lozenges), Muska Dizisi
  (alternating triangles), Yıldız Dizisi (small stars).
- Abrash (None/Faint/Strong): ground cells in 2 or 4 weft bands take the abrash shade. Not a trait (visual only).
- Fringe (Loose/Knotted/Braided): warp ends in pairs, two strokes (shade + light); knots or a dashed braid. Not a trait.
- Nazar bead: a 5 × 5 blue/white/dark eye on bare ground off the centre column; if 40 tries find no room it is woven
  over the last spot tried (the trait always matches the picture; `TestVisibleLayersMatchTraits`).
- On the loom: rows above `cut` (10..24) are not woven: dark loom ground with warp threads, a beater bar and a loose
  weft thread; no top fringe; shadow and texture start at the cut.
- Künye: `KunyeNumber(TokenID)` = the decimal TokenID mod 2^14 (non-digits → 0); on the bottom frame line (row 67)
  14 bit cells, MSB first, at x = 11, 13, …, 37 (1 = saffron, 0 = accent), light markers at x = 9 and 39. `<desc>`
  ends with `Künye <n>.`
- Dark grounds (Pomegranate, Night Indigo, Saffron & Plum): motifs on bare ground use a light outline.
- Encoding (as v1): the most frequent colour is one background rect, every other run is a 1-cell stroke on the row's
  centre line with same-row continuation `m dx 0`; fringe path defined once and used twice; texture pattern + a
  fractal-noise filter overlay; a blurred drop shadow (`feGaussianBlur`).

Changes vs the prototype (deliberate): uint64 splitmix64 streams instead of mulberry32; integer-only maths (corner
rosette and fringe x in doubled coordinates); every layout now draws all three motifs (the prototype dropped the third
in Three Göls and forced a Tree of Life into Mihrab); Great Göl redesigned (end panels); Lattice centre column; 5 × 5
nazar bead with a guaranteed placement; künye widened to 14 bits (supply cap 10,000; the prototype had 12) with
separated bit cells; light outlines on dark grounds; shadow and a two-tone fringe; meanings in `<title>`/`<desc>`;
Abrash/Fringe no longer traits (8-trait cap).

## Traits (8 types, static `TraitTypes`)
| Type | Values |
|---|---|
| Intent | Protection 30 · Abundance 28 · Wish 26 · Strength 16 (%) |
| Main Motif | `<name>: <meaning>` (14 values, table below) |
| Companions | `<name> (<gloss>) + <name> (<gloss>)` |
| Layout | Three Göls 30 · Great Göl 22 (+1) · Lattice 18 · Bands 18 · Mihrab 12 (+2) |
| Border | `<name>: <meaning>` (5 values, table below) |
| Dyes | Madder & Indigo 22 · Buckthorn Gold 14 · Walnut & Fleece 12 · Pomegranate 14 · Night Indigo 12 · Highland Green 10 (+2) · Sinopia Earth 8 (+2) · Saffron & Plum 8 (+2) |
| Weaver's Mark | None · Nazar Bead (+3) · On the Loom (+4) · Nazar Bead + On the Loom |
| Rarity | Common < 1 ≤ Uncommon < 3 ≤ Rare < 5 ≤ Legendary < 7 ≤ Mythic |

Score: sum of the bracketed values of *drawn* traits (a trait pinned by params scores 0) + 1 when the main motif is
Hayat Ağacı or Sandık. 10,000 default seeds: Common 37.4 % / Uncommon 39.1 % / Rare 17.0 % / Legendary 5.2 % /
Mythic 1.3 %; Weaver's Mark None 86.1 / Nazar 8.9 / Loom 4.5 / both 0.5 %. 1 shared trait set in 512 tokens. Every
trait value ≤ 64 bytes (tested over all motif pairs). `Traits()` never renders: 2.1M gas with params parsing (z4).

### Motif dictionary (families by intent)
| Motif | Gloss | Meaning (trait text) | Families |
|---|---|---|---|
| Elibelinde | motherhood | motherhood and fertility | Abundance |
| Koçboynuzu | strength | strength, heroism and male fertility | Abundance, Strength |
| Bereket | plenty | plenty and a fruitful home | Abundance |
| Nazarlık | warding | protection from the evil eye | Protection |
| Yıldız | luck | happiness, luck and guidance | Wish, Strength |
| Hayat Ağacı | eternity | immortality and the line that goes on | Abundance |
| Pıtrak | defence | a thorn that wards off evil | Protection |
| Akrep | safety | safety from scorpions and all harm | Protection, Strength |
| Kurt İzi | valour | guarding the flock; courage | Protection, Strength |
| Saç Bağı | marriage | the wish to marry | Wish |
| Bukağı | unity | unity; a family never parted | Wish |
| Muska | talisman | an amulet for luck and safety | Protection |
| Turna | longing | love, longing and news from afar | Wish |
| Sandık | hope | the dowry chest: hope and a new home | Wish |

Borders: Kurt Ağzı — teeth that guard the flock and the home · Su Yolu — the flow of life, never broken · Göz Dizisi —
a row of eyes that seals the edge from harm · Muska Dizisi — a belt of triangle amulets · Yıldız Dizisi — guiding
stars all around. Meanings are the common folk readings of the motifs (as in the prototype's dictionary); the bitmaps
are drawn for this engine, not copied from any rug. The Gno package exposes `MotifMeaning(i)` / `MotifCount()`, the
twin `KILIMV2_MOTIFS`, for a site-side dictionary.

## Params (Studio)
Schema (`kilim.ParamsSchema`), property order = canonical order:
- `intent`: `Seeded` + Protection, Abundance, Wish, Strength
- `layout`: `Seeded` + Three Göls, Great Göl, Lattice, Bands, Mihrab
- `dyes`: `Seeded` + the 8 dye names

`ValidateParams` accepts `""` and exactly `JSON.stringify` of the values in that order, e.g.
`{"intent":"Seeded","layout":"Seeded","dyes":"Seeded"}` (= `DefaultParams`, renders like `""`). Non-ASCII stays raw
(`Three Göls`), `\u` escapes, spaces, other order or extra keys are rejected. Render/Traits panic on invalid params.

## Inputs used
`Seed`, `Params`, `TokenID` (künye). Not living: heights and moves are never read (`engine.Conformance` checks it).
Core passes the token id on `TokenURI`/`TokenMetadata`; `RenderWith`/`RenderWithInput` and the fingerprint use
`TokenID "0"` (künye 0). Traits never read `TokenID`.

## Sizes (bytes)
| Set | min | median | p99 | max |
|---|---|---|---|---|
| 10,000 default seeds (Go copy / TS twin, TokenID 9999) | 6,526 | 9,028 | 13,586 | **14,680** (SampleSeed(6950), Lattice, TokenID 10000) |
| Largest per layout | Three Göls 11,234 · Great Göl 11,264 · Lattice 14,680 · Bands 12,086 · Mihrab 11,100 | | | |
| Gno test, 90 renders through `engine.CheckSVG` | 7,538 | 9,291 | 14,306 | 14,306 |
| TS allowlist twin (`assertSvg.ts`), 14,000 renders (10,000 default + 2,000 Lattice + 2,000 Bands) | | | | 14,680, 0 failures |

`MaxSVGBytes` = 28,672 (~2× the measured max, within the 28 KB budget). Sample (fingerprint) render 9,947 B.

## Gas (gno v1.7.0, `gno-eng-kilim`, filetest `Gas:`; runs `eng-kilim-1`/`-2`)
| What | Gas |
|---|---|
| z0 baseline (package load + trivial call) | 1.14M |
| z2 worst raw render (SampleSeed(6950), 14,680 B) | 186.8M |
| **z3 worst TokenURI engine side** (render + `CheckSVG`) | **193.9M** (target ≤ 1,000M) |
| z5 worst Mihrab TokenURI side (SampleSeed(9441), 11,100 B) | 187.3M |
| z6 worst Great Göl TokenURI side (SampleSeed(1043), 11,264 B) | 179.0M |
| z1 Register engine side (ValidateParams + sample render + CheckSVG + Traits) | 159.3M |
| z4 one `Traits` call with params | 2.1M |
| **Register through the adapter** (`z1_register_gas_filetest` − `z0_baseline`: 176,519,652 − 561,933) | **176.0M** (target ≤ 350M) |

Hypothesis for chain gas: add tx overhead and package loading, ~+25–30M per Register as measured for the v1 engines
(README "sinopia4"), so gas-wanted ~250M for Register. The art is ~5× cheaper than v1's worst (383M) despite 1.8× the
cells: the field is painted with flat loops and stamps, not a per-cell distance field over several centres.

## Golden vectors
39 vectors in `realms/p/art/kilim/v2/kilim_test.gno` (`golden`) = `frontend/src/engines/kilimv2.test.ts` (`GOLDEN`):
SampleInput (+ canonical defaults), SampleSeed(0..15) with TokenID i+1, the largest seed of each layout, On the Loom,
Nazar Bead + On the Loom, a Mythic, empty and non-hex seeds, TokenID edge cases (16383, 16384 → 0, `c/7`, `""`,
`0042`), and six params combinations. They passed in Gno (run `eng-kilim-1`) and vitest; an independent Go
transliteration of `kilim.gno` matched the TS twin byte for byte on 6,000 renders (four params sets × 1,500 seeds).

## Fingerprint
`sha256(Render(SampleInput()))` = **`13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6`** (9,947 B;
Protection / Nazarlık / Kurt İzi + Akrep / Lattice / Kurt Ağzı / Madder & Indigo / Nazar Bead / Rare). Printed by
`TestFingerprint` in both the art package and the adapter; the adapter test pins it.

## Open points
- The fringe uses SVG2 plain `href` on `<use>` (as v1); very old renderers may drop the fringe (hypothesis).
- Text in `<title>`/`<desc>` is metadata only (not drawn), so OS fonts do not matter.
- Gas pins are exact; re-pin with `-update-golden-tests` if the gno build changes.
- Core's own suite was not run green in `gno-eng-kilim`: the tree's stale `r/engines/upload` (types/v1) breaks core's
  test preprocessing. Core was synced only so the adapter compiles; core is not changed by this work.

## Integration
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
Everything below is outside this task's files; the integration step adds it.
1. **Fingerprint reservation** (`realms/r/core/config.gno` `reservedFingerprints`): name `kilimv2`, fingerprint
   `13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6`, author = `platformAuthor` (the adapter's
   `author`, `// stage:engineAuthor`). Until then a squatter could only register it with their own author key after
   the p/ package is public (I-14 commit rule) — reserve before publishing.
2. **staticDeniedRealms**: add `engines/kilimv2` (payee deny set, like the other adapters).
3. **Policy**: `closed` (signature engine) in `deploy/realms/<chain>.json` `engines.kilimv2.policy`.
4. **Deploy wave**: addpkg `p/…/sinopia/art/kilim/v2`, then `r/…/engines/kilimv2`, then `Register` signed by the
   engine-author key (gas-wanted ~250M; test VM 176.0M), then `ClaimEngine`. No core API change needed.
5. **Frontend registry** (`frontend/src/engines/bundled.ts` `ENGINE_TWINS`, key `platformEngineId("kilimv2")`):
   `paramsSchema: KILIMV2_PARAMS_SCHEMA`, `validateParams: validateKilimV2Params`,
   `render: (seed, params) => kilimV2Svg(seed, params, tokenId)`, `traits: (seed, params) => kilimV2TraitList(seed, params)`.
   **The art depends on TokenID**: `EngineTwin.render(seed, params)` has no token id today, so either add an optional
   `tokenId` argument (default `"0"`, which is what Studio/RenderWith use) and pass it from `localArt.ts` for token
   art, or trust the local copy only for Studio previews. `twin-check.mjs` / `e2e-onyx.sh engine kilimv2` must pass the
   token id too. Fingerprint row in `bundled.test.ts` and `docs/engines/README.md` (MaxSVGBytes 28,672, Register
   176.0M test VM, fee 1 %).
6. **Site dictionary (optional)**: the motif meanings are already in the trait values; a token page could show the
   dictionary from `KILIMV2_MOTIFS` (or `MotifMeaning`) next to the traits.
