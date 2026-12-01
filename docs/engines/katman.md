# Katman — open PFP tool engine

## What it does

Katman composes PFP tokens from parts an artist uploaded. Params name a **kit**:

```
{"store":<0..999999999>,"palette":"Terracotta|Riso|Iznik|Sea Glass|Dusk|Sinopia|Mono|Kit Colours"}
```

`""` = `{"store":0,"palette":"Terracotta"}` (byte-identical render). Store 0 is the built-in demo kit; any other id is a
sealed `assets/v1` store laid out as a kit (below). For every token, one draw per layer from the final seed picks a part by
weight; the parts are stacked bottom-up under one root. With a palette, every layer gets `color="<ink>"` (the palette's
eight inks shuffled per token, layer k takes the (k mod 8)-th) over a paper `<rect>`; parts that paint with
`currentColor` take the ink, others are unaffected. "Kit Colours" emits no paper and no `color`.

| | |
|---|---|
| Art package | `realms/p/art/katman/v1` (`katman.gno` logic, `demo.gno` demo kit + palettes) |
| Adapter | `realms/r/engines/katman` (stateless; reads `assets/v1`) |
| TS twin | `frontend/src/engines/katman.ts` (+ wizard helper `katmanKit.ts`) |
| Kind / Living | `svg` / no |
| MaxSVGBytes | 28,672 |
| Licence / fee | `CC-BY-NC-4.0` (manifest; see Integration) / 100 bps |
| Intended policy | **open** (tool engine) |

### Traits
Trait types are the kit's layer names (≤ 8), values the drawn parts' names. Static per collection:
`TraitTypes(params)` = the store's tier (= layer) names; demo kit: `Ground, Body, Glaze, Face, Handle, Crown`.
Rarity = part weight / layer weight sum (`assets.Composition` already reports per value `slots` = weight).

Demo kit values (weight): Ground — Sun Disc 30, Bands 25, Arch 25, Polka 12, Plain 8 · Body — Jar 35, Amphora 25,
Pot 25, Pitcher 15 · Glaze — Zigzag 30, Dots 28, Wave 22, Twin Bands 12, Bare 8 · Face — Happy 30, Sleepy 25,
Surprised 18, Wink 15, Grumpy 12 · Handle — Single 35, Pair 30, None 25, Ears 10 · Crown — Flower 25, Lid 25,
Steam 20, Sprout 18, Bird 12. Palette is a collection setting, not a trait (a palette never moves the parts: separate
RNG streams).

## Design decisions

### 1. Storage: reuse `assets/v1`, no new store
A kit is an ordinary sealed asset store with a fixed layout ("kit format"):

| assets/v1 field | Katman meaning |
|---|---|
| trait types (1..8, ≤ 20 B) | layers, bottom first = z-order; = trait types of the collection |
| tiers | exactly the trait types, same order (one tier per layer) |
| artwork | one part: kind `chain`, mime `svg` |
| artwork tier | its layer |
| artwork values | the part's name in its own layer's column, `""` elsewhere |
| editions (1..10,000) | the part's rarity weight (store slots = Σ weights ≤ 10,000) |
| title | free (the wizard writes the part name) |
| order | artworks sorted by layer |
| bytes | exactly `Root(w,h)` + inner + `</svg>`, one w × h canvas (1..4096) per kit |

`Root(w,h)` = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H">`. Why tiers = layers: `assets.TierSlots`
returns every layer's weight sum in one O(layers) read, and because a layer's parts are consecutive editions, a point on
the layer's weight line *is* a slot: `assets.SlotArtwork` maps it to the part in O(log n). No per-token scan, no new
realm, no adapter state. assets/v1 already gives immutability (Seal), owner-only writes, chunked upload, sha256 and
`media.CheckImage` (AssertSVG ≤ 16 KiB) per part, plain-text names, and the composition/rarity read.

Empty part ("None"): `Root + <g id="k<k>-none"/> + </svg>` (unique bytes per layer, since a store refuses two equal
files; `emptyPart()` in the wizard helper).

