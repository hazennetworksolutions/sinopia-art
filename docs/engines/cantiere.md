# Cantiere engine: integrator notes

*2026-11-04. Gno v1.7.0, tested on the test VM. Measured values are from `gno test -v
-print-runtime-metrics` (gas = CPU cycles in the test VM) and the TS twin (node). Anything else is marked hypothesis.*

> "Cantiere is Italian for building site. Each token is a maquette of a hill town on an isometric drafting
> sheet. The storeys that are not built yet stand in red scaffolding, the way an underdrawing stands under a
> fresco."

## Files
| Path | What |
|---|---|
| `realms/p/art/cantiere/v1/cantiere.gno` | art package: `Manifest`, `ValidateParams`, `ParseParams`, `Traits`, `Render`, `SVG(seed, params)`, `TraitsOf`, `TraitString` |
| `realms/p/art/cantiere/v1/cantiere_test.gno` | golden vectors, conformance, params accept/reject, trait distribution, allowlist + sizes (360 renders), gas probes |
| `realms/r/engines/cantiere/` | stateless adapter (sinopia4: author + `AuthorFeeBps` 100 in `config.gno`, engine/v2 methods, `Register`; the sinopia3 plan-B `RenderSeed`/`TraitsSeed` are gone) + Register/Claim/RenderWith test |
| `frontend/src/engines/cantiere.ts` | byte-identical TS twin: `render(seedHex, params) -> {svg, traits}`, `cantiereSvg`, `cantiereTraits`, `cantiereTraitString`, `parseCantiereParams`, `validateCantiereParams`, `CANTIERE_PARAMS_SCHEMA` |
| `frontend/src/engines/cantiere.test.ts` | the same 25 golden vectors as the Gno test + params/schema checks |

Module paths: `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v1` and
`gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cantiere` (the deploy script rewrites the
`/r/…/sinopia/` part to the current set, e.g. `sinopia3/engines/cantiere`).

## Manifest
Name `Cantiere`, version `1.0.0`, license `CC-BY-NC-4.0` (sinopia4; `TBD` on sinopia3), `Living=false`, `MaxSVGBytes=32768`, FeeBps 100 (adapter).
Trait types (in order): `Plan, Material, Light, Scaffold, Openings, Garden, Water, Storeys, Rarity`.
Fingerprint sample (`SampleInput`, params `""`): 5,667 B, sha256 `69902dba…8d76` (golden row 0).

## Params (no-code engine)
`""` = showcase. Otherwise exactly the canonical JSON Studio's `encodeParams` produces (schema order, no
whitespace), e.g. `{"light":"Night","material":"Any","plan":"Any","scaffold":true}`. Everything else is rejected
(order, spacing, extra keys, unknown values, `{}`).

| key | type | values | effect |
|---|---|---|---|
| `light` | enum | Any, Morning, Evening, Noon, Night | pins Light |
| `material` | enum | Any, Tufa, Brick, Travertine, Painted Plaster, Concrete, Basalt | pins Material |
| `plan` | enum | Any, Hill Town, Ziggurat, Courtyard, Terraces, Towers, Ruin | pins Plan |
| `scaffold` | boolean | default true | false = no scaffolding (Scaffold=None) |

A param pins its trait **after** all trait draws, so every other trait of a seed is the same in every
variant (tested). The all-default canonical string renders exactly like `""`. Rarity is recomputed from the
pinned traits, so a pinned collection (e.g. all Night) has a shifted tier distribution.

## Measurements
**SVG size** (bytes): Gno, 360 renders (300 default + 6 param sets × 10): min 3,212 / p50 5,811 / p99 13,170 /
max 15,004. TS, 5,000 default seeds: p50 5,563 / p99 11,338 / max 15,448; 19,600 renders over every param
combination: p50 5,442 / p99 11,762 / max 15,174. (Prototype: p50 10,357 / max 18,476.)

**Gas** (Gno test VM; `TestGasEmpty` baseline ≈ 0.5M):
| What | Gas |
|---|---|
| Render, worst default seed (15,448 B) | 148.6M |
| Render, worst seed overall (Night + Painted Plaster + Terraces, 15,174 B) | 141.1M |
| Render + `engine.CheckSVG`, worst | 751.7M (AssertSVG ≈ 40k gas/byte dominates) |
| Render + CheckSVG + base64, worst (≈ TokenURI engine part) | 809.0M |
| `core.RenderWith` worst, via the adapter | 809.5M |
| Adapter `Register` (sample render + check + traits + record) | **300.1M** (Genesis on chain: 155M) |
| `Traits()` one token | ~0.67M default (67.2M / 100), ~0.8M with params; `core.EngineTraits` 2.0M incl. core checks |

