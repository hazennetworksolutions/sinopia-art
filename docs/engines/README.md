# Engines: index

*Updated 2026-11-11 (ten v2/new engines integrated, `integration-2026-11.md`); 2026-11-10 (sinopia4 / engine/v2 re-issue, WP-E). Measured values come from the per-engine notes (gno v1.7.0 on the test VM, TS twins under
vitest); anything else is marked hypothesis. Constraints every engine must meet: `write-an-engine.md` and `../../realms/README.md`.*

> **Public snapshot note.** Ops and deploy tooling (`scripts/deploy-*.sh`, `e2e-onyx.sh`, `scripts/showcase-onyx.sh`, the platform beacon service), the internal work-package notes (`docs/mainnet/wp-*`, the internal mainnet plan, `docs/onyx-mvp-results.md`, the design document cited as "design §n" or "§n", the storage-cost analysis and the wallet-hardening notes) and the security review reports referenced below are not part of this repository.

| Engine | Notes | Art package (`p/`) | Adapter (`r/`, engine id) | Params | Sample fingerprint (sha256) | MaxSVGBytes | Register gas wanted (sinopia3) | Register, test VM (sinopia4, safe/v2) | Author fee |
|---|---|---|---|---|---|---|---|---|---|
| Genesis | (design §5, `onyx-mvp-results.md`) | `p/art/genesis/v1` | `r/engines/genesis` (live on sinopia3) | none (`""` only) | `a9eb40c4aef4fa3d80adcccc28db007ce93f0728a5b07c3805a42777fef4e8c9` | 32,768 | 400M (measured 155M) | 59.4M | 0 % |
| Kilim | [kilim.md](kilim.md) | `p/art/kilim/v1` | `r/engines/kilim` | dyes, field, loom, abrash | `a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff` | 16,384 | 650M | 300.7M | 1 % |
| Strata | [strata.md](strata.md) | `p/art/strata/v1` | `r/engines/strata` | era, section, bedding, folding | `6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af` | 24,576 | 700M | 180.5M | 1 % |
| Rubrica | [rubrica.md](rubrica.md) | `p/art/rubrica/v1` | `r/engines/rubrica` | script, layout, vellum, damage | `5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04` | 28,672 | 850M | 135.4M | 1 % |
| Cantiere | [cantiere.md](cantiere.md) | `p/art/cantiere/v1` | `r/engines/cantiere` | light, material, plan, scaffold | `69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76` | 32,768 | 400M | 82.5M | 1 % |
| Giornate | [giornate.md](giornate.md) | `p/art/giornate/v1` | `r/engines/giornate` | palette, stage, patches, grain | `44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e` | 24,576 | 450M | 77.7M | 1 % |

### v2 signature engines and new engines (sinopia4 only, integration 2026-11-11)

Register = `z1_register_gas` − `z0_baseline` of the adapter (test VM, gno v1.7.0, with the fingerprint in core's reserved
table, run `eng-int-2`); worst read = the engine's worst `TokenURI`/`RenderWith` path through core as measured in its
notes (hypothesis where marked); `registerGas` = gas-wanted in `deploy/realms/onyx-1.sinopia4.json` (max of the notes and
1.5 × test VM + 30M; hypothesis until measured on chain). All: licence `CC-BY-NC-4.0`, author fee 1 %, `Kind` svg, wave 5.