### 2. Composition (z-order, viewBox, `<g>`, ids, allowlist)
`ComposeParts(seed, palette, parts)`: root = the first part whose root parses; for each layer the part's **inner**
(bytes between its root tag and the final `</svg>`) inside `<g>` / `<g color="#ink">`, layers bottom-up, empty
inners skipped, then `</svg>`. One canvas per kit (the root must be byte-equal across parts), so no per-part
transforms are needed.

**Why the result always passes `p/safe/v2`:** every stored part passed `AssertSVG` when its last byte arrived. Its root
tag is exactly `Root(w,h)` (checked) and AssertSVG refuses content after the root, so the document's last `</svg>`
closes that root: the inner is a balanced run of allowlisted elements/attributes/text at depth ≥ 1. Every allowlist rule
is local (element names, attribute names and values, text runs, entities, UTF-8 — concatenation of valid UTF-8 is valid),
so `Root + <g>inner_1</g> … + </svg>` passes. Core re-checks every render anyway. A part with another root or no
on-chain file (only possible in an unchecked kit, e.g. a Studio preview of a bad store) is left out, never spliced.
Tests: `TestComposeJunk` (Gno + TS), 96 demo renders in Gno and 2,400 demo + 600 kit renders in TS through
`chain/assertSvg.ts`, all store-kit tokens of `TestCollectionFlow` through `safe.AssertSVG`.

**Id namespacing** is a wizard rule, not a chain rule: `normalizePart(raw, k)` rewrites every `id`, `href="#…"`,
`xlink:href="#…"` and `url(#…)` of a layer-k part to the prefix `k<k>-`, so parts of different layers can never resolve
each other's gradients/clips/masks; `kitProblems` refuses foreign ids. On chain it would need a byte scan of every part:
measured **~5.3k gas per byte** for a minimal Gno loop (scratch benchmark, 16 KB = 87M; `strings.Index` 117M), i.e.
~1.4B for a 256 KiB kit at every Create — and a collision can only change the look of the artist's own kit, identically
in the twin preview (what you preview is what mints); it can never affect safety (proof above).

### 3. Per-token selection (deterministic, integer, identical in TS)
RNG = every Sinopia engine's FNV-1a + splitmix64. `Draw(seed, totals)`: stream `seed|katman|parts`, one `next()` per
layer (also for an empty layer, so later layers never shift), point = `next() mod total_k`. Part = the one whose
cumulative weight range contains the point (`Pick` walk in the art package / TS; `SlotArtwork` in the adapter —
`TestDrawIsSlotRange` and the store-kit goldens prove they agree). Inks: stream `seed|katman|inks`, Fisher-Yates over
the palette's 8 inks. Modulo bias ≤ total/2^64 (total ≤ 10,000): negligible.

### 4. Duplicate combinations: allowed
A token's render is a pure function of its seed and the immutable kit; re-rolling a duplicate would need every other
token's combination (state, or O(supply) work per read). Katman allows duplicates and the wizard shows the odds:
`kitStats(kit, supply)` → combinations, P(two tokens equal) = Π_layers Σ (w/W)², expected equal pairs
C(n,2)·P, P(any) ≈ 1 − e^−pairs, with a warning. (Possible later "unique" mode, not built: map token n to a
combination index through a salt-keyed permutation, `media.Slot`-style — exact uniqueness but uniform, i.e. it would
ignore weights.)

### 5. Validation: at Create, plus a read right after Seal
assets/v1 has no engine hook at Seal (and is not ours to change), so the full kit check runs where an engine can refuse:
`ValidateParams` in the owner's `CreateCollection` tx (I-16). `CheckKit(params)` exposes the same check as a query, for
the wizard right after `Seal` (gas ≈ 159M on the largest kit, under the 3B query cap).

