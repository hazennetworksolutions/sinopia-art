# Realms — Sinopia on Gno.land

> **Public snapshot note.** Ops and deploy tooling (`scripts/deploy-*.sh`, `e2e-onyx.sh`, `scripts/showcase-onyx.sh`, the platform beacon service), the internal work-package notes (`docs/mainnet/wp-*`, the internal mainnet plan, `docs/onyx-mvp-results.md`, the design document cited as "design §n" or "§n", the storage-cost analysis and the wallet-hardening notes) and the security review reports referenced below are not part of this repository.

Overview: [`../docs/architecture.md`](../docs/architecture.md) (one page). The internal design document cited as §n is not part of this snapshot. Audit of the prototype (RA) and the security audit of these realms
(SA-*, 2026-10-31) are kept outside the repo.
Working namespace on Onyx: `NS = g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06`, brand slug `sinopia`.
The provenance hash domain is `safe.Domain = "art"` and does not follow the brand or the path.

**Live on Onyx since 2026-11-03 (core-v2 review fixes code review M1/L2/L3): realms under `gno.land/r/NS/sinopia3/…`, p/
packages reused unchanged under `gno.land/p/NS/sinopia/…`** (see `../docs/onyx-mvp-results.md`, "Core-v2 review fixes
(sinopia3)"; frontend profile `deploy/chains/onyx-1.json`). Sources name `gno.land/r/NS/sinopia/…`;
the private sinopia3 deploy tool (default `SUB=sinopia3`) rewrites the r/ paths when staging (p/ is shared).

**Superseded, do not use:** `gno.land/r/NS/sinopia2/…` (pre-mainnet core of 2026-11-01: has code review M1/L2/L3);
`gno.land/r/NS/sinopia/…` (first r/ set of this release: market without the deposit
sentinel, wrong deposit return in empty trees); everything under `g1pq6pxhgxk2uw5shg5le6glfydpxcu74k0zh069` (the
audit-fix set: no storage packing, no engine fee, market gifts the listing deposit to the buyer); everything under
`g19dzk54hhsdc3gllpksuj6gu4a3e6fl8cr6rn4w` (pre-audit prototype sets, has first audit M1–L5, and the spike). They stay on chain
(immutable), unused; the frontend config no longer points at them.

## sinopia4 (pre-mainnet core v4)

**Status 2026-11-12: written, tested and API-final (core-final round), not deployed.** The core is written as if it froze for mainnet; it is rehearsed
on Onyx first under `gno.land/{p,r}/NS/sinopia4/…` (plan the internal mainnet plan§4). Everything else in this
README (package map, deploy order, API, upload section) describes the **live sinopia3 set** unless a line says
"sinopia4"; keep it as history while sinopia3 serves the open showcase sales (≈ 2026-11-25).

What changed vs sinopia3 (details and decisions: `../docs/mainnet/wp-{a,c,d,e,f,g,h,i}-notes.md`, integration
`../docs/mainnet/wp-z-report.md`):

| Area | sinopia4 |
|---|---|
| p/ packages | new versions `p/safe/v2` (single-pass SVG scanner ≈ 3k gas/B, was ≈ 30k; same accept/reject set and error texts as v1 except the WP-J J-4 rule below, proven on a 5,431-case Gno / 147,692-case TS differential corpus; `RawStrField`; image/CID checks moved in), `p/types/v2` (`LaunchSpec.Mode`, `CollectionInfo.Mode/TraitTypes/Salt`), `p/engine/v2` (7-method `Engine`: + `TraitTypes(params)`, `CheckLaunch`, `Media`; `Manifest.Kind` svg/media), `p/media/v2` (image/CID delegate to safe/v2). Art packages keep `p/art/<name>/v1` (render code untouched, fingerprints unchanged) but import engine/v2; licence `CC-BY-NC-4.0`. |
| core | ENG-M1 fix: **reserved fingerprints in source** (`config.gno`: the six engines + the upload card), commit–reveal `ReserveFingerprint`, unclaimed squats stop blocking after `UnclaimedHoldBlocks`, admin `engine.deprecate` (I-14); **media in core** (`TokenURI` = checked raster data URI / `ipfs://` CIDv1 / allowlisted SVG, I-15; `TokenCard`, `TokenMediaInfo`; `TokenMetadata` via `RawStrField`, no out-of-gas at 256 KiB); per-collection trait lists; engine launch gate `CheckLaunch` (T14, I-16); typed `Salt`; **open seed mode** (`mode:"open"`, I-17); payee deny set (`payee.deny`, 16 static platform realms, I-18; 26 since the ten new engine adapters, 2026-11-11); `CollectionsByEngine`, `RenderWithInput`, paged `PendingOps`, `Version()` = `sinopia-core/4`; K-1: `Approve(cid, to, tid)` / `TransferFrom(cid, from, to, tid)` (grc721 order) and every cid argument accepts `"c/<cid>"`; per-chain values only in `config.gno`; WP-J fixes J-1/J-2/J-3 below. |
| mint/market/reader/gallery | mint `Launch(…, beaconSource, mode)`; market keys listings by the bare id (one listing per token for both cid spellings); reader/gallery read art, traits and metadata **through core only** (M-30: no import of engines/upload or assets/v1, wave 1 stands alone); reader media page caps `Cards` 20, `TraitCounts` 50. |
| engines | six adapters implement engine/v2 (`TraitTypes` static, `CheckLaunch` nil, `Media{}`), author + fee in `config.gno` (genesis 0 %, showcase 1 %), plan-B `RenderSeed`/`TraitsSeed` removed (M-20); `Register(cur)` must be signed by the reserved author key. |
| uploads | engines/upload v2.0.0 = **media engine** (core serves the file), T14 + upload review I2 residual closed by core, `mimeVerified` (upload review I6); assets/v1 unchanged except **stored text refuses `< > & " \`** (WP-Z: keeps core's per-token JSON on the fast path; the wizard mirrors it). |
| drand | provider repointed to the v4 core (wave 4, optional; `p/drand/v0` = gnolang/gno#6268 head). |
| tooling | the private deploy tool (chain-generic stage + gate + waves + bootstrap + check), profiles `../deploy/realms/{onyx-1.sinopia4,gnoland-1}.json`, site profile `../deploy/chains/onyx-1.sinopia4.json` (`NEXT_PUBLIC_PROFILE=onyx-1.sinopia4`), beacon `--profile`. `deploy-onyx.sh` and `showcase-onyx.sh` stay the sinopia3 tools. |

**Core-final round (2026-11-12, `../docs/mainnet/core-final-round.md`; API change log in `../docs/mainnet/wp-c-api.md`).**
The last core changes before the v4 core is frozen; nothing was deployed yet, so the API could still move:
- **A — first owner.** Core records the address every token was minted to (run-length records next to the packed token
  state: 41 B per run of one owner per 128-token bucket, no per-token object) and exposes it as `FirstOwner(cid, tid)`,
  `TokenState` `"firstOwner"` and `engine.Input.FirstOwner` (token reads of Final collections only). No distinct-owner
  count: it needs an unbounded per-token owner history (decision in the round's notes).
- **B — non-transferable (soulbound) collections**, invariant **I-20**: `CollectionSpec.Soulbound`, fixed at creation,
  royaltyBps 0; core refuses every transfer (also via `RealmTeller`, by the grc721 hook) and every approval; owners may
  burn after Final; collection JSON `"soulbound"`, `Info.Soulbound`; mint/v1 `CreateSoulbound`; market/v1 `List`
  refuses; gallery and site show "Non-transferable", the site has no list button for them and offers the option in the
  create wizard (sinopia4 profiles only).
- **C — engine-facing gaps.** `engine.Engine` is unchanged (the frozen art packages' test engines still implement it);
  optional `engine.CreateGate` (`GateCreate(Collection)` with the creator, at CreateCollection) and `engine.LaunchGate`
  (`GateLaunch(Collection)` with the mode, right after CheckLaunch); `engine.Input.Salt` (final salt on token reads).
  Pafta refuses open mode and places tokens from `Input.Salt` (no `core.Info` read-back); Katman's art-theft rule judges
  core's creator in `GateCreate` (no `OriginCaller`). `RenderWithInput` gains `firstOwner`. No fingerprint or golden
  moved; the art packages' gas locks moved by a constant (engine/v2 is larger) and were re-pinned — the only lines
  changed under `p/art/**`.

**WP-J security-review fixes (2026-11-10, independent review of core v4; full run
`fixj-7`: 39 dirs, lint clean, 35 `ok` + 4 spike dirs without tests, rc 0):**
- **J-4 (Medium)** `p/safe/v2` `AssertSVG` (and the TS twin `frontend/src/chain/assertSvg.ts`) refuses any attribute
  value containing `image(`, `image-set(`, `cross-fade(` or `element(` (ASCII case-insensitive with Go lower-casing, so
  `-webkit-image-set(` and `İmage(` too: these CSS functions take a URL as a string, which needs no `:` and no `url()`),
  and `mask` must be exactly `none` or `url(#id)`. Error texts `"svg: attribute <a> uses a CSS image function (image,
  image-set, cross-fade, element)"` / `"svg: mask must be none or url(#id)"`. v2 is now **stricter than v1 exactly
  there** (corpus: 115 cases v1 accepts and v2 refuses, 143 with another first error; TS diff: 175 / 2,211; 0 other
  differences; all 47,000 engine outputs still pass). **Residual: `p/safe/v1` (live, sinopia3) is unchanged** and still
  accepts e.g. `mask="image-set('//host/x.png' 1x)"`; harmless on our surfaces (site `<img>`/blob, gnoweb `<img>`,
  `data:` contexts never fetch sub-resources), but a third party that inlines a sinopia3 token SVG into HTML or serves
  it from an http(s) origin would let the browser fetch the URL.
- **J-1 (Low)** `Launch` (both modes, incl. a relaunch after `AbortLaunch`) refuses an engine that is unclaimed,
  deprecated or superseded, like `CreateCollection`; sales already Scheduled or later are not touched.
- **J-2 (Low)** every `RegisterEngine` must be signed by the manifest author (`OriginCaller == Manifest.Author`), not only
  the reserved/salted paths; the code review L3 "same author" exemption is therefore keyed on the new record's author. All
  documented flows already comply (adapters' `Register(cur)` and the upload adapter are signed by the author key in
  `deploy-chain.sh`; drand's `Register` is a provider, not an engine).
- **J-3 (Low, rule documented)** a commit reservation supersedes only records registered **after** its commit height;
  a record registered at or before it (claimed or not) is never superseded by it; the unclaimed hold is unchanged.
  This was already what `priority` encoded; it is now explicit in `conflicts` and tested. Residual by design: a
  reservation made after the art went public but before the author's own `Register` still wins — third-party authors
  must `ReserveFingerprint` **before** publishing the p/ art package.

**Engine access policy (2026-11-11, I-19; design, API, gas: `../docs/mainnet/engine-access-policy.md`):** the engine
author chooses who may create collections with the engine: `closed` (signature engine, **default of every
registration**: only the author), `licensed` (the author + creators holding a licence: max collections, optional own
fee, granted/revoked per address) or `open` (tool engine: anyone). Judged in `CreateCollection` only — a later policy
or licence change never touches existing collections (Drafts still launch). Only the claimed manifest author changes
it (`SetEnginePolicy`, `GrantLicence`, `RevokeLicence`); no admin op (the admin keeps `engine.deprecate`). For every
policy a non-empty `(engine, params)` byte string already used by **another** creator is refused (`paramsTaken`, one
sha256-keyed avl entry per pair; `""` exempt; the same creator may reuse it). Reads `EnginePolicy`, `Licensed`,
`Licence`, `Licences`, `ParamsTaken`, `CreateRefusal`; engine JSON `policy`/`licences`, collection JSON `access`.
Bootstrap (`deploy-chain.sh register`, profile `engines.<name>.policy`): kilim, strata, rubrica, cantiere, giornate
stay `closed`; genesis and upload are set `open` by the author key right after `ClaimEngine`. Test fixtures that
create as non-authors open their engine (`SetEnginePolicy … open`) after the claim. Full run **`pol-4`** (39 dirs:
lint clean, 35 `ok` + 4 spike dirs without tests, rc 0; core re-run `pol-5` after a comment-only edit, rc 0); frontend
573 tests; `deploy-chain.sh selftest` 43/43, `dryrun` rc 0.

**Ten v2/new engines (2026-11-11, `../docs/engines/integration-2026-11.md`, table `../docs/engines/README.md`):** Kilim v2,
Strata v2, Rubrica v2, Cantiere v2, Giornate II (`p/art/<name>/v2`, adapters `r/engines/<name>v2`) and Sima, Cinar, Ebru,
Pafta, Katman (`p/art/<name>/v1`, `r/engines/<name>`), all engine/v2, `CC-BY-NC-4.0`, author fee 1 %. The v1 packages
stay untouched (they back sinopia3). In core: **all ten fingerprints are in the in-source reserved table**
(`config.gno`, 17 rows; `z_reserved_fp_filetest` checks every row against `sha256(Render(SampleInput()))` of the art
package) and all ten adapters are in `staticDeniedRealms` (26 static payee denials). Every adapter test asserts the
reservation (`ReservedAuthor == author`, a squatter gets "is reserved for", record `"reservation":"source"`).
Policies: Katman `open` (tool engine, set by `deploy-chain.sh register` right after the claim), the other nine `closed`.
Deploy: **wave 5** of both profiles (each art p/ right before its adapter; Katman last because its adapter imports
`r/assets/v1` from wave 3 — the gate's E-WAVE rule refuses it earlier). Engine-specific behaviour:
- Kilim v2, Strata v2, Rubrica v2, Cantiere v2 draw `Input.TokenID` (token number in the art): core passes the token id on
  `TokenURI`/`TokenMetadata`, `"0"` on `RenderWith`/`RenderWithInput` and for the fingerprint.
- **Cinar is living** (`Height`, `MintHeight`, `LastMoveHeight`, `Moves`; no distinct-owner count or transfer history in
  core, so its "Notches" count transfers). Its season calendar is anchored to **gnoland-1** heights (frozen offset
  4,184,000; 24,000 blocks per chain day); on Onyx the same formula on Onyx heights runs ~18 days behind the real
  calendar (2026-11-11) and drifts with the block-time difference.
- **Pafta** needs a beacon-committed reveal of exactly 256 tokens. Its `CheckLaunch` refuses any other supply, but core's
  `CheckLaunch(cid, params, maxSupply)` cannot see the launch mode (core sets the mode after the call), so an open
  launch is not refused by the engine (it would render standalone sheets, no shared map). Held by the platform: closed
  policy, profile launch rule checked by `deploy-chain.sh` (static + `check` over every Pafta collection), the e2e study.
  The adapter reads `core.Info(cid)` (salt, mode, state) on every placed Render/Traits; `Sheet`/`Sheets` reads after Final.
- **Katman** reads a sealed `assets/v1` kit store owned by the creator; store 0 is a preview-only demo kit. Engine
  licence `CC-BY-NC-4.0`, a kit's art belongs to its artist. **Reader:** Katman collections get the media page sizes
  (`Cards` 20, `TraitCounts` 50, and `StudioTraits` 50 for the Katman engine): a kit token's traits cost up to ~17.3M
  (`TraitCounts(500)` would be ~8.7B). The reader derives the Katman id from its own path in `init` (no import, no
  staging rewrite); test `r/reader/reader_katman_test.gno`.
Gas locks re-pinned by this step: every adapter's `z1_register_gas` (+6,600 gas: the larger reserved table; new engines
+10–35k by their position in it), the new adapters' read locks that include a Register (cinar z2, ebru z2, giornatev2
z2/z3, katman z2–z4, pafta z2–z4, rubricav2 z2, sima z2), core storage +12 B in the market/v1 and engines/upload bytes
locks; and, from the full tree sync (not this change), the art locks of `kilim/v2` (+12), `pafta/v1` (+18), `sima/v1`
(−15) whose per-engine trees had stale packages. No render output, fingerprint or golden SVG moved.

API: `../docs/mainnet/wp-c-api.md` (core, frozen C1), read shapes of uploads in `../docs/mainnet/wp-f-notes.md`
("F read shapes"), mint/market/reader/gallery changes in `../docs/mainnet/wp-d-notes.md`. The frontend parses real core
output from `r/core/z_core_contract_filetest.gno` (`frontend/src/chain/core4.test.ts`) and
`r/engines/upload/z_upload_contract_filetest.gno` (`uploadContract.test.ts`).

Tests — every package dir in one run (lint + test, gno v1.8.0; see "Tests" below for the checkout):

```sh
bash scripts/gno-test.sh ~/src/gno     # every package dir: lint + test
```

Result 2026-11-10 (WP-Z, `../docs/mainnet/wp-z-report.md`): run **`wpz-5`** (39 dirs: sinopia4 packages, the sinopia3 v1
p/ packages, `p/drand/v0` + provider, every spike) → `gno lint` clean, 35 packages `ok`, 4 spike dirs without test
files, **rc 0**; the `-v` runs before it count **582 tests + filetests PASS, 0 FAIL**. Worst-store reads:
`python3 scripts/gas-bounds.py <-v log>` (reader and upload suites, all OK).

Deploy runbook: the deploy tool (the private deploy tool: stage, gate, waves of `maketx addpkg`, bootstrap,
read-only check) drives the waves and bootstrap order recorded in `../deploy/realms/onyx-1.sinopia4.json`; it is
kept with the operator's private tooling and is not part of this snapshot.

Measured gas, sinopia3 → sinopia4 (test VM unless noted; "on chain" = sinopia3 Onyx measurement; sinopia4 on-chain
numbers come with the rehearsal, R5):

| Call | sinopia3 | sinopia4 | §2.5 target | Source |
|---|---|---|---|---|
| `Register` genesis · kilim · strata · rubrica · cantiere · giornate | 155M · 527M · 596M · 620M · 329M · 347M (on chain) | 59.4M · **300.7M**¹ · 180.5M · 135.4M · 82.5M · 77.7M | ≤ 80 · 250¹ · 280 · 300 · 180 · 200M | WP-E `z1−z0` |
| `assets.AppendBytes` completing a 16 KiB SVG | 486.75M (on chain) / 490M | **55.3M** | ≤ 150M | WP-F |
| AssertSVG per byte (real documents) | 28.8–31.8k gas/B | **2.6–3.3k gas/B** | ≤ 8k | WP-A |
| kilim worst `TokenURI` (engine side) | 763.4M | 383.3M | strata worst ≤ 0.6B | WP-E z3 |
| `core.TokenURI` 256 KiB PNG | ≈ 1.01B (adapter) | **1.004B** | ≤ 1.3B | WP-F |
| `core.TokenMetadata` 256 KiB PNG | out of gas | **1.05B** | ≤ 1.4B | WP-F |
| `mint.Create` (on-chain estimate = s3 + Δ test VM) | 28.65M | ≈ 29.7M (+1.07M) | ≤ 33M | WP-D |
| `mint.AddPhase` · `mint.Launch` | 11.39M · 16.68M | ≈ 11.45M · ≈ 16.8M (open ≈ 15.6M) | ≤ 12M · ≤ 19M | WP-D |
| `mint.Mint` 1 · 2 · 10 | 23.15M · 22.41M · — | ≈ 23.3M · ≈ 22.5M · ≈ 27M | ±5 % · ±5 % · measure | WP-D |
| `core.Approve` · `market.List` · `market.Buy` · `CancelStale` | 11.96M · 17.67M · 27.44M · 17.65M | ≈ 12.0M · 17.9M · 27.8M · 17.8M | ±5 % | WP-D |
| `ReserveFingerprint` (core part) | — | 1.5M (+ ~20M cold load on chain, hypothesis) | ≤ 15M | WP-C |
| `upload.Bind` | 19.8M | 1.6M | — | WP-F |
| reader worst store `Cards(…, 20)` | 558M | **629M** (+13 %)² | unchanged or lower | WP-Z `wpz-2` |
| reader worst store `TraitCounts` | 827M (200) | **718M** (50)² | unchanged or lower | WP-Z `wpz-2` |

¹ accepted exception, plan §2.5 (render-bound; ≤ 350M on chain). ² after assets/v1 refuses `< > & " \` (WP-Z); before
that (WP-D `wpd-6/7`): Cards 2.16B (20) / 1.01B (10), TraitCounts 3.60B (200) / 2.54B (100). Cards stays 13 % over
sinopia3 because every card now fetches its traits through core (adapter `Traits` + `ValidateTraitsFor`, M-30) instead
of the store's pre-escaped batch; the media cap for TraitCounts is 50 for the same reason (≈ 11M per counted token).

## Package map

| Dir | Package path | Kind | Address (pkgaddr.py) |
|---|---|---|---|
| `p/types/v1` | `gno.land/p/NS/sinopia/types/v1` | shared value types (State, Phase + Dutch `PriceAt`, specs, Fees) | — |
| `p/safe/v1` | `gno.land/p/NS/sinopia/safe/v1` | text/SVG checks, bps math, payee split, merkle, provenance hashes, JSON writer | — |
| `p/engine/v1` | `gno.land/p/NS/sinopia/engine/v1` | `Engine` interface, Input/Trait/Manifest, `Conformance` | — |
| `p/art/genesis/v1` | `gno.land/p/NS/sinopia/art/genesis/v1` | genesis engine = pure port of nftgen1 | — |
| `r/core` | `gno.land/r/NS/sinopia2/core` | **immutable** ledger: collections, grc721 tokens + packed token state, royalty, commit–reveal v2 + pluggable randomness, engine registry + author fees, fees, admin timelock | `g10y2gr5zv8cxynrv9rpkdx4sulhuvvkx7xemhuy` (on chain = `SelfAddress()`) |
| `r/mint/v1` | `gno.land/r/NS/sinopia2/mint/v1` | replaceable minter: phases, fixed/Dutch, allowlists, lifetime caps, settlement (protocol + engine author + payees) | `g1txm87xjzxevcdqm3avdly4jlxl59fgr98aqyfk` |
| `r/market/v1` | `gno.land/r/NS/sinopia2/market/v1` | **immutable** approval-based fixed-price market, no escrow, deposit return | `g1k8q3dp7v3aufc5p5hq528gydlwgr0pkdxdfjyp` |
| `r/engines/genesis` | `gno.land/r/NS/sinopia2/engines/genesis` | stateless adapter registering genesis with core (author fee 100 bps) | `g1j7jeyw8e26s9v5rua99ulq2s9v54yrnfpet9ll` |
| `r/reader` | `gno.land/r/NS/sinopia2/reader` | `private = true` batch JSON reads | `g1nquss0sjfctcuf7d3tlqg5r8745j5xxrupcdqr` |
| `r/gallery` | `gno.land/r/NS/sinopia2/gallery` | `private = true` gnoweb Render | `g1n53nfjag8hcz70877mx5wz9dsldz275hx6vfet` |
| `p/art/kilim/v1` | `gno.land/p/NS/sinopia/art/kilim/v1` | Kilim engine (flat-woven rugs, params: dyes/field/loom/abrash) — `../docs/engines/kilim.md` | — |
| `p/art/strata/v1` | `gno.land/p/NS/sinopia/art/strata/v1` | Strata engine (geological sections, params: era/section/bedding/folding) — `../docs/engines/strata.md` | — |
| `p/art/rubrica/v1` | `gno.land/p/NS/sinopia/art/rubrica/v1` | Rubrica engine (invented scripts, params: script/layout/vellum/damage) — `../docs/engines/rubrica.md` | — |
| `p/art/cantiere/v1` | `gno.land/p/NS/sinopia/art/cantiere/v1` | Cantiere engine (isometric hill towns, params: light/material/plan/scaffold) — `../docs/engines/cantiere.md` | — |
| `p/art/giornate/v1` | `gno.land/p/NS/sinopia/art/giornate/v1` | Giornate engine (frescoes mid-work, params: palette/stage/patches/grain) — `../docs/engines/giornate.md` | — |
| `r/engines/kilim` | `gno.land/r/NS/sinopia3/engines/kilim` | stateless adapter, author NS, fee 100 bps (**not deployed yet**) | `g1pzzvw3mj8ncz2ujdxmefprhcl490rsmtkkvtk5` |
| `r/engines/strata` | `gno.land/r/NS/sinopia3/engines/strata` | same (**not deployed yet**) | `g15r2fpw5nn82mhekjv3tnap445ztcyp263v08p8` |
| `r/engines/rubrica` | `gno.land/r/NS/sinopia3/engines/rubrica` | same (**not deployed yet**) | `g1weyhew5g8l7v3cvp7tadhmd6zy5ru6tc2nnumj` |
| `r/engines/cantiere` | `gno.land/r/NS/sinopia3/engines/cantiere` | same (**not deployed yet**) | `g1q0rgvz82wj6kakemetf7n3vk2uqvy0pv7sx8qr` |
| `r/engines/giornate` | `gno.land/r/NS/sinopia3/engines/giornate` | same (**not deployed yet**) | `g15xtvc8dzs0rc6cyfrtsvhr2v47utykf75wuf8z` |
| `p/media/v1` | `gno.land/p/NS/sinopia/media/v1` | uploaded collections: kinds/types/limits, CIDv1 grammar, `CheckImage`, `PermKey`/`Permute`/`Slot`, `Badge` (**live since 2026-11-04**) | — |
| `r/assets/v1` | `gno.land/r/NS/sinopia3/assets/v1` | **immutable** asset stores: packed records, byte log, traits/tiers, irreversible `Seal`; no coins (**live since 2026-11-04**) | `g1ttlp82dkj7m3ryxg89ycf7xjak469sxhwmgn6w` |
| `r/engines/upload` | `gno.land/r/NS/sinopia3/engines/upload` | **immutable** engine/v1 adapter "Sinopia Upload": Bind/Unbind/Settle, token reads, badge; fee 0 (D3), fingerprint `a5342e88…df350` (**live, registered + claimed 2026-11-04**) | `g1r887u0qqypypf0kg7qe8ahu63nu57cwsgw7m7w` |
| `r/reader` (new version) | `gno.land/r/NS/sinopia3/reader` redeployed in place (fallback `…/reader2`) | the reader with upload reads (imports engines/upload); `private = true` (**redeployed in place 2026-11-04**; reader2 not used) | in place: unchanged; fallback `g1pmg62ygefhapjyfqa2ajls26m0vt7mkx5qwwns` |
| `r/gallery` (new version) | `gno.land/r/NS/sinopia3/gallery` redeployed in place (fallback `…/gallery2`) | the gallery with upload views (imports engines/upload + assets/v1); `private = true` (**redeployed in place 2026-11-04**; gallery2 not used) | in place: unchanged; fallback `g18ecewttfumc3zhyrcagxva36e25h6fay9dr4zm` |
| `r/randomness/drand` | `gno.land/r/NS/sinopia3/randomness/drand` | randomness provider: drand **evmnet** rounds, BN254 signature verified on chain with `gno.land/p/drand/v0` (gnolang/gno#6268), permissionless `Submit`; see "drand provider" below (**not deployed; needs #6268's `p/drand/v0` on chain**) | `g18lhx7za583zlezlzgvrs82ey45dhn2f7d0v6d8` |
| `spike/*` | `gno.land/r/NS/sinopia/spike/*` | §5.5 spike, Onyx only — see `spike/README.md` (tested here; deployed only under the old namespace) | |

Import direction: p/ ← core ← {mint, market, engines/*} ← {reader, gallery}. core imports no mutable realm.
Uploaded collections: `p/media/v1` ← `r/assets/v1` (imports no realm) ← `r/engines/upload` (also core, engine/v1, safe,
types) ← {reader2, gallery2}. Core imports none of them (design `../docs/uploaded-collections.md`, §0a overrides). Each
`r/engines/<name>` imports only `p/art/<name>/v1`, `p/engine/v1` and core. Engine index (fingerprints, Register gas,
params): `../docs/engines/README.md`.
The c/og wrapper (§2.5.8) and offers/v1 (phase 2) are not written yet.

## Tests

Target: **gno v1.8.0** (commit `fc79041`, the same commit as the v1.8.0-rc.1 tag that Onyx runs); the gas goldens were re-pinned on it (59 package dirs
green, 25 Nov 2026). Older result notes below say gno v1.7.0 (`e4c2e7d9fe0f`) where that is what they were measured on.
To run the tests locally, check out gno at that tag and use the helper, which
copies every package of `realms/` to `examples/gno.land/<module path>` inside that checkout (packages import each other by
their `gnomod.toml` module paths), builds `gno` from it unless `GNOBIN` is set, and runs `gno lint` + `gno test`:

```sh
git clone --branch v1.8.0 --depth 1 https://github.com/gnolang/gno ~/src/gno
bash scripts/gno-test.sh ~/src/gno p/safe/v2 p/art/starter/v1 r/engines/starter   # small packages, seconds
bash scripts/gno-test.sh ~/src/gno r/core -- -v                                    # larger suites take minutes
```

Result 2026-11-01 (pre-mainnet core, NS `g1jz6…ul06`): `gno lint` clean and `gno test -v` **123 PASS, 0 FAIL** (107
tests + 16 filetests) over all 16 packages incl. spike. New: `r/core/zz_pack_fee_test.gno` (packed token state incl.
the tid 128/129 bucket boundary, uint32 guard, nonce/moves equivalence, P2 lock guard, engine-author fee + caps),
`r/core/zz_randomness_test.gno` + `z_randomness_provider_filetest.gno` (provider registry, 2/2 and grace beacon-only
paths, late-request and garbage-value refusals, first audit M2 with only a provider, deprecation; a drand-shaped provider in
its own realm), `r/mint/v1/zz_engine_fee_test.gno` (primary engine fee exact split + Quote, waiver for the author,
snapshot vs cap, P2 wallet-cap guard), market tests for the deposit return / `(cid, tid)` API / encoding, the invariant
driver extended (exact per-party splits on every mint and buy incl. engine fee and deposit return, author-made
collections, `MintedBy` -1 after Final; 3 seeds × 300 steps, ~19.5 G test gas), and 12 storage filetests
`r/market/v1/z_bytes_*` (see the internal storage-cost analysis, §8).

Result 2026-10-31 after the security-audit fixes (new namespace): `gno lint` clean and `gno test -v` **88 PASS, 0 FAIL**
over all 16 packages incl. spike (tests + filetests). New: `zz_audit_*_regress_test.gno` in safe, core, mint, market,
gallery (every former `TestAuditPoC_*` scenario, now asserting the safe behaviour), `r/core/z_evil_validate_filetest.gno`
(I-12 on tx paths) and the randomized invariant driver `r/market/v1/zz_invariants_test.gno` (3 seeds × 300 steps,
~22 G test gas, every action class exercised: create/launch/beacon/reserve, mint + cap probe, creator/beacon reveals incl.
beacon-first and grace probes, finalize, approve/approve-all/revoke, list, buy + dead-listing probe, cancel/cancelStale,
transfer, burn, trade pause + cancel). Before that: 79 PASS after the rename to `…/sinopia/…`.

Coverage by design §8.1 / invariants:
- money paths with balance checks: create fee + refund, fixed-price, multi-payee split, free mint, Dutch steps
  with refund and `maxUnitPrice` rejection, market Buy (protocol fee + royalty via sub-treasury + seller + refund),
  `DistributeRoyalties` rounding; **I-3** asserted after every mint/buy (minter/market balance unchanged), **I-4** exact splits.
- commit–reveal: early reveal, wrong/short secret, reused commitment, beacon order + grace, fallback after deadline,
  abort before mint, `VerifyProvenance` on every badge (2/2, creator-only, beacon-only, fallback).
- I-1/I-2 admin caps, timelock, two-step admin transfer, pause never blocks transfer/burn/distribute/cancel and expires;
  I-5 supply/count/reserve caps; I-6 phases frozen after launch; I-7 TokenURI == engine render of the final seed;
  I-8 stale listings (moved, round-trip, revoked approval); I-9 lifetime wallet cap across phases; I-11 transfer lock;
  I-12 adversarial engine filetest (write refused, panic contained, active SVG replaced); I-13 text/SVG rejects.
- RA regressions: H-1 (control/bidi chars, JSON escaping), H-2, M-5, M-6, M-9 (gallery escaping), M-10, L-1, L-4, L-12.
- Security audit (SA): M1 creator after beacon / in grace, M2 opt-out refused + no creator-only reserve + `fair`,
  M3 SVG allowlist (4 audit bypasses + ~50 variants), M4 gallery plain text, L1 commitment squatting, L2 pause budget,
  L3 re-approval, L4 single-leaf merkle, L5 platform-realm payees/treasury, I-4/I-5/I-9 fixes, I-10 window boundary,
  I-11 deadline boundary + sell-out, I-12 tx paths.
- Randomized invariant driver: 3 seeds × 300 steps (the design asked for 500; 300 keeps the test under ~25 G gas).
  Gas/deposit: measured on Onyx for the MVP flow (`../docs/onyx-mvp-results.md`), mint n=10 still open.

Test-mode lessons (gno v1.7.0, apply to every future test here):
1. `testing.SkipHeights` replaces the whole context — chain id and caller included; use the fixtures' `skip()`.
2. `testing.SetRealm` must be in the same function as the `cross(cur)` call it is meant for; `IssueCoins`/`SetOriginSend` go before it.
3. `revive()` keeps state: a vetoed grc721 transfer leaves its token half-moved in memory (hooks run after the write) — use a throwaway token.
4. Realm state persists across tests in one package run, the block height does not: undo pauses, admin changes, fee changes.
5. `uassert.Equal` does not take named int types (`types.State`) — compare `.String()`.
6. A `private` realm's value retained by another realm aborts at realm finalization with an unrecoverable panic (not `revive`-able).

## Deploy order (Onyx, `maketx addpkg` / `maketx call` only)

Automated by `../scripts/deploy-onyx.sh all` (idempotent; `SUB=` for a realm sub-namespace) — steps:

Stage each dir without `*_test.gno` and `*_filetest.gno` (RA L-10), addpkg in this order, and wait after each until
`vm/qinertpaths` no longer lists it (inert policy, rehearsal note B-1):

1. `p/types/v1` → `p/safe/v1` → `p/engine/v1` → `p/art/genesis/v1`
2. `r/core` → `r/engines/genesis` → `r/mint/v1` → `r/market/v1` → `r/reader` → `r/gallery`
3. Per ported engine, in this order: kilim, strata, rubrica, cantiere, giornate — `p/art/<name>/v1` → `r/engines/<name>`
   → **at once** `engines/<name>.Register()` → `core.ClaimEngine` → check the record (author = NS, fingerprint as in
   `../docs/engines/README.md`). The script does this inside `deploy` (code review L3, see below).
4. Configure while core has **no collection** (bootstrap: ops apply without the 48 800-block timelock):
   `core.ProposeOp("minter.add", "<mint/v1 path>")` + `core.ExecuteOp("<id>")`; optionally `beacon`, `fee.*`, `treasury`.
5. `engines/genesis.Register()` (anyone; 155M gas on sinopia3, 400M wanted — it renders the sample), then
   `core.ClaimEngine("<engines/genesis path>")` from the author key. `setup` also re-runs step 3's Register/Claim for any
   engine that is on chain but not registered yet.
6. Check `core.SelfAddress()` (qeval) against the address table above (RA H-5); `deploy-onyx.sh check` reads every
   engine record, `VerifyEngine` and the fingerprint, and scans `core.Engines` for our fingerprints at foreign paths.

7. **Uploaded collections (WP9), `../scripts/deploy-onyx.sh uploads`** (only after mint/v1 is a minter): `p/media/v1` →
   `r/assets/v1` → `r/engines/upload` → **at once** `upload.Register()` + `core.ClaimEngine(<upload path>)` from the author key
   (same fast-poll ordering as step 3, ENG-M1: the adapter's sample card is in the adapter's own source, so the squat window
   opens at its addpkg; `fp_free` checks the fingerprint first) → `r/reader` and `r/gallery` **redeployed in place** (review
   upload review I2: the original creator may re-add a private realm, vm keeper `checkRedeployPermission`; `publish` re-adds a live
   private path only while its source lacks the upload import, and waits for the enable; **accepted on Onyx 2026-11-04**, `../docs/onyx-mvp-results.md` "Uploaded collections") — fallback
   `READER=reader2 GALLERY=gallery2` (new paths). `check_uploads` (also part of `check`) reads the engine record,
   `VerifyEngine`, `AssetsPath`, `StorageBadge("1")` = computed and that reader/gallery are the new versions. Then
   `deploy-onyx.sh profile` checks everything again and only then copies `../deploy/chains/onyx-1.uploads.json` (same paths,
   `uploadsDeployed: true`; `onyx-1.uploads.reader2.json` for the fallback) over `onyx-1.json`; the site is rebuilt and
   deployed by the site deploy rule. End-to-end on Onyx: `e2e-onyx.sh upload` (see "Uploaded collections").
   Stage note: `stage <dir> <pkgpath>` rewrites the module line, so a dir can go out under another name; reader and gallery
   read their own path from `cur.PkgPath()`.

Register gas wanted per engine (sample render + AssertSVG + Traits in the tx; `register_gas` in the script): genesis
400M, kilim 650M, strata 700M, rubrica 850M, cantiere 400M, giornate 450M, upload 80M (hypothesis). Package addpkg gas and max deposits are in
`PKGS` (hypothesis for the five new engines until the first real tx: ≈1.5k gas and ≈340 ugnot deposit per source byte).

**code review L3 and one multi-message tx: not possible on Onyx.** The plan was addpkg p/ + addpkg adapter + call Register in
one tx so nobody can register a fee-free adapter around our public art in between. Onyx (like mainnet) runs
`code_submission_policy = "inert"`: in gno v1.7.0 `AddPackage` only parks the package, which "becomes callable only after
an approver sends MsgEnablePackage" (`gno.land/pkg/sdk/vm/keeper.go`, read in the gno v1.7.0 source). So a Register
message cannot run in the addpkg's tx, and the enable is a pkg_approver's tx, not ours. (tm2 txs can carry several
messages and `gnokey sign`/`broadcast` take such a tx; the policy is the blocker.) Residual risk: between the enable of
our `p/art/<name>/v1` and our Register, someone can enable and Register their own adapter around it; they would then
own that fingerprint in this core (only the first engine's author can deprecate it), and our engine could only come
back as a new `p/` version with a different sample. Mitigation: each engine's p/ art is published only right before its
adapter (not with the other p/ packages), Register + Claim run immediately after the adapter is enabled (10 s poll),
`check` verifies author + fingerprint and scans for squatters; a squat shows up as a failed Register ("engine renders
the same art as …"). On Onyx the approver enabled within ~10 s, so the window is roughly two polls (hypothesis).

## API for frontend

Names and shapes below are what the realms return; where they differ from `frontend/src/chain/schemas.ts` the
frontend must adapt (noted ⚠).

| Need | Call | Returns |
|---|---|---|
| collection(s) | `core.Collection(cid)`, `core.Collections(off, lim≤50)`, `core.CollectionsByCreator(addr, off, lim)` | JSON object/array: `cid, name, symbol, description, creator, engine, params, minter, state, maxSupply, minted, reserved, royaltyBps, royaltyAddress, primaryPayees, royaltyPayees, startHeight, endHeight, createdHeight, token, engineAuthor, engineFeeBps` (+ `revealDeadline, useBeacon, beaconSource, badge, fair` after launch). `engineFeeBps` = what a sale pays now (Launch snapshot ∧ platform cap; before Launch the current quote; 0 when creator = author). States: `draft scheduled minting closed final` (no "revealing"; reveal happens in `closed`). `badge` is `""` before Final. |
| cards | `reader.Cards(cid, off, lim≤50)` | `[{tid, owner, ownerName, traits:[{trait_type,value}], listing:{id,price}\|null}]`, burned tokens skipped |
| rarity % | `reader.TraitCounts(cid, off, lim≤500)` | `{n, counts:{type:{value:count}}}` — 1000 tokens = 2 calls (gas cap is a hypothesis, S-4) |
| studio | `reader.StudioTraits(engineID, params, from, n≤200)` | same shape, over `engine.SampleSeed(from…)` |
| art | `core.TokenURI(cid,tid)` (or `reader.Art`) | `data:image/svg+xml;base64,…`; placeholder before Final |
| traits / state / seed | `core.TokenTraits`, `core.TokenState`, `core.TokenSeed` | JSON array / `{mintHeight,lastMoveHeight,moves}` / `""` before Final |
| token listing | `market.ListingOf(cid, tid)` (live only), `market.Listing(cid, tid)` (stale too) | listing JSON or `null` |
| listing(s) | `ListingsByCollection(cid,off,lim)` (price asc) | `{id, cid, tid, seller, price, deposit, moves, height, engineFeeBps, live}`; stale ones listed with `live:false`. ⚠ a listing is addressed by `(cid, tid)`; `id` is only a sequence number for events. ⚠ no `ListingsBySeller` (and no `listings` in `reader.Profile`): use the indexer (`Listed`/`Cancelled`). |
| buy quote | `market.Quote(cid, tid)` | `{live, id, seller, price, deposit, total, protocolFee, royalty, royaltyTo, engineFee, engineAuthor, sellerProceeds}` — attach `total` to `Buy` |
| floor | `market.Floor(cid)` | lowest live price, `-1` if none |
| provenance | `core.Provenance(cid)`, `core.VerifyProvenance(cid)` | `{cid, chainId, state, minted, reserved, useBeacon, beaconSource, round, creatorCommit, beaconCommit, entropy, creatorSecret, beaconSecret, salt, badge, revealDeadline, finalHeight, verified}` ⚠ no `domain` (it is `"art"`), no `reserves[]` list (use `reserved` + `Reserved` events) |
| engines | `core.Engine(id)`, `core.Engines(off,lim)`, `core.VerifyEngine(id)`, `core.RenderWith(id, params, seed)`, `core.TraitsWith(...)` | `{id, pkgPath, name, version, description, license, author, feeBps, effectiveFeeBps, paramsSchema, traitTypes, living, maxSvgBytes, fingerprint, status, registeredHeight}` (`feeBps` = author fee fixed at registration, `effectiveFeeBps` = under today's cap); `core.EngineFee(cid)` → `(author, bps)`; status `unclaimed unverified reviewed deprecated`. `pkgPath` = the adapter realm (read it and its imports with `vm/qfile`). ⚠ no `mutable`: a private (re-deployable) adapter cannot register (spike A9), and statefulness is not detectable on chain — show `VerifyEngine` + `status`. ⚠ no per-engine `collections` count yet. |
| sale | `mint.Phases(cid)`, `mint.Price(cid, h)`, `mint.Eligible(cid, addr, proof)`, `core.MintedBy(cid, addr)` (exact before Final, `-1` after), `mint.Quote(cid, count, h)` → `{count, unitPrice, cost, protocolFee, protocolBps, engineFee, engineBps, engineAuthor, payees:[{address, amount}]}` | phases `{kind,set,startHeight,endHeight,startPrice,floorPrice,stepBlocks,stepAmount,walletCap}` ⚠ fixed price has `stepBlocks=stepAmount=0`; `Price` is `-1` outside phases; `Eligible` = `{phase, kind, eligible, reason, remainingCap, price}` ⚠ `phase=-1` when closed and `remainingCap=-1` = no cap |
| pause | `core.Paused(scope)`, `core.PauseBudget(scope)` | bool / `{until, used, windowStart, windowEnd, left}` |
| approvals | `core.ApprovalNonces(cid, tid, owner, operator)` | `(tokenNonce, operatorNonce int64)` — what market/v1 pins in a listing (first audit L3) |
| fees | `core.Fees()`, `core.PrimaryFeeBps(cid)`, `core.ListingDeposit()` | `{createFee, primaryBps, secondaryBps, treasury, createFeeCap, protocolFeeCapBps, royaltyCapBps, engineCapBps, engineFeeCapBps, listingDeposit, listingDepositCap}`; `ListingDeposit` = the deposit return market/v1 pins into a **new** listing |
| randomness | `core.RandomnessProviders(off, lim)` | `[{id, name, active, registeredHeight}]`; only `active` ones can be a `beaconSource` |

Transactions (all `maketx call`/Adena `m_call`): `mint.Create(name, symbol, desc, engineID, params, maxSupply, royaltyBps, primaryPayees, royaltyPayees, expectedCID)` +send createFee (1 GNOT on Onyx; payees must be wallets, not platform realms) ·
`mint.AddPhase(cid, kind, set, startH, endH, startPrice, floorPrice, stepBlocks, stepAmount, walletCap)` · `mint.Launch(cid, creatorCommit, revealWindow, useBeacon, beaconSource)` (`beaconSource` `""`/`committed` or an active provider path) ·
`mint.Mint(cid, count, maxUnitPrice, proof)` +send ≥ count×price (excess refunded) · `mint.Reserve(cid, n)` · `core.RevealCreatorSecret(cid, secret)` · `core.Finalize(cid)` ·
`core.Approve(cid, tid, <market addr>)` / `SetApprovalForAll` · `market.List(cid, tid, price)` · `market.Buy(cid, tid, expectedPrice)` +send ≥ price + the listing's pinned `deposit` (`core.ListingDeposit()` at List, 407,700 ugnot by default, ≤ 5 GNOT; paid to the seller; = `Quote.total`) · `market.UpdatePrice(cid, tid, price)` · `market.Cancel(cid, tid)` · `market.CancelStale(cid, tid)` · `core.TransferFrom` · `core.Burn` · provider collections: the creator's reveal binds the round; `core.RequestRandomness(cid)` (grace period, silent creator) and `core.FulfillRandomness(cid)` / `core.Finalize(cid)` (anyone, before or after the deadline) take its value.
Creator commit = `sha256("art|commit|v2|" + chainId + "|" + cid + "|creator|" + secret)`, secret 32–256 bytes, computed client-side.
Order with the committed beacon: `Launch` → beacon `BeaconCommit` → `Reserve` (core refuses a reserve before the beacon
commits) → sale. With a randomness provider nothing is committed: `Launch` → `Reserve` → sale → creator reveal (binds
`provider.Target()` in the same tx) → `FulfillRandomness` (any later block). Silent creator: `RequestRandomness` in the
grace period (keeper) or the first `Finalize` after the deadline binds; a later `Finalize`/`FulfillRandomness` takes the
value. `Finalize` falls back (creator-only / fallback) only after `ProviderWaitBlocks` (24,400) without a value.
While a beacon is configured `Launch` requires `useBeacon=true`; `Reserve` always needs a beacon launch (first audit M2).
Reveals: the creator until `revealDeadline - 254`, the beacon after the creator or inside those last 254 blocks (a
beacon-first reveal finalizes at once as beacon-only); `Finalize` after `revealDeadline`, never for a sale with 0 mints.
Never put a secret in any tx before the reveal window — wallets and gnokey simulate on the node first.
The frontend's hash domain is set explicitly (`provenanceDomain: "art"` in the chain config), not derived from the path.

Events (pkg_path = emitting realm), all with `cid`; per-token ones with `tid`:

| type | from | attributes |
|---|---|---|
| `Minted` | core (per token) | cid, tid, to |
| `Transfer` | core (per token, every move incl. market sales) | cid, tid, from, to |
| `MintBatch` / `Reserved` | core | cid, to, first, last |
| `Sale` | mint/v1 | cid, buyer, first, last, unitPrice, protocolFee, engineFee, engineAuthor |
| `Listed` | market | id, cid, tid, seller, price, deposit |
| `PriceUpdated` | market | id, cid, tid, price |
| `Bought` | market | id, cid, tid, seller, buyer, price, protocolFee, royalty, engineFee, engineAuthor, deposit |
| `Cancelled` | market | id, cid, tid, reason (`cancelled` \| `stale` \| `sold`) — a sale also emits `Cancelled{reason:sold}` |

A listing is live while owner == seller, moves unchanged, and the approval it was listed under is still in place and
untouched: any later `Approve` of that token (per-token listing) or `SetApprovalForAll(market, …)` by the seller
(approval-for-all listing) kills it for good, even when it approves again (first audit L3). Frontend: "unlist" = `Cancel`.
| `CollectionCreated`, `CollectionScheduled` (+ beaconSource, engineAuthor, engineFeeBps), `CollectionState`, `BeaconCommitted`, `CreatorRevealed`, `BeaconRevealed` (+ provider, round for a provider), `RandomnessRequested`, `RandomnessProviderRegistered`, `CollectionFinal`, `RoyaltiesDistributed`, `Engine*`, `Op*`, `Paused`/`Unpaused` | core | see source |

grc721 itself also emits `Transfer`/`Approval` from `gno.land/p/nt/grc721/v0` with the token id `…/core#c/<cid>.<SYM>.<seq>` (no `cid`); filter history on pkg_path = core.

## Uploaded collections (engines/upload + assets/v1)

Design and decisions: `../docs/uploaded-collections.md` (**§0a overrides the rest**, §0b = API change log); realm notes and
measurements: `../docs/upload-implementation-notes.md`; frontend: `../docs/upload-frontend-notes.md` (F1, reads + collector
views), `../docs/upload-wizard-notes.md` (F2, creator wizard). 

Decisions (§0a): D1 engine-only on the live sinopia3 core (a media-capable engine/v2 belongs to the pre-mainnet core freeze);
D2 IPFS by CID (artist pins anywhere; optional in-browser Pinata upload with the artist's own JWT, memory only; platform
pinning later); D3 upload engine fee 0; D4 on-chain SVG ≤ 16,384 B, raster ≤ 262,144 B per artwork, ≤ 4 MiB on chain per
store, ≤ 10,000 artworks; D5 svg/png/webp/jpeg (no gif/avif); D6 no ordered/pinned/buyer-picks modes; D7 hidden set later;
D8 the site shows only the cover and the set composition (drop table) before Final; D9 platform-chosen gateways + privacy
note (site footer and token page); D10–D12 testnet as recommended, no on-chain previews, no mint/v1.1 now.
**D4b (upload review M1):** ≤ 8 trait types, values ≤ 32 B, ≤ 100 distinct values per type, ≤ 255 per store; record pages 20;
composition counters kept by the writes and names escaped once, so every read of the largest acceptable store stays ≤ 1B
test gas (`r/reader/zz_worst_gas_test.gno`, `../scripts/gas-bounds.py`; numbers in `../docs/upload-implementation-notes.md`).

API the frontend uses (JSON shapes = `z_upload_contract_filetest.gno` golden output, parsed by
`frontend/src/chain/uploadContract.test.ts`; schemas in `frontend/src/chain/schemas.ts`):

| Need | Call | Returns |
|---|---|---|
| store header / resume | `assets.Store(id)` | `{id, owner, label, state:"draft"\|"sealed", createdHeight, sealedHeight, artworks, slots, onchainN, ipfsN, onchainBytes, received, complete, nextUpload (-1 = done), badge, traitTypes, tiers}` |
| records / resume | `assets.Artworks(id, off, lim≤20)`, `assets.ArtworkJSON(id, idx)` | `[{index, kind:"chain"\|"ipfs", mime:"svg"…, mimeType, size, have, complete, editions, slotStart, slotEnd, sha256, digest (dag-pb root), cid ("" on chain), title, tier, traits:[{trait_type,value}]}]` |
| drop table | `upload.SetComposition(cid)` (or `reader2.SetComposition`) | `{collection, store, ready, reason, set: assets.Composition}`; Composition = `{store, sealed, artworks, slots, tiers:[{name, artworks, slots}] low→high, untiered, traits:[{trait_type, values:[{value, artworks, slots}], none}]}` |
| readiness / mint gate | `upload.Status(cid)` (or `reader2.UploadStatus`) | `{cid, upload, state, store, bound, ready, reason, badge, settled, maxSupply, slots}`; reason ∈ not-upload no-store store-not-sealed bound-elsewhere supply-mismatch unbound ready |
| badge | `upload.StorageBadge(cid)` | computed \| onchain \| ipfs \| mixed \| unbound |
| token art record | `upload.TokenArtwork(cid, tid)` | `{collection, tid, revealed, ready, reason}` + after Final and ready `{store, artwork, slot, edition, editions, assignment, kind, mime, mimeType, size, sha256, digest, cid, uri, tier, tierSource:"creator", title, traits}`; ⚠ the collection id is `collection` (`cid` is the IPFS CID); `uri` = `ipfs://<cid>` or `""` for on-chain art |
| bytes | `upload.TokenImage(cid, tid)` / `upload.TokenURI` | `data:<mime>;base64,…` for on-chain art (≈ 1B gas at 256 KiB), `""` / `ipfs://…` for IPFS; core placeholder before Final |
| traits | `upload.TokenTraits`, `TraitsBatch(cid, off, lim≤20)`, `reader.Cards(…, lim≤20)` (via `upload.TraitJSONLists`) | real names: Tier, creator types, Edition e/E (E>1), Storage; `[{Status: Unrevealed}]` before Final, `[{Status: Not ready}]` Final but unbound |
| trait counts | `reader.TraitCounts(cid, off, lim≤200)` = `upload.TraitCounts` | `{n, counts:{type:{value:n}}}`, order Tier, creator types (values in dictionary order), Edition, Storage; counted by `assets.CountsJSON` over integer ids |
| metadata | `upload.TokenMetadata(cid, tid)` | design §10.2 (`properties.collection, store, artwork, edition, storage, cid?, title, tier, tierSource, assignment, fair`) |

Creator transactions (one allowlist: `frontend/src/chain/msgs.ts` SPECS = trade calls + `CREATOR_SPECS` from
`frontend/src/chain/uploadRules.ts`; ≤ 4 messages per tx): `assets.NewStore(label, traitTypes, tiers)` ·
`assets.AddArtworks(id, batch)` (≤ 100 lines `kind|mime|size|sha256|cid|editions|tier|title|v1…vN`) ·
`assets.AppendBytes(id, idx, offset, chunk []byte)` (≤ 262,144 B per call, base64 in the MsgCall, decoded by the keeper; the
call that completes an SVG runs sha256 + AssertSVG: gas wanted ≈ 40M + 34k/B ≈ 600M at 16 KiB, a raster chunk ≈ 50M) ·
`assets.Truncate(id, keep)` · `assets.Seal(id)` · tx A = `mint.Create(…, engineID = upload path, "store:<id>", maxSupply =
slots, …, expectedCID)` + send the create fee (`sendRange` 1..1,000 GNOT) + `upload.Bind(cid)` · tx B = `mint.AddPhase`×1..3 +
`mint.Launch` · `core.BeaconCommit` (beacon) · sale · reveals · `upload.Settle(cid)` (anyone, after Final). Deposit caps =
1.5× the measured bytes × storage price.

Residual risks (accepted, documented):
- **ENG-M1 / code review L3 on the upload card.** The registration sample (`cardSVG`) is in the adapter's source; between its addpkg and
  our `Register` someone could register a copy of it and own the fingerprint in this core. Mitigation: fingerprint check
  before publishing, Register + Claim right after the enable (1 s poll), `check` scans for squatters. With fee 0 a re-wrap
  earns nothing; a squat would only force a new adapter version with another card.
- **T14 unbound collections.** A collection created on the upload engine but never bound (or bound to a store whose slots ≠
  supply) can still be launched and minted by other clients; it never shows art (`[{Status: Not ready}]`,
  `core.TokenTraits = [{Storage: Not bound}]`, red badge). This site hides the mint form (`MintBox` gate on `Status.ready`) and
  re-checks in `planMint`; the full fix is a mint/v1.1 that refuses `Launch` (D12, not now).
- **Reader/gallery redeploy (upload review I2).** In place is the default (keeps `core.Render`'s gallery link and core's first audit L5
  `platformRealms` list accurate). Only if Onyx refuses it: the fallback paths `reader2`/`gallery2`, where `core.Render`
  links the old gallery and the new paths are not refused as payees by core (private, coin-free realms; the wizard only
  sends empty payees). `assets/v1` as a royalty payee set by `SetPayees` after Final stays the documented self-harm residual.
- **IPFS availability (upload review L2).** The chain binds each file's sha256/CID but cannot know whether anyone serves it. Before
  Final the site fetches a bounded sample (≤ 6 files from ≤ 4 record pages) through the configured gateways, checks size +
  sha256 + header, and warns on the drop table and above the mint form when files are unreachable or wrong.
- **`TokenMetadata` on a large on-chain raster (found on Onyx 2026-11-04).** For the 256 KiB PNG token of cid 14 the query
  runs out of gas (CPUCycles; the 350 KB data URI is JSON-escaped in the VM); SVG and IPFS tokens answer. The site does not
  use it (TokenArtwork + TokenImage work); fix in the next adapter version (emit the base64 URI unescaped, test at 256 KiB).
- **Costs** (deposit, 100 ugnot/B, measured in `z_bytes_upload_*`): NewStore 7.2–9.4 KB (0.72–0.94 GNOT); ≈ 233 B per record;
  on-chain bytes × 1.057 (256 KiB PNG ≈ 27.7 GNOT); Bind ≈ 3 KB (0.30 GNOT); plus the standard Create/Launch ≈ 3.6 GNOT.
  100 IPFS artworks ≈ 6.6 GNOT, 1/1 40 KB PNG ≈ 9.1 GNOT. Sealed data is never refunded; Truncate refunds draft data.
- **Other:** sealed store files are public before the sale (D8; the site hides them); IPFS availability depends on pinning
  (badge text, live gateway check); `core.TokenURI` only carries allowlisted SVG, so raster/IPFS tokens show a certificate
  SVG there (option A limit; our surfaces read the adapter); store→collection binding is not readable per store (the adapter
  refuses a bound store at Create/Bind); Adena payload size for a 256 KiB chunk (H-U3) and real Onyx gas are not measured yet.

Tests: 2026-11-04 integration run `upload-int` — `gno lint` clean, all 32 realm packages (28 with tests) `ok`, rc 0, incl. the
new `r/engines/upload/z_upload_contract_filetest.gno` (50 `CONTRACT` lines: every frontend read from draft to Final + the
unbound case + the engine record). Review fixes (upload review M1/L1, run `upload-fix`): the worst-store gas suite
`r/reader/zz_worst_gas_test.gno` (run with `-v -run TestWorst`, check with `../scripts/gas-bounds.py`); every read ≤ 0.83B,
AddArtworks ≤ 0.96B per 100-line batch; the contract fixture JSON is unchanged except the engine record (12 trait slots). Update its golden with `gno test -update-golden-tests` after any realm JSON change; the
frontend test then reads the new output directly.

## Verified vs hypothesis

Verified by tests on gno v1.7.0: everything listed under Tests, incl. the three spike assumptions in-process
(engine registry + borrow-rule isolation, `cur.Sub` token id and sub-treasury spend, Extension veto until reveal) and
private-adapter refusal (A9).

**Verified on Onyx (2026-10-31, `../docs/onyx-mvp-results.md`; re-run in full on the sinopia set):** deploy of all 10 packages + inert auto-enable
(~10 s) and `init(cur)` capturing the pkgpath; bootstrap ops without timelock; engine Register/Claim through the
adapter (347M gas) and `VerifyEngine`; Create with `expectedCID`; public Dutch phase pricing; Launch with creator
commit + beacon; BeaconCommit → Reserve order (and the refusal of the reverse); Mint with refund, wallet cap
(I-9), I-3 (minter/market/royalty sub-address end every tx at 0), I-4 exact splits; transfer lock until Final (I-11);
early reveal and beacon-first refused; creator + beacon reveal → Final, badge 2/2, `VerifyProvenance`, salt and seeds
recomputed off chain; TokenURI = real SVG after Final; Approve + List + Buy with protocol fee, royalty to the
sub-treasury and `DistributeRoyalties` 70/30 in the same tx; stale-price refusal (`expectedPrice`, RA M-10); every
event in the table above; all frontend reads incl. `Cards(…,50)`, `TraitCounts(…,500)`, `StudioTraits(…,200)` on a
4-token collection; gnoweb gallery; the live frontend end to end (read side; signing was done with gnokey).
On-chain error texts are the panic strings in the source (e.g. `wallet cap: 3 per wallet, already minted 2`).

**Verified on Onyx after the SA fixes (new namespace, `../docs/onyx-mvp-results.md` "Audit-fix deployment"):** the full
flow again (2/2, `FairLaunch` true, seeds recomputed), `fee.create` paid at Create, first audit M2 opt-out refused, first audit M1 creator
refused inside the grace period and after a beacon-first reveal (Final beacon-only at once), first audit L3 listing dead after
re-approval and unbuyable, CancelStale, the allowlist SVG check on real genesis output (TokenURI), gallery plain-text
description and fairness line. H-MN-2 measured: a freed listing's storage deposit goes to the signer that frees it.

**Verified on Onyx 2026-11-01 (pre-mainnet core, `sinopia2`, `../docs/onyx-mvp-results.md` "Pre-mainnet core
deployment"):** the full flow again (2/2, fair, seeds recomputed); measured bytes mint +2,065 (repeat wallet), Approve
+1,068–1,074, List +4,035–4,052, Buy/CancelStale freeing −4,035/−4,037; the deposit-return probe (Buy with the price
only refused) and exact splits for the deposit return; the engine-royalty case (creator ≠ author) with exact balances
on a primary and a secondary sale and the waiver on the author's own collection; `MintedBy` -1 after Final; all new
reads. A randomness provider on chain is not deployed yet (no drand realm on Onyx; `r/randomness/drand` is written and
tested against #6268 on a v1.7.0 tree, see "drand provider").

**Hypothesis / not yet on chain:** query gas caps at full pages (Cards 50, TraitCounts 500 over 1000 tokens),
mint n=10 gas and deposit, allowlist and fixed-price phases, fallback / creator-only / beacon-only badges,
pause and its budget, the 48 800-block timelock after the first collection, Cancel / UpdatePrice / Burn,
Adena signing (S-7 gnoweb data-URI images: verified by the spike and again by `gallery:c/<cid>`).

## Decisions taken here (not in the design doc) — review

- `BeaconGraceBlocks = 254` (~15 min), smaller than `RevealWindowMin`, so the creator always gets to reveal first.
- Admin ops execute without timelock while core has no collection (bootstrap); after that every op waits 48 800 blocks.
- `minter.default` op dropped (no consumer on chain; the frontend config knows the minter); minter rebind for an
  existing collection not implemented.
- Creator reserve ≤ 10% of supply (`MaxReserveBps`), only before the sale, not counted in wallet caps.
- Allowlist set grammar: comma-separated union of `users`, `validators`, `holders:<cid>`, `merkle:<root>`, each with
  optional `|note` provenance text; merkle leaf `sha256("art|al|v1|" + cid + "|" + addr)`, sorted-pair proofs.
- Descriptions are single-line (no newlines) — `safe.AssertText` rejects all control characters.
- Mint entropy is folded once per mint call (`first-last` range), not per token.
- Genesis manifest license is `"TBD"` and engine author / admin / treasury are the deployer key (TODO(mainnet) in code);
  genesis `AuthorFeeBps` = 100 (1%) so Onyx exercises the engine-fee path — a product decision for mainnet.
  **sinopia4 (2026-11-10):** licence `CC-BY-NC-4.0` in every art package, genesis `AuthorFeeBps` = **0**, showcase
  engines 100 (decisions §6-3/§6-4, accepted for testnet); author / admin / treasury live in each package's `config.gno`
  (staged per chain), no `TODO(mainnet)` left.
- Onyx redeploys: a core change means a new r/ sub-namespace (`SUB=sinopia2`, p/ reused); mint/vN can be
  replaced in place (`minter.add` + timelock). The reserve-before-beacon fix was the last such move; the SA audit
  fixes changed p/ packages too and went to a fresh deployer namespace (clean p/ and r/ paths).

### Core-v2 review fixes (2026-11-03) — decisions and trade-offs

Findings: internal core-v2 review (not published; the fixes below record the status of each).

- **code review M1 (provider path).** The outcome no longer depends on who calls or when: (1) `RevealCreatorSecret` binds
  `provider.Target()` in the same tx (if the provider cannot name a fresh round at that moment the reveal still goes
  through unbound and anyone binds later — the creator's secret is public by then); (2) a silent creator's round is bound
  by `RequestRandomness` in the grace period or by the first `Finalize` after the deadline (that call only binds and
  returns); (3) the value is taken by whoever calls first, `FulfillRandomness` or `Finalize`, before or after the
  deadline, never in the binding block (code review I6); (4) `Finalize` falls back only once the provider failed to deliver a
  valid value for `ProviderWaitBlocks` (24,400 ≈ 24 h) after the deadline or the binding, whichever is later — badge
  creator-only/fallback, `FairLaunch=false`. A bind is refused when the provider already returns a valid value for its
  target (a published round). `RequestMargin` is gone (fulfilment after the deadline makes it pointless). The transfer
  lock stays bounded: anyone can end it by `revealDeadline + 1 + ProviderWaitBlocks + 1`. Gno cannot recover a
  realm-boundary panic, so a provider whose code aborts blocks `Finalize`; escape hatch: the admin deprecates it
  (`randomness.deprecate`, timelock 48,800 > 24,400) and after the wait `Finalize` stops calling a deprecated provider.
  Residual (documented, needs a missing keeper): the drand value is public off chain before it is relayed on chain; if
  nobody relays it for the whole wait, the creator can choose between relaying (2/2) and the visible fallback
  (creator-only, not fair). Regressions: `TestRandomnessZCVPoC_L1_CreatorSkipsFulfillAfterSeeingRound` (the
  reviewer's PoC, now yields the 2/2 map), `TestRegress_CVM1_SilentCreatorNoKeeper`, `TestRegress_CVM1_UnavailableProvider`.
- **Randomness keeper (required before any `randomness.add`).** Before the admin approves any provider on any chain,
  a keeper (beacon service) must run that (a) calls `RequestRandomness` at the start of the grace period for every
  provider collection whose creator stayed silent, (b) relays the bound drand round to the provider realm as soon as it
  is published and calls `FulfillRandomness` (or `Finalize` after the deadline), and (c) alerts when a bound round is
  not delivered within minutes. The admin review of `randomness.add` must also check the provider's concrete type is
  declared in the registering realm (code review I5) and that `Target()` is strictly in the future (code review I6).
- **code review L2 (deposit return).** The deposit return is `core.ListingDeposit()` (default 407,700 = `ListingBytes` 4,077 ×
  100 ugnot/B, measured; admin op `listing.deposit`, timelocked, ≤ `ListingDepositCap` 5 GNOT), read by market/v1 at
  `List` and pinned into the listing (11th packed field, +7 B); `Buy` charges and pays the pinned amount, so a later
  change (e.g. after a vm `storage_price` change) applies to new listings only. Deploy checklist: when `storage_price`
  changes, re-measure (`z_bytes_*`) and propose `listing.deposit` = bytes × new price. Frontend trusts the pinned
  value within 0..`listingDepositMaxUgnot` (= the cap) and shows it in the Buy summary.
- **code review L3 (engine re-wrap).** `RegisterEngine` refuses an engine whose sample fingerprint equals a live (not deprecated)
  registered engine's, unless the transaction is signed by that engine's manifest author (`OriginCaller`): new
  versions stay possible, a fee-free re-wrap of someone else's public `/p/` art is not. A one-byte change of the sample
  still defeats it (review badge / UI hint). Squatting: whoever registers a fingerprint first blocks others, so an
  author should publish the `/p/` art and register its adapter in one transaction (multi-message addpkg + call).
  Regression `TestRegress_CVL3_RewrapRefused`.
- **Info items.** code review I1: the frontend never re-approves (Approve is skipped when an approval exists; it never uses
  SetApprovalForAll) and the List form now warns that re-approving from another tool kills the listing for good and lets
  anyone collect its deposit. code review I2/I3/I7/I8 accepted as documented. code review I4: the deployer namespace is the intended
  Onyx key (operator-controlled). code review I5: admin review
  rule above. code review I6: bind refuses an already-published target, and a value is never taken in the binding block.

### drand provider (`r/randomness/drand`, 2026-11-07) — decisions and trade-offs

The upstream PR (gnolang/gno#6268) was reviewed before adoption; measurements below.

- **Source.** drand **evmnet** (chain hash `04f1e906…6ec8c3`, `bls-bn254-unchained-on-g1`, 3 s, genesis
  1727521075), the only drand network gno can verify today: quicknet/default sign on BLS12-381 (no native). Verification
  is `gno.land/p/drand/v0` from gnolang/gno#6268 — pure Gno on `crypto/bn254` + `keccak256` + `modexp`, which v1.7.0
  (Onyx) already ships: the PR's tests and ours pass unchanged on a v1.7.0 tree. Randomness = `sha256(signature)` = the
  `randomness` drand's API serves (anyone can cross-check off chain).
- **Why not `r/drand/v0`.** Its `Submit` only accepts rounds pinned by its own `Request` (a crossing call, made before
  the round is published). Core's `Target()` is a read-only method with no `cur`, so it cannot `Request`; and
  `RequestAfter` clamps to "now + 5 s", so a round chosen at bind time cannot be requested later. The provider
  therefore verifies and stores rounds itself (one Verify + one avl entry; same cost as `r/drand/v0.Submit`).
- **API.** `Target()` = first round published strictly after `blocktime + MarginSeconds` (30 s = 10 rounds), or **0**
  when that round is not newer than the newest round already verified here (block time provably stale — e.g. the
  first block after a chain halt, whose time comes from the pre-halt commit; core then leaves the reveal unbound and
  anyone binds later). `Randomness(round)` = stored value or `""`. `Submit(round, sigHex)` permissionless: length
  (128 hex) → hex → `Verify` → store; an already stored round is a no-op (concurrent keepers never fail); never trusts
  the caller. Reads: `Has`, `Latest`, `TargetAt(unix)`, `TimeOf`, `Info()` (JSON), `Rounds(off, lim)`, `Render`.
  `Register(cur)` (anyone, once) → `core.RegisterRandomnessProvider`; inert until `randomness.add` (timelocked).
- **Clock assumptions.** `time.Now()` is the header time = median of the previous commit's vote times (tm2 BFT time:
  one proposer cannot move it). Measured on Onyx 2026-11-06: newest block 4.2–7.2 s behind wall clock, blocks
  3.25–5.36 s (mean 3.56). Propose timeout 3 s. 30 s covers that plus ordinary validator skew with a wide margin; the
  stale-time guard covers the halt case when a keeper keeps `Latest` fresh. The PR's own `SafetyGap` is 5 s, about one
  Onyx block — fine for its two-tx coin flips, too thin for a sale whose creator is a party.
- **code review M1 mapping.** Creator cannot choose a round (no round argument anywhere; bound from block time in the reveal tx);
  cannot withhold (anyone submits the public beacon and anyone fulfills); never-submitted → core's fallback after
  `ProviderWaitBlocks` (creator-only / fallback, never a FairLaunch). Residual (unchanged, README code review M1): the value is
  public off chain once drand publishes it; liveness needs the keeper.
- **Cost (v1.7.0 node, integration txtar).** `Submit` 16.8–21.5M gas (Verify alone 8–13M depending on the round's SVDW
  branch) + 1.1–2.1 KB deposit (0.11–0.21 GNOT at 100 ugnot/B); duplicate 2.8M; forged 16.4M then refused.
  `Target`/`Randomness` ≈ 0.4M (test gas). Keeper `GAS.Submit` 30M.
- **Tests.** `drand_test.gno` (real verifier, 6 real evmnet beacons + quicknet/default signatures): Target strictly in
  the future for every offset in a period; 13 forgery refusals (wrong round, other round's sig, other chains, truncated,
  non-hex, empty, tampered, all-`ff`, all-`00`, a future round); code review M1 through core — 2/2 with a stranger submitting,
  silent creator bound in the grace period, Finalize-after-deadline binds then waits, never-submitted → creator-only at
  `deadline + ProviderWaitBlocks + 1`, stale block time → bind refused then bound later; reads; gas probes. Mutation
  checks: removing the stale guard, the verification or the margin each fails a test.
  Run: `bash scripts/gno-test.sh <gno tree> r/randomness/drand -- -v` (to compare against upstream, use a tree =
  v1.7.0 + #6268's `p/drand`, `r/drand`; sync `p/{safe,types,engine}/v1` and `r/core` into it first, it is a clean
  clone). Since 2026-11-07 the provider imports our unmodified copy `realms/p/drand/v0`
  (`gno.land/p/NS/sinopia/drand/v0`, from #6268 head 31c3e018dac4), so it builds and tests in the default tree and is part
  of the normal full regression; the gno-drand-v170 tree is only needed to compare against upstream.
- **Onyx status (2026-11-07, paused on purpose):** p/drand copy and `…/sinopia3/randomness/drand` are deployed and the
  provider is registered **inactive**. Admin op #4 `randomness.add` was proposed at 970001 (earliest 1018801). **Do not
  execute it until the keeper runs** (code review M1: a provider without a keeper lets a creator wait out the round). Keeper account
  `g1r4p94k4f0jwuv4r0wr8ne074r5hpeywh87rm5j` holds 5 GNOT; GitHub Actions keeper not set up.
- **Deploy path (not done).** Mainnet/Onyx need `gno.land/p/drand/v0` on chain. Until #6268 is merged and deployed under
  the `drand` namespace, the only option is a byte-identical copy under our namespace (`p/NS/drand/v0`) with the
  import rewritten at staging — a decision for the user (it forks upstream code). Then: addpkg provider → `Register` →
  `randomness.add` (timelock 48,800) → keeper running **before** the approval (README code review M1). Admin review checklist:
  code review I5 (provider type declared in this realm — yes), code review I6 (`Target()` strictly future — yes, +30 s, 0 when stale).
- **Keeper.** `../scripts/drand-keeper.mjs` (Node ≥ 18, no deps). Dry run by default (prints gnokey commands);
  `--self-test` (14 offline scenarios + helpers), `--fixture f.json` (chain state from a file, drand from the live
  API), `--rpc/--core/--provider` reads a chain with queries only, `--live --key NAME` broadcasts via gnokey's own
  prompt. Does: RequestRandomness in the grace period / after a refused bind, Finalize after the deadline (binds),
  Submit published bound rounds (checks round and `sha256(sig) == randomness` before spending gas), FulfillRandomness
  after the binding block, ALERT when a round is > 120 s late or the fallback height is near. Not run against Onyx;
  no service installed.

### Pre-mainnet core (2026-11-01) — decisions and trade-offs

- **Storage (P1+P3).** Per-token state is a packed 16-byte entry (mint height, moves, last move, token approval nonce;
  4×uint32 big-endian), 128 tokens per avl key; mints append, transfers and Approves rewrite bytes in place. Replaces
  `batches`, `moves` and the `"t:"+tid` nonce keys; first audit L3 semantics unchanged (per-token monotonic nonce, never reset by
  a transfer or burn; operator nonces stay in an avl). uint32 overflow panics (unreachable). Official grc721 kept (no
  ERC721A-style ledger: L1 stays post-mainnet).
- **I-9 reworded (P2).** `MintedBy(addr)` = grc721 balance − reserves received; exact while not Final because nothing
  moves or burns before Final (I-11), `-1` afterwards. If the pre-Final lock is ever relaxed, store the counter again —
  `TestRegress_P2_*` in core and mint/v1 fail first.
- **Market storage (M1–M3).** One packed string per listing under `cid:tid` (a token has one listing; the API takes
  `(cid, tid)`, the sequence `id` only labels events), one price index (`Floor`, collection pages), no per-seller index
  (indexer). A sentinel key in both trees keeps every listing at the same two avl nodes per tree.
- **Deposit return.** gno refunds freed storage to the signer that frees it, so `Buy` charges the buyer
  `ListingDeposit` (4,070 B × 100 ugnot = 407,000, measured, within ~±40 B of every listing thanks to the sentinel; since code review L2 a core parameter pinned per listing, 4,077 B / 407,700)
  on top of the price and pays it to the seller; the chain refunds the buyer about the same. Not compensated: the
  per-token Approve's deposit (0.1–0.2 GNOT, depends on the collection's other pending approvals; cleared by the
  transfer, refunded to the buyer) and CancelStale's refund (goes to the caller, a cleanup bounty). Re-measure
  `ListingBytes` before a chain with another storage price or a gno that changes object encoding.
- **Engine-author fees.** `engine.Manifest.FeeBps` (0..`engine.MaxFeeBps` = 500) is fixed at registration; core caps it
  by `fees.EngineCapBps` (admin op `fee.engine`, timelocked, ≤ 500), snapshots it per collection at `Launch` (0 when the
  creator is the engine author — no double charge) and a sale pays `min(snapshot, current cap)`; market/v1 also pins it
  at `List`. Primary: protocol + engine + payee shares == cost; secondary: protocol + royalty + engine + seller ==
  price + deposit (I-4), realms end at 0 (I-3). Raising a running fee is impossible; an author who wants another fee
  registers a new engine version. Taken from the creator's share (primary) and the seller's share (secondary).
- **Beacon v2 (pluggable randomness).** `LaunchSpec.BeaconSource` picks `committed` (today's beacon) or a registered,
  admin-approved provider realm (`RegisterRandomnessProvider` from the provider's own realm + timelocked
  `randomness.add`; `randomness.deprecate` stops new launches only). Interface `core.RandomnessProvider{Name, Target,
  Randomness}`; no core redeploy needed. first audit M1: a round is bound only after the creator revealed or its window closed
  (grace), so nobody holding a choice can know the value; first audit M2: while any beacon or provider is available nobody may
  opt out, and a provider counts as unsteerable for reserves; first audit L1: nothing is committed, nothing to squat. The
  request had to leave `RequestMargin` (127) blocks before the deadline (replaced on 2026-11-03 by code review M1: the value
  is consumed after the deadline too). Provider code runs only in `RequestRandomness`/`FulfillRandomness` (I-12 exception, with the
  provider's own authority); `VerifyProvenance` does not call it (the value was checked at fulfillment; `round` is in
  `Provenance` for off-chain checks).
- **How a drand provider plugs in:** written — `r/randomness/drand`, section "drand provider" above. (The first plan here said quicknet and `r/drand/v0`; #6268 verifies **evmnet** only, and `r/drand/v0` cannot serve a round chosen by a read-only `Target()`, so the provider uses `p/drand/v0` directly.) `z_randomness_provider_filetest.gno` stays the mock of this shape.

### Security-audit fixes (SA, 2026-10-31) — decisions and trade-offs

- **first audit M1** The creator may reveal only until `revealDeadline - BeaconGraceBlocks`; inside the grace period only the
  beacon reveals, and a beacon-first reveal finalizes at once (beacon-only). Chosen over "reject the creator after the
  beacon" because that alone leaves a mempool race: the beacon's pending tx shows `sb`, and the creator could front-run
  it with its own reveal. Cost: a creator who misses its window gets beacon-only, never 2/2.
- **first audit M2** Two rules instead of one: (a) while a beacon is configured nobody may launch with `useBeacon=false`
  (the opt-out is what gave the creator the whole map); (b) without a beacon (design §4.4: the product keeps working),
  creator-only is allowed but has **no creator reserve** and is never a fair launch (`FairLaunch`/`fair` false; the
  gallery says "not a fair launch", never "verified"). Rejected: binding reserves to other entropy (the creator can still
  grind its own public mints in creator-only). Trade-off: with a beacon configured, a beacon outage blocks new launches
  until it is back or the admin removes it (48 800-block timelock); `AbortLaunch` covers launches already made.
- **first audit M3** `AssertSVG` is an XML tokenizer with an element and attribute allowlist (shapes, text, gradients,
  clip/mask/pattern, a filter subset); no prefixed names except `xlink:href` and the two fixed `xmlns`; values may not
  contain control characters, `\`, `<`, `:` or entities beyond the five XML ones; `href` must be `#id`, `url()` must be
  `url(#id)`; no `style`, `<style>`, animation, `a`, `image`, `foreignObject`, comments, CDATA, doctype or PIs. Engines
  needing more must ask for an allowlist extension (a p/safe/v2). Side effect: genesis `Register` gas fell 347M → 154M.
  Residual (WP-J J-4, fixed only in `p/safe/v2`): v1 lets CSS `image-set()`/`image()`/`cross-fade()`/`element()`
  through (e.g. in `mask`), which a browser fetches when the SVG is inlined or opened from an http(s) origin; our
  site/gnoweb show token SVGs only via `<img>`/`data:`, where nothing is fetched.
- **first audit M4** Every user string on the gallery is `plainText` = `sanitize.InlineText` + `\:` (InlineText leaves bare-URL
  autolinks alone). Descriptions lose markdown formatting; that is intended.
- **first audit L1** No global `usedCommits`: commitments are already bound to chain, cid and role, so reuse rules are per
  collection. Only a commitment whose secret was revealed is burned (on `AbortLaunch`); the beacon's deterministic
  commitment can be committed again after an abort. No launch nonce in the beacon derivation was needed.
- **first audit L2** Pause budget per scope: at most `MaxPauseBlocks` per `PauseWindowBlocks` (~8 of ~30 days), no renewal
  while paused, early `Unpause` refunds the unused blocks. Worst case two budgets meet at a window boundary
  (≤ 16 days in a row). Sale windows are not extended for a pause (accepted; documented risk for `mint` pauses).
- **first audit L3** Core bumps a nonce on every `Approve(tid)` and every `SetApprovalForAll(owner, operator)`; market/v1 pins
  the nonce(s) of the approval path(s) valid at `List`. Residual: approvals a realm (or MsgRun code) makes for itself
  directly through `Token(cid).RealmTeller` bypass core's nonces — only the owner itself can do that to its own listing.
- **first audit L4** Empty proof accepted (single-leaf tree, root == leaf).
- **first audit L5** Payees (create and `SetPayees`) and the treasury may not be core, core's `c/<cid>`/`roy/<cid>`
  sub-addresses, any approved minter, the collection's engine adapter, or the platform realms next to core (mint/v1,
  market/v1, engines/genesis, reader, gallery); mint/v1 and market/v1 also refuse to pay themselves. Other realms (or a
  stranger's realm) cannot be detected on chain and stay the creator's responsibility.
- **Info fixed:** first audit I2 merkle inner nodes are `sha256(0x01‖lo‖hi)` (leaves are domain-tagged text hashes); first audit I4
  `SetPayees` first distributes accrued royalties to the old split; first audit I5 protocol fees are snapshotted (primary at
  `Launch`, secondary at `List`) and a sale pays `min(snapshot, current)`; first audit I6 `deploy-onyx.sh` sets `fee.create`
  1 GNOT at bootstrap (core's default stays 0 for tests); first audit I9 `Finalize` refuses a sale with 0 mints (the creator can
  still abort/relaunch).
- **Info accepted:** first audit I1 a deprecated minter keeps managing its collections (by design: mint/v2 must not disturb running
  sales; emergency = `Pause("mint")`, now bounded); first audit I3 `holders:<cid>` is a live balance check (design: low sybil
  resistance, use merkle snapshots for strong sets); first audit I7 the engine fingerprint covers only the sample and `Living` is
  self-declared (documented limit; review badge); first audit I8 `Floor` inspects ≤ 50 cheapest listings (anyone can `CancelStale`;
  first audit L3 makes revoked listings permanently dead, so cleanup is final).