| Engine | Notes | Art (`p/`) | Adapter (`r/`) | Params | Sample fingerprint (sha256), reserved in core | Policy | MaxSVGBytes · largest measured | Worst read (test VM) | Register (test VM) · gas-wanted | Token art |
|---|---|---|---|---|---|---|---|---|---|---|
| Kilim · Niyet | [kilim-v2.md](kilim-v2.md) | `art/kilim/v2` | `engines/kilimv2` | intent, layout, dyes | `13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6` | closed | 28,672 · 14,680 | 193.9M (engine side) | 176.0M · 300M | twin, **token id** (künye) |
| Strata · Derin Zaman | [strata-v2.md](strata-v2.md) | `art/strata/v2` | `engines/stratav2` | era, folding, surface | `93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41` | closed | 28,672 · 16,755 | 211.9M (engine side) | 178.7M · 300M | twin, **token id** (Section n) |
| Rubrica · Living Language | [rubrica-v2.md](rubrica-v2.md) | `art/rubrica/v2` | `engines/rubricav2` | hand, layout, vellum, damage | `94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f` | closed | 28,672 · 25,666 | 254.8M (RenderWith) | 138.4M · 240M | twin, **token id** (folio) |
| Cantiere · Kasaba Dili | [cantiere-v2.md](cantiere-v2.md) | `art/cantiere/v2` | `engines/cantierev2` | plan, material, light | `4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c` | closed | 28,672 · 22,345 | 260.7M (engine side) | 170.3M · 290M | twin, **token id** (TAV. n) |
| Giornate II | [giornate-v2.md](giornate-v2.md) | `art/giornate/v2` | `engines/giornatev2` | palette, scene, sky, stage | `d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1` | closed | 28,672 · 19,997 | 240.6M (RenderWith) | 56.9M · 120M | twin |
| Sima | [sima.md](sima.md) | `art/sima/v1` | `engines/sima` | inks | `bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc` | closed | 12,288 · 5,243 | 43.1M (RenderWith) | 29.2M · 80M | twin |
| Ebru | [ebru.md](ebru.md) | `art/ebru/v1` | `engines/ebru` | pattern, palette | `bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8` | closed | 28,672 · ~16,700 | 648.0M (RenderWith) | 227.5M · 400M | twin (entry `renderEbru`) |
| Cinar (living) | [cinar.md](cinar.md) | `art/cinar/v1` | `engines/cinar` | species, setting | `95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83` | closed | 28,672 · 22,655 | ≈ 374M (RenderWithInput) | 83.0M · 200M | **chain** (living) |
| Pafta | [pafta.md](pafta.md) | `art/pafta/v1` | `engines/pafta` | palette, landform | `ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7` | closed | 28,672 · 18,224 | 342.6M (RenderWith); placed TokenURI ≈ 0.35B (hypothesis) | 270.9M · 450M | Studio twin; tokens **chain** |
| Katman | [katman.md](katman.md) | `art/katman/v1` | `engines/katman` | store, palette | `f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef` | **open** (tool) | 28,672 · demo 2,586, kit ≤ 28,672 by check | 217.0M (kit TokenURI) | 18.8M · 60M | demo-kit twin; tokens **chain** |

Engine-specific rules:
- **Token id** (Kilim v2, Strata v2, Rubrica v2, Cantiere v2): the art draws `Input.TokenID`. Core passes the token's id
  on `TokenURI`/`TokenMetadata` and `"0"` on `RenderWith`/`RenderWithInput` and for the fingerprint. The twin is
  `render(seed, params, tokenId = "0")`; `localArt.ts` passes the token id for token art, `twin-check.mjs` too.
- **Cinar** is living (`Height`, `MintHeight`, `LastMoveHeight`, `Moves`): not in `ENGINE_TWINS`; token art and Studio
  samples are the chain's (`TokenURI`, `RenderWith` at the current height). The twin is for a later "today" view / time
  slider (`TokenState` + height, verified with `RenderWithInput` at the same height). **Season calendar:** the frozen
  offset (`CINAR_CALENDAR_OFFSET` 4,184,000, 1 chain day = 24,000 blocks) is anchored to **gnoland-1** heights
  (height 1,480,355 = 2026-11-11, day 236 after the March equinox). On Onyx the same formula runs on Onyx heights: on
  2026-11-11 (Onyx height 1,063,634) a Cinar tree is on chain day 218, i.e. ~18 days behind the real calendar (still
  Autumn), and the gap drifts with the block-time difference. Onyx seasons are therefore "chain seasons", fine for a
  testnet; only gnoland-1 matches the real calendar (and only while its block time stays ~3.6 s).
- **Pafta** (one map in 256 sheets): `CheckLaunch` refuses any supply but 256, but core's `CheckLaunch(cid, params,
  maxSupply)` **cannot see the launch mode** (core sets it after the call), so the engine cannot refuse an open launch;
  an open collection renders each token as a standalone sheet (no shared map). The beacon-committed reveal is therefore
  enforced by the platform: the engine is `closed` (only the author key creates), `deploy-chain.sh` requires
  `engines.pafta.launch = {"mode":"reveal","useBeacon":true,"maxSupply":256}` in every profile and `check` verifies every
  Pafta collection on chain, and `e2e-onyx.sh v4 engine pafta` launches only that way. A future core that passes the
  mode to `CheckLaunch` (or stores it first) lets Pafta refuse `ModeOpen` itself (deferred, core change).
- **Katman** (open PFP tool): params `store 0` is the built-in demo kit (preview only; `CheckLaunch` refuses it); a
  launch needs a sealed `assets/v1` store laid out as a kit, owned by the creator (the adapter checks the signer).
  **Licence:** the engine's code and demo kit are `CC-BY-NC-4.0`; the art of a store kit belongs to its artist (the
  manifest licence string describes the engine, not the kit art). Reader pages for Katman collections are the upload
  sizes (`Cards` 20, `TraitCounts` 50, `StudioTraits` 50): each token's traits are read from the store (~17.3M worst).
  The site has no kit loader yet, so store-kit token art and Studio previews of store kits come from the chain.

Full paths: `p/` = `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/<name>/v1` (shared by every r/ set);
engine id = `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/<SUB>/engines/<name>` (`SUB` = `sinopia3` today;
sources say `…/sinopia/…` and `deploy-onyx.sh` (sinopia3) / `deploy-chain.sh` (sinopia4+) rewrite them). The five engines are **live on sinopia3** since 2026-11-04 (Register gas and Study/showcase collections: `../onyx-mvp-results.md` "Showcase engines").

### sinopia4 (engine/v2, 2026-11-10)
- Art packages keep their path `art/<name>/v1` and import `engine/v2`; the render code is byte-for-byte unchanged (diff =
  import line, `License`, `Kind: engine.KindSVG`), so the six fingerprints above did not move (verified in the Gno tests,
  core's reserved table in `realms/r/core/config.gno` and the TS twin goldens).
- License `CC-BY-NC-4.0` (all six, decision §6-3), in the art package's `Manifest()`.
- Adapters implement the seven engine/v2 methods: `TraitTypes(params)` = the manifest list (static), `CheckLaunch` = nil,
  `Media` = `engine.Media{}`. Per-chain values in each adapter's `config.gno`: `author` (`// stage:engineAuthor`, the
  platform engine-author key = core `platformAuthor`) and `AuthorFeeBps` (Genesis 0, the five showcase engines 100,
  decision §6-4). The plan-B reads `RenderSeed`/`TraitsSeed` are gone (M-20): read through `core.RenderWith` /
  `core.EngineTraits` / `core.TokenURI`.