`checkKit` — always (O(layers)): store exists and is sealed; 1..8 layers; tiers = trait types; every layer has weight;
no untiered part; ≤ 128 parts, all on chain, ≤ 262,144 B. In a tx (signer present): signer == store owner. In a tx
or `CheckKit`: every part (O(parts)) is an SVG; sorted by layer; exactly its own layer's value set; names unique per
layer; ≤ 64 per layer; file = the kit's `Root` + inner + `</svg>` (root parsed from part 1); and
`WorstBytes` (largest inner per layer + overhead under the chosen palette) ≤ 28,672.

Queries (`RenderWith`, `TraitsWith`, qeval has no signer) run only the O(layers) part, so Studio can preview any kit
cheaply; an unchecked kit still composes safely (§2) and an oversize render shows core's placeholder.
`CheckLaunch` refuses the demo kit (`store 0`) and an unsealed store. `TestKitChecks` covers each refusal through
both `CheckKit` and the owner's Create.

### Limits
| Limit | Value | Why |
|---|---|---|
| Layers | 1..8 | = assets/v1 MaxTraitTypes = MaxTiers; brief: ≤ 8 trait types |
| Parts per layer / kit | 64 / 128 | Create's full check ≤ ~160M; dictionary ≤ 100 values per type |
| Bytes per part | ≤ 16,384 | assets/v1 on-chain SVG cap |
| Kit bytes | ≤ 262,144 | bounds the full check (ArtworkBytes of every part) |
| Σ weights | ≤ 10,000 | assets/v1 MaxSlots |
| Canvas | 1..4096 per side | |
| Composed token | ≤ 28,672 B | checked at Create from part sizes (`WorstBytes`) |

## Size and gas (gno v1.7.0 test VM, tree `gno-eng-katman`, run `eng-katman-3`)

| What | Value | Where |
|---|---|---|
| Sample (fingerprint) SVG | 1,634 B | `TestFingerprint` |
| Largest demo token of 10,000 seeds | 2,586 B (SampleSeed(5552), Terracotta) | TS scan, `z2_worst_render` |
| Largest store-kit token | ≤ 28,672 B by check; worst test kit 28,300 B | `z3_worst_tokenuri` (URI 37,758 B) |
| Register (adapter, author tx body) | **18.7M** (19,285,695 − 570,006) ≤ 350M | `r/…/z1_register_gas` − `z0_baseline` |
| Register, engine side only | 7.1M (8,099,824 − 1,006,828) | `p/…/z1_register` − `z0_baseline` |
| Worst demo render / + CheckSVG | 2.7M / 10.9M | `p/…/z2`, `z3` |
| Demo Traits (canonical params) | 1.8M | `p/…/z4_traits` |
| **Worst store-kit `core.TokenURI`** | **217.0M** (1,431,438,202 − 1,214,396,202) ≤ 1.0B | `r/…/z3_worst_tokenuri` − `z2_worst_tokenuri_base` |
| Worst store-kit `core.TokenTraits` | 17.3M (1,231,722,655 − 1,214,396,202) | `r/…/z4_worst_tokentraits` − `z2_…_base` |
| Full kit check, largest kit (128 parts, 259,584 B) | 158.6M (1,879,911,460 − 1,721,340,927) | `r/…/z6_maxkit_check` − `z5_maxkit_base` |

Worst TokenURI kit: 8 layers × 16 parts, one 3,500 B-inner part per layer weighted 1000 against 15 × weight 1, names
of the maximum lengths (20/32 B), the token that drew all eight big parts: TierSlots + 8 × (SlotArtwork binary search +
ArtworkBytes) + compose + core's AssertSVG (28.3 KB of short rects, the dear case) + base64. On chain add ~20M cold
load (hypothesis, as the other engines).

## Golden vectors and fingerprint
- **Fingerprint** `f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef` (sha256 of
  `Render(SampleInput())`, demo kit, Terracotta, 1,634 B; traits Sun Disc / Amphora / Dots / Wink / Single / Steam).
  Printed by `TestFingerprint` in both Gno packages; not yet in core's reserved table (`core.ReservedAuthor` = "").
- Demo kit: 34 rows (SampleInput, canonical defaults, SampleSeed 0..23, empty seed, non-hex seed, one per palette) in
  `realms/p/art/katman/v1/katman_test.gno` (`golden`) and `frontend/src/engines/katman.test.ts` (`GOLDEN`).
