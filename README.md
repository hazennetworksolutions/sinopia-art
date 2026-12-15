# Sinopia

![Sinopia: every work shows its source. Nine artworks drawn on chain by Sinopia engines: Giornate II, Çınar, Kilim · Niyet, Ebru, Sima, Pafta, Cantiere, Strata and Rubrica](docs/img/hero.png)

[![Gno tests](https://github.com/hazennetworksolutions/sinopia-art/actions/workflows/gno.yml/badge.svg)](https://github.com/hazennetworksolutions/sinopia-art/actions/workflows/gno.yml)

**Generative art as code on Gno.land: artists publish engines as Gno packages, the chain draws every token, and anyone can recompute any artwork.**

**[▶ Demo video (2:30)](https://www.youtube.com/watch?v=8LlzK7kUR9s) · [No-wallet gallery: Ebru · Study #1](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/11/t/1) · [Recompute that token from chain](https://testnet.sinopia.land/token/?c=11&t=1)**

**Live on Gno.land mainnet (`gnoland-1`): https://sinopia.land** · realm
[`gno.land/r/nym-sinopia000/sinopia/core`](https://gno.land/r/nym-sinopia000/sinopia/core) · all 12 engines registered ·
2-of-3 admin multisig · mainnet randomness beacon live

**Mainnet drop: [Ebru · Mainnet Edition](https://sinopia.land/mint/)**, 64 sheets of marbled paper, free mint, up to 2 per
wallet, open now until 17 Dec 18:00 UTC, then the reveal.

Testnet site: https://testnet.sinopia.land · Onyx (`onyx-1`), where the first public drop,
[Ebru · First Edition](https://testnet.sinopia.land/mint/?c=15), and every collection below live · Apache-2.0

- **Artists:** write an engine once and earn 0–5 % on every sale of every collection made with it, or upload
  hand-drawn work into a sealed on-chain store.
- **Collectors:** recompute any token's image from the chain, byte for byte, from any node, without trusting this site.
- **Everyone:** if the site goes away, every collection and token is still readable in gnoweb.

## For judges

| Criterion | What to look at | Where |
|---|---|---|
| Technical | **live on Gno.land mainnet**: 32 packages under `nym-sinopia000`, 12 engines registered and claimed, a 2-of-3 admin multisig and the randomness beacon; 37 packages live on `onyx-1`; an immutable core computes every generative image (`core.TokenURI`); **51/51 mutants of the security checks, every one caught by a test** ([mutation testing](#mutation-testing)); 1,206 frontend tests and the Gno suite (109 test files, 157 filetests) green in CI on gno v1.8.1, the version mainnet runs; [what the chain rejects](#what-the-chain-rejects); rehearsals R1–R6 on chain | [Technical quality](#technical-quality) · [Tests & rehearsals](#tests--rehearsals) |
| User appeal | Studio with chain render, one-transaction Create, Launch and Mint, free mints, a reveal ceremony, a market with royalties, every token also in gnoweb | [Try it](#try-it) · [User appeal](#user-appeal) |
| Creativity | 13 generative engines, among them a living tree that grows with its token's age and a map cut into 256 sheets | [Engines](#engines) · [Creativity](#creativity) |
| Docs & demo | demo video, one-page architecture, byte-level [seed format](docs/seed-format.md) checked against a live token, engine guide with a starter engine, every stage in the changelog | [Docs & demo](#docs--demo) |

**Collections on Onyx** (`core.Collections(0, 100)`):

| cid | Collection | Engine | Minted | Open |
|---|---|---|---|---|
| 3 | Kilimv2 · Study (Kilim · Niyet) | `kilimv2` | 10 / 10 | [site](https://testnet.sinopia.land/collection/?c=3) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/3) |
| 4 | Giornatev2 · Study (Giornate II) | `giornatev2` | 10 / 10 | [site](https://testnet.sinopia.land/collection/?c=4) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/4) |
| 6 | Sima · Study | `sima` | 10 / 10 | [site](https://testnet.sinopia.land/collection/?c=6) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/6) |
| 9 | Cinar · Study (Çınar) | `cinar` | 10 / 10 | [site](https://testnet.sinopia.land/collection/?c=9) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/9) |
| 11 | Ebru · Study | `ebru` | 10 / 10 | [site](https://testnet.sinopia.land/collection/?c=11) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/11) |
| 12 | Sinopia Upload · Study | `upload` | 4 / 4 | [site](https://testnet.sinopia.land/collection/?c=12) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/12) |
| 15 | Ebru · First Edition (public drop, 10–13 Dec) | `ebru` | 4 / 64 reserved; sale 10–13 Dec | [mint](https://testnet.sinopia.land/mint/?c=15) · [gnoweb](https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/15) |

Collections 1, 2, 5, 7, 8 and 10 are rehearsal runs (probes, E2E, mint-10, open and badge modes) and 13–14 are a
tester's Genesis runs; Explore lists them behind "Show platform test collections", and every page stays open by link.

An engine is a Gno package that turns a seed into an SVG; a node runs it (`core.TokenURI`), so a generative token's
image is computed, not stored off chain. Seeds come from an on-chain commit–reveal between the creator and a second
source ([Fairness & trust model](#fairness--trust-model)).

| Living art: Çınar | One collection, one map: Pafta |
|---|---|
| ![Time-lapse of a Çınar token over three years: the tree grows, the seasons turn and the owner count rises from 1 to 4](docs/img/cinar.gif) | ![256 Pafta sheets fly in and join into one map; sheet H5 is placed at the reveal](docs/img/pafta.gif) |

![Studio on the live site: Ebru's pattern and palette change and 100 samples are redrawn at once](docs/img/studio.gif)

| Home page | Token page: verified on chain |
|---|---|
| ![The live home page: nine engines, each tile drawn on chain](docs/img/home.png) | ![Token page: the artwork byte-identical to core.TokenURI, with traits and provenance](docs/img/verify.png) |

## Contents

- [For judges](#for-judges)
- [At a glance](#at-a-glance)
- [Try it](#try-it)
- [Evidence per criterion](#evidence-per-criterion)
- [What's new during the hackathon (since 23 Nov)](#whats-new-during-the-hackathon-since-23-nov)
- [How it is built](#how-it-is-built)
- [Fairness & trust model](#fairness--trust-model)
- [How Sinopia drops work](#how-sinopia-drops-work)
- [What the chain rejects](#what-the-chain-rejects)
- [Engines](#engines)
- [Write your own engine](#write-your-own-engine)
- [Tests & rehearsals](#tests--rehearsals)
- [Security](#security)
- [Live deployment](#live-deployment)
- [Roadmap](#roadmap)
- [License](#license)
- [Credits](#credits)
- [Team](#team)

## At a glance

| Fact | Value | How to check |
|---|---|---|
| Network | Onyx testnet, chain id `onyx-1` | site header; gnoweb "Network Info" |
| Packages on chain | 37 (`p/` and `r/` under `…/sinopia4/…`) | gnoweb namespace listing `/u/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06` |
| Core version | `sinopia-core/4` | `core.Version()` |
| Engines | 14 platform engines, registered and reviewed (13 generative + 1 upload engine)[^engines] | Studio; `core.Engines` |
| Use on chain | 15 collections, 118 tokens minted (read at height 1,743,433, 9 Dec 2026); collections 1–12 are Sinopia drops, 3, 4, 6, 9, 11 and 12 the engine studies; collection 15 (Ebru · First Edition) is the first public drop | `core.CollectionCount()`, `core.Collections(0, 100)` |
| Admin | 2/3 multisig `g1ryl5mufrlaa27reqkkd9sm7r64q2s5pdsr93m5`, ~48 h timelock on every op, bounded pause ([members](#how-sinopia-drops-work)) | `core.Admin()`, `PendingOps` |
| Fees on chain | create 1 GNOT; protocol 2.5 % of primary and secondary sales; creator royalty ≤ 10 %; engine author fee 0–5 % | `core.Fees()` |
| Tests | 1,206 frontend tests (69 files); 109 Gno `_test.gno` files + 157 filetests (with 5 spike prototypes; `p/` and `r/` alone: 104 and 155), 124 of them with pinned gas; 51/51 mutants caught | [Tests & rehearsals](#tests--rehearsals) |
| On-chain rehearsals | R1–R6 passed on `onyx-1`, 27 Nov 2026 | tx heights and hashes below |
| History | built since 31 Oct 2026, every stage dated in the changelog; open source since 3 Dec 2026 and developed in this repository | [CHANGELOG.md](CHANGELOG.md) · [What's new during the hackathon](#whats-new-during-the-hackathon-since-23-nov) |

## Try it

**Without a wallet (2 minutes):**
1. Open a token in the gnoweb gallery, e.g. Ebru · Study #1:
   https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery:c/11/t/1
   The realm renders the artwork, traits, the "How to verify" recipe and the badge (`2/2`, on-chain check true).
   Collections 1–12 are Sinopia drops ([Fairness & trust model](#fairness--trust-model)).
2. Open the same token on the site and press **Recompute from chain**: https://testnet.sinopia.land/token/?c=11&t=1
   Eight checks run in your browser against an independent node: provenance read, creator secret vs. commitment,
   beacon secret vs. commitment, salt, badge, token seed, re-render + artwork hash, engine immutable and claimed.
3. Open the Studio (https://testnet.sinopia.land/studio/), pick an engine, switch to **Chain render** and change a parameter:
   the chain renders each sample.

**With a wallet (create, mint, reveal your own collection):**
1. Install [Adena](https://www.adena.app) (desktop Chrome extension); on connect the site offers to add/switch it to `onyx-1`.
2. Get test GNOT at https://faucet.gno.land ("Onyx Faucet", chain `onyx-1`). A collection costs about 2.7 GNOT to create
   (1 GNOT create fee + storage deposit, measured).
3. Site → **Create** → Kind **Upload** → add your files, seal the set, name the collection, set a supply → **Create** →
   **Launch the sale** (1 tx). Keep the secret file the wizard gives you. Sinopia's own engines are signature (closed)
   engines whose generative collections are released as Sinopia drops; for a generative collection of your own, register
   an engine ([guide](docs/engines/write-an-engine.md)) or ask for a licence (hello@sinopia.land).
4. Wait for the beacon's commitment, which opens minting, then **Mint**. A sold-out sale closes at once.
5. **Reveal now** with your secret file; the beacon reveals right after. The collection becomes Final with a `2/2` badge
   and the reveal ceremony flips the cards. The beacon transactions take a few blocks, so this takes longer than 2 minutes.

## Evidence per criterion

**Verified**
- On-chain deployment: 37 packages live on `onyx-1`, the deploy tool's read-only check passed; key transactions below.
- On-chain rehearsals R1–R6 on 27 Nov 2026 (squatting refused, full sale and trade cycle, upload, beacon-only path, pause budget).
- 51/51 mutants of the security checks, every one caught by a test; 1,206 frontend tests and the Gno suite (109 `_test.gno` files, 157 filetests) green on gno v1.8.1, the version mainnet runs.
- TypeScript twins byte-identical to the Gno engines: goldens in the tests, plus 10/10 tokens per engine on chain for
  Kilim · Niyet, Giornate II, Sima, Çınar and Ebru.

**Roadmap** (details in [Roadmap](#roadmap))
- The drand randomness provider: built and tested, planned for upcoming drops.
- An external audit of the core.
- More engines and more artists.
- Mainnet.

License: code under Apache-2.0 ([LICENSE](LICENSE)); artworks under each engine's manifest licence (`CC-BY-NC-4.0`); see [License](#license).

### Technical quality

- **37 packages live on `onyx-1`**, deployed in waves with a chain-generic deploy tool (stage, gate, waves, bootstrap,
  read-only `check`; kept outside this repository). Key transactions (height · tx hash, base64):

  | Step | Height | Tx hash | Gas |
  |---|---|---|---|
  | `p/…/sinopia4/engine/v2` addpkg (wave 1 start) | 1449947 | `XWqNgiwueDWA8rYRRrlFCsKk0ms2stnDBH+682etU1s=` | 24.0M |
  | `r/…/sinopia4/core` addpkg | 1449962 | `keRsv7iNpQxixTv3AakTnAx1byNw/zzjQZ0VSptIzyA=` | 176.2M |
  | Genesis engine `Register` | 1449991 | `u6tJ3zkntXbXUrQSJhhyWSUfCfHFF7iVSoSIkLrujjk=` | 80.3M |
  | 2/3 multisig: `AcceptAdmin` + add minter (one tx) | 1450180 | `3f2+Zl9+zETTWGdPQF+1C8WkioabGUKg+T0NdRiN2Mw=` | — |
  | 13 engine `Register` txs (Giornate first, Katman last) | 1450546–1450726 | e.g. Katman `VT9ZgifuyXPdBPLSBDJIxJ2TT0MY1AnMPFW8/8Hu1PA=` at 1450726 | 29.6M–323.8M |
  | 2/3 multisig executes op 7–20 (13 engines reviewed, 1 probe deprecated) | 1508131 | `7P+T+l++x5OPoycR/danuDTF2ZQ9bRVz3HRzwG0cASc=` | — |

- **Immutable core, replaceable edges.** `core` (ledger, grc721 tokens, commit–reveal, engine registry, fees, admin
  timelock) imports no mutable realm; minter, reader and gallery can be replaced without touching tokens.
- **SVG safety on chain.** `p/…/safe/v2` checks every render against an allowlist in a single pass: 2.6–3.3k gas per
  byte (v1: 28.8–31.8k), proven equal in accept/reject behaviour on a 5,431-case Gno / 147,692-case TypeScript
  differential corpus, apart from documented stricter rules.
- **Engine squatting is blocked.** The platform engines' fingerprints are reserved in core's source; third parties
  reserve theirs with commit–reveal (`ReserveFingerprint`) before publishing. Rehearsed on chain (R3).
- **Wallet-only payments.** `mint.Mint` and `market.Buy` take coins only from a wallet's own call, so no realm can
  spend coins a user attached for something else.
- **Listing deposit return.** The buyer pays the seller back the storage deposit Gno frees when a listing is removed: a
  timelocked core value (407,700 ugnot today, capped at 5 GNOT), pinned at List.
- **Measured costs** (Onyx, gas price 1 ugnot per 1,000 gas): Mint ×10 in one tx 25.3M–31.4M gas (≈ 0.03 GNOT fee);
  Create 32.1M–41.1M; `market.Buy` 29.5M; a 256 KiB PNG appended in one tx 33.2M gas (27.8 GNOT storage deposit).

### User appeal

- One-transaction steps: Create (1 tx), Launch (1 tx), Mint up to 10 per tx; fixed price or Dutch auction, lifetime wallet
  caps, allowlists.
- Reveal flow: reminder strip and panel for creators, calendar file or browser notification for collectors, a reveal
  ceremony on the mint page, a profile page with your collections and tokens, share buttons.
- A cost box before minting (split, deposit, fee, total, balance, faucet link on Onyx) and plain error messages from
  core (e.g. `wallet cap: 3 per wallet, already minted 2`).
- No admin key can move, approve or freeze tokens; a token can be sent to another address from its page;
  non-transferable (soulbound) collections exist for badges.
- Every collection and token is browsable in gnoweb through the gallery realm, without the site.

### Creativity

- 13 generative engines ([Engines](#engines)): risograph portraits, Turkish paper marbling, Anatolian kilims with motif
  meanings, invented scripts, frescoes caught mid-work, a map cut into 256 sheets whose edges join, and a **living** tree
  that grows with its token's age, follows the chain's seasons and records each transfer as a notch in its bark.
- *Sinopia* is the red underdrawing beneath a fresco; Giornate draws finished day-patches in pigment, the rest still in
  red sinopia.
- Anyone can write and register an engine, choose who may use it (closed, licensed, open), and earn 0–5 % on every sale
  of every collection made with it.

### Docs & demo

- One-page [architecture](docs/architecture.md); the byte-level [seed format](docs/seed-format.md) with a worked example
  read from the chain; engine guide
  [`docs/engines/write-an-engine.md`](docs/engines/write-an-engine.md) (also at `/studio/write/` with an in-browser SVG
  allowlist check) and a starter engine with tests; per-engine notes in [`docs/engines/`](docs/engines/); realm API and
  decisions in [`realms/README.md`](realms/README.md); every development stage since 31 Oct 2026 in
  [`CHANGELOG.md`](CHANGELOG.md).
- [Demo video (2:30)](https://www.youtube.com/watch?v=8LlzK7kUR9s): the platform, the engines, a drop, the market and Verify, on Onyx.
- Every link in this README opens without a wallet.

## What's new during the hackathon (since 23 Nov)

Sinopia started on 31 Oct 2026 in a private repository (22 commits there since 23 Nov). Done in the hackathon window:

- **Site (23–29 Nov):** brand identity, profile page, home showcase, share buttons, reveal reminders (calendar file or
  browser notification), reveal ceremony, a shorter launch step, engine cards, Explore skips drafts.
- **Security review (25 Nov)** of the sinopia4 core before deployment: no Critical or High issue, no risk to funds; the
  fix shipped with regression tests; badge texts on the site, in the gallery and here state the beacon's role.
- **Engine guide and starter (25 Nov):** `/studio/write/` with an in-browser SVG check; template engine Orbits with tests.
- **sinopia4 on Onyx (27 Nov):** the new core and 36 more packages deployed in waves; 14 engines registered and
  claimed; admin handed to the 2/3 multisig in one bootstrap transaction.
- **Rehearsals R1–R6 (27 Nov):** squatting refused, create → mint → reveal → list → buy with exact splits, a 256 KiB PNG
  upload into a sealed store, the beacon-only path, multisig pause and unpause.
- **Site switched to sinopia4 (28 Nov)** with its own beacon instance; the old core's beacon was stopped.
- **Engines reviewed (29 Nov):** after the 48 h timelock the multisig executed ops 7–20: 13 engines reviewed, 1 probe deprecated.
- **1 Dec:** collections 1–12 labelled "Sinopia drop" on the site.
- **3 Dec:** open-source release; development continues in this repository.
- **Security review (3 Dec)** by Claude Mythos 5.2: no Critical or High issue; its Medium item, an SVG expansion
  limit, is enforced by the site since 0.9.15. Mints priced 0 (free phases) work on the site too.

## How it is built

- **Engines are Gno packages.** A pure `p/` package (manifest, params, traits, `Render`) plus a small stateless `r/`
  adapter: seed and params in, SVG and traits out. A `p/` package can never change, so a token's art is fixed.
- **The chain renders.** `core.TokenURI` runs the engine on a Gno node and returns the SVG (base64 data URI). The site
  only displays what the chain returns; the gallery realm shows the same art in gnoweb with no website.
- **Seeds come from commit–reveal.** The creator and a second source (the platform beacon or a randomness provider) each
  commit a secret before the sale and reveal after it. Core derives a salt from both secrets plus the mint entropy; each
  token's seed is `sha256("art|seed|v1|<cid>|<tid>|" + salt)`. Every step is on chain and can be recomputed.
- **Uploaded collections.** Hand-drawn files go into a sealed asset store, on chain (PNG or SVG; a 256 KiB PNG fits in
  one transaction) or on IPFS (CIDv1 recorded on chain; the site checks each file's sha256 before showing it). Token
  order comes from the same commit–reveal.
- **Admin by 2/3 multisig.** Every admin op waits `TimelockBlocks` 48,800 (≈ 48 h) within hard caps; pause is limited
  to ~8 days per scope per 30 days; no admin path can move a token.

Components (core, `engine/v2` and adapters, `safe/v2`, mint, market, reader, gallery, assets and upload, randomness
providers, the site and its TypeScript twins) and a diagram: [`docs/architecture.md`](docs/architecture.md).

## Fairness & trust model

Every reveal collection fixes its token map from two committed secrets (the creator's and a second source's) plus the
mint entropy. Every commitment, reveal and seed is on chain; anyone can recompute every seed and artwork.

- **Commit before, reveal after.** The creator commits at launch and the platform beacon before minting opens, so both
  secrets are fixed before the first sale; afterwards each secret must match its commitment.
- **Timing rules set the order.** The creator reveals first; the beacon reveals after the creator, or alone in a short
  grace window at the end of the reveal period. A creator reveal after the beacon's is refused, so the creator cannot wait
  for the beacon's secret. Badge: **`2/2`** when both revealed, **`beacon-only`** when the creator stayed silent.
- **Randomness providers plug into core.** A collection can take its second value from a registered provider instead of
  the beacon, verified on chain; a drand provider is built and tested and ships next ([Roadmap](#roadmap)).

The platform beacon is run by Sinopia; for Sinopia drops both commitments come from Sinopia, and drand adds an
independent source next.

## How Sinopia drops work

1. **Launch.** The creator commits a secret and freezes the engine, parameters, supply and sale phases.
2. **Beacon commitment.** The platform beacon commits before any token exists; minting opens after it.
3. **Showcase reserve (optional).** Between the beacon's commitment and the sale, the creator may reserve up to 10 % of
   the supply. A reserve is a mint like any other: it feeds the mint entropy and shows in Provenance. Ebru · First
   Edition reserves 4 of its 64 sheets (tokens 1–4) for the showcase.
4. **Sale.** Phases, prices, wallet caps and allowlists exactly as frozen at Launch.
5. **Reveal and Final.** Both secrets open, core derives every seed, and the art is fixed; anyone can press
   **Recompute from chain** on any token.

**Admin.** A 2-of-3 multisig, `g1ryl5mufrlaa27reqkkd9sm7r64q2s5pdsr93m5` (threshold and keys readable at
`auth/accounts/g1ryl5mufrlaa27reqkkd9sm7r64q2s5pdsr93m5`), with members `g1rt02p90n94ejfpwh3y7k0rzn6z7et7y3e3ldj3`,
`g1ytttxwz5zh3mcmc08tmmrcndm5f0a3ht2q7p7m` and `g1mmet2hrfw52fhz0fypuks9tllt06tgu72hwl32`. Every op waits out the
≈ 48 hour timelock. The platform beacon stays unchanged while any collection is scheduled, minting or waiting for its
reveal.

**Next.**
- **Independent randomness from drand:** the provider is ready in this repository
  ([`realms/r/randomness/drand`](realms/r/randomness/drand)); it verifies drand's BLS signatures on chain and is
  planned for upcoming drops.
- **Next core:** the beacon is pinned to each collection at Launch; beacon-only results get their own flag in
  Provenance; a randomness provider answers only while it is active; `holders:` allowlists count each token once.

## What the chain rejects

Every rejection below is a reproducible test that runs in CI on gno v1.8.1, with the exact message core gives.

| Attempt | Result | Test |
|---|---|---|
| A realm or a wallet that is not the collection's minter creates tokens | `only the collection's bound minter` | [`r/core/zz_rejects_test.gno`](realms/r/core/zz_rejects_test.gno) `TestRejects_MintFromAnotherRealm` |
| Someone other than the beacon commits, or reveals the beacon's secret (even the right one) | `only the configured beacon can commit` / `can reveal` | `TestRejects_BeaconImpersonation`, `TestRejects_BeaconSecretFromAnotherAddress` |
| A secret that does not match its commitment, a secret sent while the sale is open, another address revealing the creator's secret, the beacon going first outside its grace window | `secret does not match the creator commitment`, `secrets are accepted only after the sale closed`, … | `TestRejects_WrongOrEarlySecret` |
| Moving a token before the reveal | `tokens are locked until the collection is final` | `TestRejects_TransferBeforeReveal` |
| A non-admin op, an op before its timelock, a fee above its cap | `admin only`, `timelocked until height …`, `… bps` | `TestRejects_AdminPowers` |
| An engine overwriting core's token object or writing core state from its own code | refused by the GnoVM (another realm's state is read-only); the creation or registration aborts | [`z_evil_engine_filetest.gno`](realms/r/core/z_evil_engine_filetest.gno), [`z_evil_validate_filetest.gno`](realms/r/core/z_evil_validate_filetest.gno), [`z_evil_media_filetest.gno`](realms/r/core/z_evil_media_filetest.gno) |
| SVG with `<script>`, `on*=` handlers, outside `href` or `url()`, entities, CSS image functions | `svg: …` | [`p/safe/v2/zz_audit_svg_regress_test.gno`](realms/p/safe/v2/zz_audit_svg_regress_test.gno), the 5,431-case corpus in `zz_svg_corpus_test.gno` |
| Taking over another artist's upload store or collection | refused | [`r/engines/upload/z_upload_evil_filetest.gno`](realms/r/engines/upload/z_upload_evil_filetest.gno) |
| On Onyx: a copy of a reserved platform engine registered by another address | refused at height 1451194, tx `wvUdljD8yyMy7/Fsj/LB7IqDieAQySna9AJnhoicsUY=` | rehearsal R3 |

```sh
bash scripts/gno-test.sh ~/src/gno r/core -- -run 'TestRejects|TestDefense' -v
```

## Engines

<details>
<summary>The 14 platform engines (table)</summary>

| Engine | What it draws | Living? | Who may create |
|---|---|---|---|
| Genesis | layered generative portraits: 10 traits, 1,254,400 combinations, score-based rarity | no | author |
| Kilim | flat-woven rugs computed cell by cell on the loom grid: stepped medallions, borders, abrash dye shifts | no | author |
| Kilim · Niyet | rugs that "speak": an intent, a main motif and two companions from 14 Anatolian motif families with their meanings; the token number woven in binary | no | author |
| Giornate | a fresco wall caught mid-work: finished day-patches in pigment, the rest in red sinopia underdrawing | no | author |
| Giornate II | the same wall with a real scene | no | author |
| Strata · Derin Zaman | a geological plate of an invented earth: folded, faulted beds with fossils, the stratigraphic column, rare events (aquifer, karst cave, gold vein…) | no | author |
| Rubrica v2 · Living Language | an invented language and alphabet, written as one manuscript leaf with rubrics, gilded initials and the token number as folio | no | author |
| Cantiere · Kasaba Dili | an isometric maquette of an imaginary town on a drafting sheet, with building sites in red scaffolding | no | author |
| Sima | risograph portraits: three misregistered inks, halftone shadows, rare print accidents | no | author |
| Ebru | Turkish paper marbling: each drop pushes the paint already floating, then stylus and comb drag it | no | author |
| Çınar | a tree that grows with the token's age, turns with the chain's seasons, and keeps one notch per transfer | **yes** | author |
| Pafta | one map in 256 sheets; edges join neighbours exactly; the map and each token's place are fixed at the reveal | no | author |
| Katman | PFP tool: artists upload trait layers with rarity weights; the chain picks one part per layer from each seed | no | author |
| Sinopia Upload | uploaded art: each token shows the file of its slot in a sealed asset store | no | anyone (open) |

All 14 are claimed by their author and carry the **reviewed** badge. "Author" = closed policy: only the engine author
creates collections, and can license other creators. Since 2 Dec 2026 every platform engine is a closed signature engine
(Genesis and Katman were open before); Sinopia Upload stays open. Art packages are licensed `CC-BY-NC-4.0`.

</details>

## Write your own engine

Start from the template engine **Orbits (starter)**: `realms/p/art/starter/v1` (art) and `realms/r/engines/starter`
(adapter), with tests. Guide: [`docs/engines/write-an-engine.md`](docs/engines/write-an-engine.md) (interface; rules core
enforces: deterministic integer math, draw order, SVG allowlist, size and trait limits, params; gas budgets; tests;
publishing: reserve your fingerprint, `Register`, `ClaimEngine`, choose a policy). Same guide with an in-browser SVG
check: https://testnet.sinopia.land/studio/write/

## Tests & rehearsals

**Realm tests** (Gno): 61 package directories, 109 `_test.gno` files and 157 filetests (with 5 spike prototypes; `p/` and `r/` alone: 104 and 155); 124 files pin gas with
`// Gas:` goldens, so a cost regression fails the build. Target **gno v1.8.1** (commit `296f29a`, the version Gno.land
mainnet runs). All 61 directories are green on gno v1.8.1 in CI (`.github/workflows/gno.yml`), run on
every change to `realms/` and daily.

```sh
git clone --branch v1.8.1 --depth 1 https://github.com/gnolang/gno ~/src/gno
bash scripts/gno-test.sh ~/src/gno                                   # every package: lint + test (takes a while)
bash scripts/gno-test.sh ~/src/gno p/art/starter/v1 r/engines/starter  # selected packages
```

**Frontend**: 1,206 tests in 69 files (vitest), run on 9 Dec 2026 and in CI on every change to `frontend/`. The site
parses real core output from the realms' contract filetests; each engine's TypeScript twin is checked byte for byte
against the Gno goldens.

```sh
cd frontend && npm ci && npm run typecheck && npm test && npm run build
```

<details>
<summary>On-chain rehearsals on <code>onyx-1</code> (27 Nov 2026, heights ~1,449,947 → 1,451,978, all passed)</summary>

| Step | What was proven | Real numbers |
|---|---|---|
| R1 | wave 1: 10 core packages enabled | core addpkg 176.2M gas |
| R2 | Genesis registered; bootstrap ops; admin handed to the 2/3 multisig in one tx | Register 80.3M; tx at 1450180 |
| R3 | a squat on a reserved fingerprint is refused on chain; a third party's commit–reveal reservation beats a copy published first | refused tx at 1451194 (`wvUdljD8yyMy7/Fsj/LB7IqDieAQySna9AJnhoicsUY=`) |
| R4 | 14 engines registered, claimed, verified | Register 29.6M (upload) to 323.8M (Kilim) |
| R5 | create → mint → reveal 2/2 → list → buy; royalty and fee split correct to the ugnot; cancel, update price, burn; 50-token collection; soulbound and open modes; 256 KiB PNG upload | Buy 29.5M at 1451347 (`Hc+D4ALCnHD+IqEPBu8EFPY7i3t/VcC6uSoSoHpazrc=`); Mint ×10 25.3M–31.4M |
| R6 | creator stays silent → beacon reveals in its grace window → Final "beacon-only"; multisig Pause/Unpause with bounded budget | beacon reveal 14.7M at 1451965; Pause tx at 1451247 |

Engine runs for Kilim · Niyet, Giornate II, Sima, Çınar and Ebru: 10 tokens each, Final 2/2, `TokenURI` bytes and traits
identical to the TypeScript twin 10/10.

</details>

### Mutation testing

[`scripts/mutants.py`](scripts/mutants.py) breaks each security check of the realms once and requires a failing Gno
test for every break: commit–reveal (14), salt and seed derivation (6), fee, royalty and engine-fee split (8), mint
checks (6), market and listing deposit (6), admin timelock and pause budget (5), SVG allowlist (6). Result on gno
v1.8.1: **51/51 mutants caught**. It runs in CI ([`mutants.yml`](.github/workflows/mutants.yml)) on every change to
`realms/` and weekly.

```sh
python3 scripts/mutants.py ~/src/gno          # all mutants, a table at the end
python3 scripts/mutants.py --list             # what each mutant breaks
```

## Security

Evidence first: every security check is covered by a test that fails when the check is broken
([mutation testing](#mutation-testing), 51/51); the refusals are listed under
[What the chain rejects](#what-the-chain-rejects); rehearsals R1–R6 ran on chain ([Tests & rehearsals](#tests--rehearsals)).

Eight security review passes (31 Oct to 3 Dec 2026) across every core version and module, by different models: Claude
Opus 5.5 and Claude Mythos 5.2, Anthropic's security model available through its Cyber Verification Program. None found
a Critical or High issue. Medium code findings of the earlier passes were fixed with regression tests. The 3 Dec pass
found one Medium item, an SVG expansion limit: the site enforces it since 0.9.15, and the on-chain check comes with the
next core, together with that pass's Low and Info items. The one design item, who runs the beacon, is stated under
[Fairness](#fairness--trust-model) and closes when the drand provider ships. An external audit is on the
[Roadmap](#roadmap) before mainnet. Secrets never live in this repo.

## Live deployment

Namespace `g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06` on `onyx-1` (testnet; mainnet paths will differ, see Roadmap).
Gallery home in gnoweb: https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery ·
core: https://onyx.testnets.gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/core

**Fresh chain.** The 37 packages in `realms/` deploy in waves with the deploy tool (stage, gate, waves, bootstrap,
read-only `check`), the same run as R1–R4 on 27 Nov 2026; the site follows with one profile file
(`deploy/chains/<chain>.json`).

<details>
<summary>Package paths</summary>

| Component | Path |
|---|---|
| Site | https://testnet.sinopia.land |
| gnoweb | https://onyx.testnets.gno.land |
| core | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/core` |
| mint | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/mint/v1` |
| market | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/market/v1` |
| reader | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/reader` |
| gallery | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/gallery` |
| assets (upload stores) | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/assets/v1` |
| upload engine | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/engines/upload` |
| engine interface | `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/engine/v2` |
| SVG allowlist | `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/safe/v2` |
| media types | `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/media/v2` |
| engine adapters | `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/engines/<name>` |

</details>

## Roadmap

- **drand randomness provider:** built and tested; next it is rehearsed on Onyx with its keeper, and Sinopia drops move
  to it. On mainnet it uses `p/drand/v0` (an upstream pull request) or a copy of it.
- **Next core release:** the on-chain SVG expansion check and the Low and Info items of the 3 Dec security review.
- **External audit** of the core before mainnet.
- **More engines and artists:** engine authors through the guide and licences in the Studio; collections by more artists.
- **Mainnet:** a namespace (flat name `sinopia` requested through GovDAO; fallback: a registered nym name) and a soak
  period on Onyx first.
- Also next: on-chain sample runs for Pafta and Katman, and a wallet-signed `2/2` reveal through the site on the v4 core
  (already done on the previous core).

Every month ends with a tagged release and public updates.

<details>
<summary>Monthly plan, December 2026 – March 2027</summary>

| Month | Release | Planned content |
|---|---|---|
| December 2026 | Onyx: hackathon release | public repo; drand provider rehearsed on Onyx (R7: provider registered, keeper running, a drand-backed sale); beacon-only results get their own badge; first external engine authors invited through the guide |
| January 2027 | Onyx: mainnet candidate | namespace request through GovDAO; external audit of the core; deploy-gate checks added for the open Low/Info items; mainnet keys and 2/3 multisig ceremony; ≥ 7-day soak on Onyx |
| February 2027 | mainnet launch (target; depends on audit, namespace and package approval) | wave 1 (10 core packages), engines and uploads waves; drand added after its keeper runs green for a week; first mainnet collections |
| March 2027 | mainnet: creators | engine licences in the Studio for third-party authors; Katman kit loader on the site; Çınar "today" view; collections by external artists |

Dates are a plan, not a promise.

</details>

## License

- **Code:** Apache License 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)).
- **Artworks:** what an engine draws is licensed as its manifest declares (the platform engines: `CC-BY-NC-4.0`); the Apache License does not cover it.
- **Brand:** the Sinopia name, logo and brand assets are not licensed under the Apache License; all rights reserved.
- **Third-party code:** `realms/p/drand/v0` is copied from the gno repository and keeps its own licence ([`realms/p/drand/v0/LICENSE.md`](realms/p/drand/v0/LICENSE.md)).

## Credits

- **Built on [gno.land](https://gno.land)**: the chain, VM, gnoweb and standard packages the realms build on (the site footer carries the same link, as the gno licence's attribution clause asks).
- `p/drand/v0`: drand beacon verification from the gno repository (its own licence, see above).
- Frontend: [Next.js](https://nextjs.org) (MIT), [React](https://react.dev) (MIT), [TanStack Query](https://tanstack.com/query) (MIT), [Zod](https://zod.dev) (MIT); dev tools: Tailwind CSS (MIT), TypeScript (Apache-2.0), ESLint (MIT), Vitest (MIT), jsdom (MIT).
- Fonts: Space Grotesk and JetBrains Mono (SIL Open Font License 1.1), loaded through `next/font`.
- Wallet: [Adena](https://www.adena.app) (users' browser extension; not bundled).

## Team

Built by [Hazen Network Solutions](https://hazennetworksolutions.com), a validator on Gno.land and AtomOne mainnet.

[^engines]: The core page in gnoweb counts 16 engine records: these 14 plus two probe records registered by test
    accounts acting as a third party during rehearsal R3 (squatting tests); one of them is deprecated.