- `Register(cur)` stays an explicit call: `core.RegisterEngine(cross(cur), impl{}, "")`. The fingerprints are reserved in
  core's source (I-14), so only a tx **signed by the engine-author key** registers them (anyone else: "is reserved for").
- Register gas column = `z1_register_gas_filetest` minus `z0_baseline` per adapter (test VM, gno v1.7.0, run `wpe-3`);
  on chain add tx overhead, package loading and storage (sinopia3: Genesis 155M on chain vs 130.8M for its engine
  side in the test VM, `rubrica/v1/z5`; Kilim 527M vs 496M) — so expect roughly +25–30M per Register (hypothesis until R-step
  measurements on Onyx). Details: `../mainnet/wp-e-notes.md`.

## Params rule (all five; the v2/new engines follow the same rule, Katman: `{"store":<n>,"palette":"…"}`)
`ValidateParams` accepts `""` and exactly Studio's `encodeParams` output: `JSON.stringify` of the values in schema
order, no whitespace. The all-default canonical JSON renders byte-identical to `""`. Params pin a trait after all seed
draws, so the other traits of a seed never move; rarity is recomputed from the final traits.

## How the site uses them (frontend)
- `frontend/src/engines/bundled.ts`: the one table of bundled engines (id → render(seed, params, tokenId?), traits, own
  validator, ParamsSchema, `tokenArt: "chain"` for engines whose token art needs collection state: Pafta, Katman).
  `localArt.ts` `BUNDLED` (instant token/collection art) and `studio.ts` `LOCAL_ENGINES` (Studio previews and local
  trait distribution) are both built from it.
- Local render trust (`localArt.ts` `engineTrust` / `bundledParamsOk`): bundled engine id **and** the on-chain
  fingerprint equals the copy's **and** the engine is not living **and**, for token art, the twin's token art is not the
  chain's (`tokenArt`); for params ≠ `""` also the copy's own validator
  accepts them, the registry's ParamsSchema equals the copy's byte for byte, and re-encoding the values in that schema
  gives the same bytes. Every local render is still compared with the chain's in the background; a mismatch shows the
  chain's render. Never by name.
- Name, description, author, fee and trait types on screen come from `core.Engine(s)`. Only Genesis has a local
  fallback record (registry unreadable).
- Tests: `bundled.test.ts` (fingerprints = the table above, ParamsSchema and trait order = the Gno source, trust rule,
  params renders), plus each engine's own golden-vector test.

## Deploy and check
sinopia4+: the private deploy tool (`deploy <wave>`, `register <engine>` with the author key; WP-H). sinopia3:
the private sinopia3 deploy tool (`PKGS` and `register_gas`): each engine's p/ art right before its adapter, then Register +
ClaimEngine at once (code review L3; a single multi-message tx is impossible under Onyx's inert submission policy, see
`../../realms/README.md` "Deploy order"). `deploy-onyx.sh check` prints each `core.Engine` record, `VerifyEngine`, the
expected fingerprint, author/claimed checks, and scans `core.Engines` for our fingerprints at other paths.
Smoke test after deploy: `e2e-onyx.sh engine <name> [params]` (small free collection → Final → `TokenURI` and
`TokenTraits` of every token compared with the TS twin via `frontend/scripts/twin-check.mjs`).