- Store kit: 16 rows over the shared 64 × 64 three-layer test kit (`testKit` / `TEST_KIT_LAYERS`, ids, gradients,
  non-ASCII text, empty parts) in `katman_test.gno` (`kitGolden`, through `ComposeParts`),
  `realms/r/engines/katman/fixture_test.gno` (through a real sealed store and `core.RenderWith`/`EngineTraits`) and
  `katman.test.ts` (`KIT_GOLDEN`).
- `demo.gno` and the generated block in `katman.ts` hold the same literals; any drift breaks the sha256 vectors.

## Tests
- Gno (`eng-katman-3`, all green): art package 11 tests + 5 gas filetests; adapter 7 tests (`engine.Conformance`,
  fingerprint, demo kit, Register by the author only + claim + open policy + RenderWith, store-kit goldens + signer
  rules, `TestKitChecks` (12 refusals), `TestCollectionFlow`: thief refused, paramsTaken, demo kit not launchable,
  Create → Launch → mint 12 → reveal → every `TokenURI`/`TokenTraits` = `RenderWith`/`EngineTraits` of its seed and
  passes AssertSVG) + 7 gas filetests.
- Frontend: `npx vitest run src/engines/katman.test.ts src/engines/katmanKit.test.ts` → 63 passed; eslint on the four
  files clean; `npm run typecheck` clean; full `npm run lint`: 0 errors, 1 warning in another agent's `pafta.ts`.

## Create wizard (frontend design note)
Not built here; the pure helpers are in `frontend/src/engines/katmanKit.ts`.

1. **Kit** — artist adds layers (name, order by drag; ≤ 8; checked with `checkName`, reserved names refused) and drops
   SVG files per layer. Each file goes through `normalizePart(raw, layerIndex)`: strips XML declaration/doctype/
   comments, takes the canvas from `viewBox="0 0 W H"` (or integer width/height), writes the canonical root, prefixes
   ids/references with `k<k>-`, and checks the allowlist (`svgProblem`, with `svgFixHint` for the message). Part name
   defaults to the file name; weight slider (1..). "Add None" uses `emptyPart(k, w, h)`.
2. **Preview** — live grid of tokens from sample seeds with `kitSvg(seed, kit, params)` (byte-identical with the chain)
   and a palette picker; rarity table from the weights; `kitStats` shows combinations and the duplicate odds for the
   planned supply (warn when `anyDuplicate` > ~5 %).
3. **Check** — `kitProblems(kit, params)` must be `[]` (same rules as the chain, plus the id rule): layers, part
   counts, names, weights (Σ ≤ 10,000), equal canvas, unique files, ≤ 256 KiB, worst token ≤ 28,672 B.
4. **Upload** — `kitStore(kit, label)` gives `NewStore(label, traitTypes, tiers)` (tiers = layers), the
   `AddArtworks` lines (batches of 100) and the files for `AppendBytes`, reusing the existing upload pipeline
   (`chain/uploadTx.ts` planners, fees, resume by `nextUpload`), then `Seal`.
5. **Verify** — query `katman.CheckKit(params)` (must be `""`) and `core.RenderWith(katman, params, seed)` for a few
   seeds against the local twin.
6. **Create** — `mint.Create(…, engine = katman, params)` signed by the store owner; then phases/Launch as any
   collection. No Bind step (the adapter is stateless).

## Integration
> **Core-final round 2026-11-12** ([../mainnet/core-final-round.md](../mainnet/core-final-round.md)): item 8's
> `OriginCaller` workaround is gone. The adapter implements `engine.CreateGate`: `GateCreate` gets core's creator and
> runs the owner rule ("katman: the creator does not own store <id>") and the full kit check; `ValidateParams` is the
> same cheap check in every context (previews stay open). A realm creator (K-2) that owns a store now works too. Art
> package, fingerprint and goldens unchanged.
> **Applied 2026-11-11** by the integration step; status per item, deferred items and run ids: [integration-2026-11.md](integration-2026-11.md).
What the integration step must add (this agent wrote only its own dirs):