Register gas-wanted suggestion: ~360M (measured + 20%), hypothesis until a real tx. TokenURI worst stays under
1B but only with ~20% headroom; the cost is AssertSVG per byte, not geometry.

**Traits / rarity** over 1,000 sample seeds (Gno = TS): Plan Hill Town 26.0 / Ziggurat 17.1 / Courtyard 19.3 /
Terraces 15.9 / Towers 14.7 / Ruin 7.0 %; Light Night 13.2 %; Scaffold Heavy 21.6 %; Garden Roof Gardens 12.8 %.
Score = sum of per-value scores (Ruin 3, Night 3, Basalt 2, Heavy 2, Roof Gardens 2, most others 0–1); tiers:
**Common 25.1 / Uncommon 38.7 / Rare 25.6 / Legendary 9.5 / Mythic 1.1 %** (cut-offs 3 / 5 / 7 / 9). Storeys
(3–10, tallest built column) is derived and not scored.

## Changes from the Python prototype (deliberate)
- Traits never render: Storeys comes from the traits stream (`hm` 5..8; Towers +2, Ruin −2) and the render
  raises the tallest dry column to exactly that height ("landmark"), so the trait always matches the picture.
- Every trait is visible (tested over 360 renders): Courtyard always has a pool (in the court), pools sit
  toward the front, a Cypresses / Roof Gardens token always gets at least one, Ruin's extra scaffolding only
  when Scaffold ≠ None.
- Storey height = bay width, so windows are two skewed `<pattern>` tiles (left/right) instead of one element
  per window; night lighting is an overlay pattern (3 × 4 bays). Columns on one diagonal never overlap, so each
  diagonal is a few merged paths per fill. Scale is fitted to the tallest stack (the prototype could overflow).
- The faces carry a thin ink outline (one `<g stroke>`), replacing per-top strokes.
Output is therefore not byte-compatible with `cantiere.py`; the Gno engine + TS twin are the reference.

## To integrate (not done here: files outside this engine's scope)
1. the private sinopia3 deploy tool: add both packages to `PKGS`; addpkg p/ + adapter + `Register` in **one** tx
   (code review L3 squatting), then `ClaimEngine` from the author key; check `VerifyEngine`.
2. `frontend/src/engines/localArt.ts`: add to `BUNDLED`. It is a params engine, so it needs the planned
   `render(seed, params)` signature and the `params !== ""` trust rule relaxed (per-render verification);
   with `params === ""` it works with today's code via `(seed) => cantiereSvg(seed)`.
3. `frontend/src/engines/studio.ts` `LOCAL_ENGINES`: register for instant Studio previews and local trait
   distribution (`cantiereTraits(seed, params)`).
4. Collection plan (koleksiyon-fikirleri §4): supply 200, fixed 20 GNOT.

## Open issues
- On-chain gas not measured (test VM only); Register and TokenURI should be simulated on Onyx before launch.
- AssertSVG cost (~40k gas/byte) makes TokenURI ≈ 0.8B for the largest tokens; if core's reader paths add
  more, consider a smaller `a` (bay width) cap for n = 8 Painted Plaster at Night (the worst case).
- QuickLook/WebKit renders the skewed patterns correctly; other renderers (wallets) not checked (hypothesis).

## sinopia4 (engine/v2 re-issue, 2026-11-10, WP-E)
- `p/art/cantiere/v1` imports `engine/v2`; render code byte-for-byte unchanged (only the import, `License: "CC-BY-NC-4.0"` and
  `Kind: engine.KindSVG` in `Manifest()`), fingerprint unchanged (golden tests, adapter `TestFingerprintReserved`,
  core's reserved table, TS twin).
- Adapter `r/engines/cantiere`: seven engine/v2 methods (`TraitTypes` = manifest list, `CheckLaunch` nil, `Media{}`),
  `config.gno` (`author` = engine-author key, `AuthorFeeBps` 100), no plan-B reads; `Register(cur)` must be signed by the
  engine-author key (reserved fingerprint, I-14).
- Gas with `p/safe/v2` (test VM, runs `wpe-1`/`wpe-2`): no `// Gas:` locks (probes in `cantiere_test.gno`); TestGasRegisterSample 69.1M cycles in run `wpe-1`.
- **Register (adapter, test VM): 82.5M** (`z1_register_gas_filetest` − `z0_baseline`); the sinopia3 numbers above are history.