1. **Core reserved fingerprint** (`realms/r/core/config.gno` reserved table): `katman` →
   `f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef`, author = platform engine-author key; then
   `docs/engines/README.md` row (MaxSVGBytes 28,672; params store, palette; Register 18.7M test VM).
2. **Register gas**: 18.7M in the test VM; suggest `gas-wanted` 60M on chain (+25–30M rule, hypothesis until the
   R-step measures it).
3. **Policy**: `open` (deploy profile `engines.katman.policy`). Art theft is closed by the adapter's owner rule and
   core's `paramsTaken`, not by the policy.
4. **Deploy wave**: `p/art/katman/v1` (imports engine/v2) before `r/engines/katman`, which imports core **and
   `assets/v1`** — deploy it after assets/v1 in the same set; Register + Claim + SetEnginePolicy(open) with the
   author key. The module paths follow kilim's (`…/sinopia/art/katman/v1`, `…/sinopia/engines/katman`); staging
   rewrites the r/ prefix (the adapter's assets import too).
5. **Licence**: the manifest says `CC-BY-NC-4.0` (brief). That fits the demo kit; a store kit's art belongs to its
   artist (the upload engine says "artist's own"). Decide whether the tool engine's manifest licence should read
   e.g. "kit: artist's own; demo kit CC-BY-NC-4.0" (changes no fingerprint: the licence is not in the sample).
6. **`frontend/src/engines/bundled.ts`**: `EngineTwin.render(seed, params)` has no token id or store access. Add
   Katman with `paramsSchema = KATMAN_PARAMS_SCHEMA`, `validateParams = validateKatmanParams`, and render/traits for
   **store 0 only** (`katmanSvg`, `katmanTraits`; they throw for a store kit). For store kits the site needs a
   **kit loader + kit-aware twin**: read `assets.Info(store)` (sealed, tiers = layers), page `assets.Artworks(store, o, 20)`
   (tier, traits, editions, sha256, size) and fetch each part's bytes (`ArtworkBytes`/`ArtworkDataURI`), verify
   sha256 per part, build a `KatmanKit` (layers in tier order, parts in artwork order, weight = editions), cache it by
   store id (a sealed store never changes), then `kitSvg(seed, kit, params)` / `kitTraits(seed, kit)`. Trust rule as
   today (fingerprint equal, not living, params canonical) **plus** kit fully loaded and hash-verified; keep the
   background compare with the chain's TokenURI. Suggested shape: `katmanTwinFor(kit): EngineTwin` or an optional
   `EngineTwin.kit?: (params) => Promise<KatmanKit>` hook in `localArt.ts`/`studio.ts`.
7. **Reader page sizes** (`r/reader`): a store-kit token's traits cost up to 17.3M (core.TokenTraitList → adapter
   Traits: 8 × SlotArtwork + ArtworkMeta), vs ~1–2M for generative engines. `MaxTraitCounts` 500 would be ~8.7B, over
   the 3B query cap; treat Katman collections with `store ≥ 1` like media engines (`MaxUploadCards` 20,
   `MaxUploadTraitCounts` 50 → ≤ ~0.9B) — e.g. extend `isMedia(engineID)` to an "assets-backed" list containing the
   Katman adapter (hypothesis until measured through the reader). `StudioTraits` (200 seeds) over a store kit would be
   ~4B: Studio should count rarity locally with the kit twin (or n ≤ 50).
8. **Core API: nothing missing for the engine to work; designed around:**
   - `ValidateParams(params)` does not receive the creator, so the art-theft rule reads `OriginCaller` (as the
     upload engine does) and tells queries (no signer) from transactions; a future engine API could pass the creator
     explicitly.
   - No engine hook at `assets.Seal`: kit checks run at Create, plus the `CheckKit` read for the wizard.
   - No per-collection uniqueness hook: duplicates allowed (§4).
   - The adapter needs no payee-deny entry beyond core's built-in engine-adapter rule (it holds no coins).
