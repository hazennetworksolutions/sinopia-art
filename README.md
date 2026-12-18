# Sinopia

![Sinopia: every work shows its source. Nine artworks drawn on chain by Sinopia engines: Giornate, Çınar, Kilim, Ebru, Sima, Pafta, Cantiere, Strata and Rubrica](docs/img/hero.png)

[![Gno tests](https://github.com/hazennetworksolutions/sinopia-art/actions/workflows/gno.yml/badge.svg)](https://github.com/hazennetworksolutions/sinopia-art/actions/workflows/gno.yml)

**Generative art as code on Gno.land: artists publish engines as Gno packages, the chain draws every token, and anyone can recompute any artwork.**

**[▶ Demo video (2:44)](https://www.youtube.com/watch?v=1Eu2lv-uX5Q) · [No wallet? Check the chain's work in 30 seconds](https://sinopia.land/try/) · [Verify a token from chain](https://sinopia.land/token/?c=2&t=1) · [Gallery in gnoweb](https://gno.land/r/nym-sinopia000/sinopia/gallery)**

**Live on Gno.land mainnet (`gnoland-1`): https://sinopia.land** · realm
[`gno.land/r/nym-sinopia000/sinopia/core`](https://gno.land/r/nym-sinopia000/sinopia/core) · 32 packages · 12 engines
registered and claimed · GRC721 tokens with royalties · 2-of-3 admin multisig · mainnet randomness beacon · Apache-2.0

**Mainnet drop: [Ebru](https://sinopia.land/collection/?c=1)**, revealed on 18 Dec 2026: 26 sheets of marbled paper
minted (7 collectors outside the team), Final 2/2 with the mainnet beacon, 13 Common, 6 Uncommon, 5 Rare and
2 Legendary. [Verify an Ebru token](https://sinopia.land/token/?c=1&t=6) (Recompute from chain, eight checks) or open
the collection in [gnoweb](https://gno.land/r/nym-sinopia000/sinopia/gallery:c/1).

- **Artists:** write an engine once and earn 0–5 % on every sale of every collection made with it, or upload their own
  artwork as a collection. **The artist picks the storage for each file:** fully on chain (permanent, nothing to host)
  or IPFS (lower cost, files up to 50 MiB; only the CIDv1 and sha256 go on chain), or both in one collection. IPFS
  keeps the same trust: the site checks every file's sha256 against the chain before showing it, and every collection
  and token carries a storage badge (On-chain, IPFS or Mixed). Supported on mainnet; a mixed collection was rehearsed
  on chain ([R5](#tests--rehearsals), [site 0.6.0](CHANGELOG.md#uploaded-collections-site-060-and-061-4-november-2026)).
- **Collectors:** recompute any token's image from the chain, byte for byte, from any node, without trusting this site.
- **Everyone:** if the site goes away, every collection and token is still readable in gnoweb.
- **Standards:** every collection is a GRC721 token (`gno.land/p/nt/grc721`) with the creator's royalty inside the
  token through the grc721 royalty extension, so wallets, markets and other realms read it through the standard interface.

## For judges

| Criterion | What to look at | Where |
|---|---|---|
| Technical | **live on Gno.land mainnet**: 32 packages under `nym-sinopia000`, 12 engines registered and claimed, GRC721 tokens with royalties, a 2-of-3 admin multisig and the randomness beacon; an immutable core computes every generative image (`core.TokenURI`); **51/51 mutants of the security checks, every one caught by a test** ([mutation testing](#mutation-testing)); 1,232 frontend tests and the Gno suite (109 test files, 157 filetests) green in CI on gno v1.9.0, the version mainnet runs; [what the chain rejects](#what-the-chain-rejects); rehearsals R1–R6 on chain before mainnet | [Technical quality](#technical-quality) · [Tests & rehearsals](#tests--rehearsals) |
| User appeal | [a 30-second check without a wallet](https://sinopia.land/try/) (the page's render next to the chain's, byte for byte), Studio with chain render, one-transaction Create, Launch and Mint, free mints, a reveal ceremony, a market with royalties, every token also in gnoweb | [Try it](#try-it) · [User appeal](#user-appeal) |
| Creativity | 11 generative engines live on mainnet, among them a living tree that grows with its token's age and a map cut into 256 sheets | [Engines](#engines) · [Creativity](#creativity) |
| Docs & demo | demo video recorded on mainnet, one-page architecture, byte-level [seed format](docs/seed-format.md) checked against a live token, engine guide with a starter engine, every stage in the changelog | [Docs & demo](#docs--demo) |
| Next six months | a tagged release every month, January to June 2027: artist collaborations, curated seasons, verifiable prints, payments in more tokens when IBC goes live, and usage targets for months 3 and 6 | [Roadmap](#roadmap) |

**Collections on mainnet** (`core.Collections(0, 100)`):

| cid | Collection | Engine | Kind | Open |
|---|---|---|---|---|
| 1 | Ebru (the first mainnet drop) | `ebru` | 26 of 64 sheets minted, free; revealed 18 Dec 2026, Final 2/2 with the mainnet beacon | [site](https://sinopia.land/collection/?c=1) · [gnoweb](https://gno.land/r/nym-sinopia000/sinopia/gallery:c/1) |
| 2 | Coblyn Alpha Pioneer | `upload` | an open edition of 7 by the Coblyn game, stored on chain | [site](https://sinopia.land/collection/?c=2) · [gnoweb](https://gno.land/r/nym-sinopia000/sinopia/gallery:c/2) |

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
- [Roadmap: the next six months](#roadmap)
- [Infrastructure: Hazen Network Solutions](#infrastructure-hazen-network-solutions)
- [How it is built](#how-it-is-built)
- [Fairness & trust model](#fairness--trust-model)
- [How Sinopia drops work](#how-sinopia-drops-work)
- [What the chain rejects](#what-the-chain-rejects)
- [Engines](#engines)
- [Write your own engine](#write-your-own-engine)
- [Tests & rehearsals](#tests--rehearsals)
- [Security](#security)
- [Live deployment](#live-deployment)
- [License](#license)
- [Credits](#credits)
- [Team](#team)

## At a glance

| Fact | Value | How to check |
|---|---|---|
| Network | Gno.land mainnet, chain id `gnoland-1` | site header; gnoweb "Network Info" |
| Packages on chain | 32 (`p/` and `r/` under `gno.land/{p,r}/nym-sinopia000/sinopia/…`) | gnoweb namespace listing `/r/nym-sinopia000` |
| Core version | `sinopia-core/4` | `core.Version()` |
| Engines | 12 platform engines, registered and claimed by their author (11 generative + 1 upload engine) | Studio; `core.Engines` |
| Tokens | GRC721 (`gno.land/p/nt/grc721`) with the grc721 royalty extension; `core.Token(cid)`, `core.Royalty(cid)` | gnoweb, any GRC721 reader |
| Artist storage | per file: on chain (PNG, JPEG or WebP ≤ 256 KiB; SVG ≤ 16 KiB) or IPFS (CIDv1 + sha256 on chain; ≤ 50 MiB as UnixFS, ≤ 1 MiB as a raw block); both can mix in one collection; badge On-chain / IPFS / Mixed | `assets/v1` store records; rehearsal R5 |
| Use on chain | 2 collections: the Ebru drop and Coblyn Alpha Pioneer | `core.CollectionCount()`, `core.Collections(0, 100)` |
| Admin | 2/3 multisig `g1auaw6rlz8mxkl2eqqx8cq9zxzlw97n9gckgjn0`, ~48 h timelock on every op, bounded pause ([members](#how-sinopia-drops-work)) | `core.Admin()`, `PendingOps` |
| Randomness beacon | `g1vf4qzdmexhtmnhs8ergj07mmwwusqdt4gfd2d6`, commits before every sale and reveals after it | Provenance on any token |
| Fees on chain | create 1 GNOT; protocol 2.5 % of primary and secondary sales; creator royalty ≤ 10 %; engine author fee 0–5 % | `core.Fees()` |
| Tests | 1,232 frontend tests (74 files); 109 Gno `_test.gno` files + 157 filetests (with 5 spike prototypes; `p/` and `r/` alone: 104 and 155), 124 of them with pinned gas; 51/51 mutants caught | [Tests & rehearsals](#tests--rehearsals) |
| On-chain rehearsals | R1–R6 passed on 27 Nov 2026, before mainnet | [Tests & rehearsals](#tests--rehearsals) |
| History | built since 31 Oct 2026, every stage dated in the changelog; open source since 3 Dec 2026 and developed in this repository | [CHANGELOG.md](CHANGELOG.md) · [What's new during the hackathon](#whats-new-during-the-hackathon-since-23-nov) |

## Try it

**Without a wallet (2 minutes):**
0. Open https://sinopia.land/try/, pick an engine and press **Draw a seed**: this page draws the artwork with its own copy
   of the engine, a mainnet node draws the same seed with `core.RenderWith`, and the two sha256 hashes are compared
   (byte-identical).
1. Open the gallery in gnoweb: https://gno.land/r/nym-sinopia000/sinopia/gallery. The realm renders every collection
   and token with its "How to verify" recipe, straight from chain state.
2. Open a token on the site and press **Verify assignment**: https://sinopia.land/token/?c=2&t=1
   Seven checks run in your browser against an independent mainnet node (if it is down, the next node answers and the
   panel names it): the final salt, the sealed artwork store and
   its slot table, the permutation key, the token's slot through the Feistel shuffle, the artwork and edition, and the
   file's sha256. Tokens of a revealed generative drop get **Recompute from chain** with eight checks (creator and
   beacon secrets against their commitments, salt, badge, token seed, re-render and artwork hash, engine claimed).
3. Open the Studio (https://sinopia.land/studio/), pick an engine, switch to **Chain render** and change a parameter:
   the chain renders each sample.

**With a wallet (mint, create, reveal):**
1. Install [Adena](https://www.adena.app) (desktop Chrome extension); on connect the site offers to add/switch it to
   `gnoland-1`.
2. **Mint** from the live drop at https://sinopia.land/mint/ when a sale is open: a first mint pays the storage
   deposit and the network fee, shown in the cost box before you sign. (Ebru's sale closed at block 2,358,862 and was
   revealed on 18 Dec 2026.)
3. **Create your own collection:** Site → **Create** → Kind **Upload** → add your files, seal the set, name the
   collection, set a supply → **Create** → **Launch the sale** (1 tx). Creating costs the 1 GNOT create fee plus the
   storage deposit. Keep the secret file the wizard gives you. Sinopia's own engines are signature (closed) engines whose
   generative collections are released as Sinopia drops; for a generative collection of your own, register an engine
   ([guide](docs/engines/write-an-engine.md)) or ask for a licence (hello@sinopia.land).
4. Wait for the beacon's commitment, which opens minting, then **Mint**. A sold-out sale closes at once.
5. **Reveal now** with your secret file; the beacon reveals right after. The collection becomes Final with a `2/2` badge
   and the reveal ceremony flips the cards.

## Evidence per criterion

**Verified**
- On-chain deployment: 32 packages live on Gno.land mainnet (`gnoland-1`), 12 engines registered and claimed, admin
  handed to the 2/3 multisig, the randomness beacon live; key transactions below.
- Every collection is a GRC721 token with its royalty in the token (grc721 royalty extension).
- On-chain rehearsals R1–R6 on 27 Nov 2026 before mainnet (squatting refused, full sale and trade cycle, upload,
  beacon-only path, pause budget).
- 51/51 mutants of the security checks, every one caught by a test; 1,232 frontend tests and the Gno suite (109 `_test.gno` files, 157 filetests) green on gno v1.9.0, the version mainnet runs.
- TypeScript twins byte-identical to the Gno engines: goldens in the tests, and 10/10 tokens per engine checked against
  `TokenURI` on chain.

**Roadmap** (month by month in [Roadmap](#roadmap))
- Collaborations with established artists, curated seasons and prints verifiable against the chain.
- Payments in ATONE, PHOTON, USDC and ETH when IBC goes live on Gno.land mainnet.
- The drand randomness provider, an external audit of the core, Engine SDK v2.

License: code under Apache-2.0 ([LICENSE](LICENSE)); artworks under each engine's manifest licence (`CC-BY-NC-4.0`); see [License](#license).

### Technical quality

- **32 packages live on Gno.land mainnet** under `nym-sinopia000`, deployed in waves with a chain-generic deploy tool
  (stage, gate, waves, bootstrap, read-only `check`; kept outside this repository). Key transactions (height · tx hash,
  base64):

  | Step | Height | Tx hash | Gas |
  |---|---|---|---|
  | `p/…/sinopia/engine/v2` addpkg (wave 1) | 2214505 | `wOyr+P+Oph5r/BkvJWv/2bV5wM+bNl7x2RDiYj/ZwlU=` | 27.6M |
  | `r/…/sinopia/core` addpkg | 2214511 | `7oArHX13OPBA4OWVpz0lN28ou0F2rI7ROVI7mQeaDHc=` | 178.2M |
  | Genesis engine `Register` | 2299089 | `gn6yWQkDnbHZkBb0SFz0sqoQzVa5MNNalULUMGInXGU=` | 79.8M |
  | 12 engine `Register` + `ClaimEngine` txs (Genesis first, Katman last) | 2299089–2299145 | e.g. Katman `m5lAl6OJDaRWMYcLZhCWl7S4wXkENIJK3XSoxHrjFWo=` at 2299145 | 25.9M–302.3M |
  | 2/3 multisig: `AcceptAdmin` + add minter (one tx) | 2299403 | `YZMM7D/7yecKaWR2kK3bKEijIs9+rUyRDRkeNdEbeCw=` | — |
  | Ebru drop: `mint.Create` | 2300265 | `CnJuxSDlaThhOCED4vWSGyu97E+baOkzezlzFVTJmms=` | 33.4M |
  | Ebru drop: `mint.Launch` with the creator's commitment | 2300269 | `fNXPlLKjAGBsYdDmSN7vJB5NKtNkGdUzIdzaSKEBflc=` | 19.7M |
  | Ebru reveal: `core.RevealCreatorSecret` | 2365666 | `r7ak+u3XCUfeDL9TxnDKnIrBLlbSQbOTwBEgaYzrGqg=` | 15.6M |
  | Ebru reveal: `core.RevealBeaconSecret` by the beacon → Final 2/2 | 2365674 | `tv7WuteNSc8INEmUrjZph3/0+GEXy742zRiZ/isEqiU=` | 16.1M |

- **Immutable core, replaceable edges.** `core` (ledger, GRC721 tokens with the grc721 royalty extension, commit–reveal, engine registry, fees, admin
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
- **Measured costs** (gas price 1 ugnot per 1,000 gas): `mint.Create` 33.4M gas on mainnet, `mint.Launch` 19.7M,
  a 4-token reserve 22.2M; Mint ×10 in one tx 25.3M–31.4M; `market.Buy` 29.5M; a 256 KiB PNG appended in one tx
  33.2M gas (27.8 GNOT storage deposit).

### User appeal

- One-transaction steps: Create (1 tx), Launch (1 tx), Mint up to 10 per tx; fixed price or Dutch auction, lifetime wallet
  caps, allowlists.
- Reveal flow: reminder strip and panel for creators, calendar file or browser notification for collectors, a reveal
  ceremony on the mint page, a profile page with your collections and tokens, share buttons.
- A cost box before minting (split, deposit, fee, total, balance) and plain error messages from
  core (e.g. `wallet cap: 3 per wallet, already minted 2`).
- No admin key can move, approve or freeze tokens; a token can be sent to another address from its page;
  non-transferable (soulbound) collections exist for badges.
- Every collection and token is browsable in gnoweb through the gallery realm, without the site.

### Creativity

- 11 generative engines live on mainnet ([Engines](#engines)): risograph portraits, Turkish paper marbling, Anatolian kilims with motif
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
- [Demo video (2:44)](https://www.youtube.com/watch?v=1Eu2lv-uX5Q): the platform, the engines, a drop, the market and Verify, recorded on
  mainnet at sinopia.land.
- Every link in this README opens without a wallet.

## What's new during the hackathon (since 23 Nov)

Sinopia started on 31 Oct 2026 in a private repository (22 commits there since 23 Nov). Done in the hackathon window:

- **Gno.land mainnet (11–15 Dec):** 32 packages under `nym-sinopia000`; 12 engines registered and claimed by their
  author; admin handed to the 2/3 multisig in one transaction; the mainnet randomness beacon running; the first mainnet
  drop, Ebru; sinopia.land serves mainnet (site 0.9.26), uploaded artworks shown whole (0.9.27); a demo video recorded
  on mainnet.
- **16–17 Dec:** a [no-wallet check](https://sinopia.land/try/) where the page and a mainnet node draw the same seed and
  compare sha256 (0.9.29); the mint page shows the edition as a wall, the engine's samples and a countdown from the
  block time measured on chain (0.9.28); Verify reads fall back to the next node when one is down (0.9.30); the Gno
  suite moved to gno v1.9.0 after the mainnet upgrade at block 2,300,801.
- **18 Dec:** Ebru revealed on mainnet. The creator's secret at block 2,365,666, the beacon's at 2,365,674, and the
  collection went Final 2/2: 26 sheets, 13 Common, 6 Uncommon, 5 Rare, 2 Legendary, every one recomputable from chain.

- **Site (23–29 Nov):** brand identity, profile page, home showcase, share buttons, reveal reminders (calendar file or
  browser notification), reveal ceremony, a shorter launch step, engine cards, Explore skips drafts.
- **Security review (25 Nov)** of the sinopia4 core before deployment: no Critical or High issue, no risk to funds; the
  fix shipped with regression tests; badge texts on the site, in the gallery and here state the beacon's role.
- **Engine guide and starter (25 Nov):** `/studio/write/` with an in-browser SVG check; template engine Orbits with tests.
- **sinopia4 on the testnet (27 Nov):** the new core and 36 more packages deployed in waves; 14 engines registered and
  claimed; admin handed to the 2/3 multisig in one bootstrap transaction.
- **Rehearsals R1–R6 (27 Nov):** squatting refused, create → mint → reveal → list → buy with exact splits, a 256 KiB PNG
  upload into a sealed store, the beacon-only path, multisig pause and unpause.
- **Site switched to sinopia4 (28 Nov)** with its own beacon instance; the old core's beacon was stopped.
- **Engines reviewed (29 Nov):** after the 48 h timelock the multisig executed ops 7–20: 13 engines reviewed, 1 probe deprecated.
- **1 Dec:** collections 1–12 labelled "Sinopia drop" on the site.
- **3 Dec:** open-source release; development continues in this repository.
- **Security review (3 Dec)** by Claude Mythos 5.2: no Critical or High issue; its Medium item, an SVG expansion
  limit, is enforced by the site since 0.9.15. Mints priced 0 (free phases) work on the site too.

## Roadmap

**Where Sinopia is going.** Over the next six months Sinopia grows from a platform with its own drops into on-chain
collection infrastructure for artists, galleries and other projects: collaborations with established artists,
curated seasons, prints you can verify against the chain, and payments in more tokens once IBC reaches Gno.land
mainnet. Every collection stays readable and recomputable from the chain, and every month ships a tagged release.

| Month (2027) | Ships | Grows |
|---|---|---|
| January | the Ebru reveal written up, every value recomputable from chain; list and buy from the token page; a path from `/try` to the engine's live drop; the drand randomness provider and its keeper | first curated selections in the gnoweb gallery; first artist collaborations announced |
| February | a drop on an engine by an external artist, who earns the engine fee (0–5 %, on chain) on every sale; the "publish your engine" guide renewed in the Studio; the next core release with the open Low/Info items and an optional "vault mode" (a transfer delay the owner turns on, for collections on the new core); a shared `p/` package for commit–reveal and seed derivation that other projects import (core keeps its own copy) | 2–3 generative artists and Gno developers invited to write engines |
| March | the Çınar spring drop: the engine's chain calendar turns to spring at block 4,576,000 (late March at today's block time); the first curated season with an on-chain exhibition page; an external audit of the core | 3-month check against the targets below |
| April | the upload engine and engines as collection infrastructure for galleries, events, brands and communities, and as a badge and reward service for other projects; an on-chain verification package: any realm recomputes a token's seed and its `TokenURI` hash on chain (**Recompute from chain** for realms); Pafta and Katman drops | the first verifiable prints: each print carries a QR code to its token and **Recompute from chain** |
| May | offers and bargaining on the market (`offers/v1`); a collaboration with an established artist, minted fully on chain, the artist sharing the primary sale and the engine fee | exhibition and event screenings; merch |
| June | Engine SDK v2 with a "living engines" kit: the inputs that keep Çınar alive (`mintHeight`, `lastMove`, `moves`, `h`, `firstOwner`, passed through `RenderWithInput`) open to external authors, for art that changes with age, holding time and hand-overs; gallery improvements; payments in more tokens when IBC is live (below) | an artist grant or residency programme; 6-month check |

**Payments in more tokens, when IBC goes live on Gno.land mainnet.** Today every price, fee and royalty settles in GNOT.
Once IBC is live, tokens from other chains arrive on Gno.land as GRC20 vouchers, and Sinopia mints and markets will
take them: first ATONE and PHOTON over the Gno.land ↔ AtomOne connection, then USDC and ETH from Ethereum over IBC v2
(`gno-eth-ibc`) and tokens from other IBC chains. Payment lives in the minter and the market, not in the core: a new
`mint/v2` and `market/v2` (paths core already lists among its platform realms) take a price per phase or listing in
the chosen token and split it by the same rules (protocol fee, engine author fee, creator payees, royalty). The new
minter joins through the multisig's `minter.add` op and its ~48 h timelock; core, tokens and art stay unchanged, and
GNOT keeps working. The same path lets a creator price a drop in a game's token or any other GRC20.

**Built for other projects.** Packages other realms import: commit–reveal and seed derivation, on-chain verification of a token's seed and art, and read APIs for ownership, art and provenance; partner
integrations for markets and games through the GRC721 interface and the upload engine; a first visit that needs no
wallet, from `/try` to the gallery; every action reachable from gnoweb, not only reading.

**For creators.** Engine licences, the engine fee on every sale, a creator royalty of up to 10 % on every resale, and
the planned grant or residency programme.

**Rhythm and targets.** A tagged release every month and at least two public updates a month. Targets, counting
addresses outside the team: at three months 50 unique addresses, 500 transactions to Sinopia realms and 20 monthly
active addresses; at six months 100, 1,500 and 50.

## Infrastructure: Hazen Network Solutions

Sinopia is built and run by [Hazen Network Solutions](https://hazennetworksolutions.com), a validator on Gno.land
mainnet and AtomOne mainnet.
- **Own Gno.land mainnet RPC and indexer:** `gnoland-mainnet-rpc.hazennetworksolutions.com` and
  `gnoland-mainnet-indexer.hazennetworksolutions.com`; the site answers from them when the public nodes do not
  ([`deploy/chains/gnoland-1.json`](deploy/chains/gnoland-1.json)).
- **Explorer:** [explorer.hazennetworksolutions.com](https://explorer.hazennetworksolutions.com/gnoland-mainnet/realms/)
  lists and searches Gno.land realms and packages.
- **Planned with IBC:** a relayer for the Gno.land ↔ AtomOne path, and our part as a gnoland-1 validator in bringing
  IBC to mainnet.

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
   the supply. A reserve is a mint like any other: it feeds the mint entropy and shows in Provenance. The Ebru
   mainnet drop reserves 4 of its 64 sheets (tokens 1–4) for the showcase.
4. **Sale.** Phases, prices, wallet caps and allowlists exactly as frozen at Launch.
5. **Reveal and Final.** Both secrets open, core derives every seed, and the art is fixed; anyone can press
   **Recompute from chain** on any token.

**Admin.** A 2-of-3 multisig, `g1auaw6rlz8mxkl2eqqx8cq9zxzlw97n9gckgjn0` (threshold and keys readable at
`auth/accounts/g1auaw6rlz8mxkl2eqqx8cq9zxzlw97n9gckgjn0`), with members `g1u5dtpagu85v77wcugpj0ep3nyhlgtlmy63efkn`,
`g1pqtrl6n0tdpwtzwvd55vw6fvn974z7cu75t5fz` and `g1tv98808l0e5tudeh3nzllhf7lmezghd2n3held`. Every op waits out the
≈ 48 hour timelock. The platform beacon stays unchanged while any collection is scheduled, minting or waiting for its
reveal.

**Next.**
- **Independent randomness from drand:** the provider is ready in this repository
  ([`realms/r/randomness/drand`](realms/r/randomness/drand)); it verifies drand's BLS signatures on chain and is
  planned for upcoming drops.
- **Next core:** the beacon is pinned to each collection at Launch; beacon-only results get their own flag in
  Provenance; a randomness provider answers only while it is active; `holders:` allowlists count each token once.

## What the chain rejects

Every rejection below is a reproducible test that runs in CI on gno v1.9.0, with the exact message core gives.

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
| A copy of a reserved platform engine registered by another address | refused on chain in rehearsal R3 (tx `wvUdljD8yyMy7/Fsj/LB7IqDieAQySna9AJnhoicsUY=`) | rehearsal R3 |

```sh
bash scripts/gno-test.sh ~/src/gno r/core -- -run 'TestRejects|TestDefense' -v
```

## Engines

<details>
<summary>The 12 mainnet engines (table)</summary>

| Engine | What it draws | Living? | Who may create |
|---|---|---|---|
| Genesis | layered generative portraits: 10 traits, 1,254,400 combinations, score-based rarity | no | author |
| Kilim | rugs that "speak": an intent, a main motif and two companions from 14 Anatolian motif families with their meanings; the token number woven in binary | no | author |
| Giornate | a fresco wall caught mid-work: finished day-patches in pigment over a real scene, the rest in red sinopia underdrawing | no | author |
| Strata | a geological plate of an invented earth: folded, faulted beds with fossils, the stratigraphic column, rare events (aquifer, karst cave, gold vein…) | no | author |
| Rubrica | an invented language and alphabet, written as one manuscript leaf with rubrics, gilded initials and the token number as folio | no | author |
| Cantiere | an isometric maquette of an imaginary town on a drafting sheet, with building sites in red scaffolding | no | author |
| Sima | risograph portraits: three misregistered inks, halftone shadows, rare print accidents | no | author |
| Ebru | Turkish paper marbling: each drop pushes the paint already floating, then stylus and comb drag it | no | author |
| Çınar | a tree that grows with the token's age, turns with the chain's seasons, and keeps one notch per transfer | **yes** | author |
| Pafta | one map in 256 sheets; edges join neighbours exactly; the map and each token's place are fixed at the reveal | no | author |
| Katman | PFP tool: artists upload trait layers with rarity weights; the chain picks one part per layer from each seed | no | author |
| Sinopia Upload | uploaded art: each token shows the file of its slot in a sealed asset store | no | anyone (open) |

All 12 are registered on mainnet and claimed by their author. "Author" = closed policy: only the engine author creates
collections, and can license other creators. Every platform engine is a closed signature engine; Sinopia Upload stays
open. Art packages are licensed `CC-BY-NC-4.0`.

</details>

## Write your own engine

Start from the template engine **Orbits (starter)**: `realms/p/art/starter/v1` (art) and `realms/r/engines/starter`
(adapter), with tests. Guide: [`docs/engines/write-an-engine.md`](docs/engines/write-an-engine.md) (interface; rules core
enforces: deterministic integer math, draw order, SVG allowlist, size and trait limits, params; gas budgets; tests;
publishing: reserve your fingerprint, `Register`, `ClaimEngine`, choose a policy). Same guide with an in-browser SVG
check: https://sinopia.land/studio/write/

## Tests & rehearsals

**Realm tests** (Gno): 61 package directories, 109 `_test.gno` files and 157 filetests (with 5 spike prototypes; `p/` and `r/` alone: 104 and 155); 124 files pin gas with
`// Gas:` goldens, so a cost regression fails the build. Target **gno v1.9.0** (commit `fc88fda`, the version Gno.land
mainnet runs since block 2,300,801). All 61 directories are green in CI (`.github/workflows/gno.yml`), run on every
change to `realms/` and daily: 57 on gno v1.9.0, and on gno v1.8.1 the four packages that stay exactly as deployed
(`p/safe/v1`, `p/safe/v2`, `p/art/pafta/v1`, `spike/upload/store`), since v1.9.0 accepts deployed code as it is
and applies its new naming rules to new packages.

```sh
git clone --branch v1.9.0 --depth 1 https://github.com/gnolang/gno ~/src/gno
bash scripts/gno-test.sh ~/src/gno                                   # every package: lint + test (takes a while)
bash scripts/gno-test.sh ~/src/gno p/art/starter/v1 r/engines/starter  # selected packages
```

**Frontend**: 1,232 tests in 74 files (vitest), run on 17 Dec 2026 and in CI on every change to `frontend/`. The site
parses real core output from the realms' contract filetests; each engine's TypeScript twin is checked byte for byte
against the Gno goldens.

```sh
cd frontend && npm ci && npm run typecheck && npm test && npm run build
```

<details>
<summary>On-chain rehearsals before mainnet (27 Nov 2026, all passed)</summary>

| Step | What was proven | Real numbers |
|---|---|---|
| R1 | wave 1: 10 core packages enabled | core addpkg 176.2M gas |
| R2 | Genesis registered; bootstrap ops; admin handed to the 2/3 multisig in one tx | Register 80.3M; tx at 1450180 |
| R3 | a squat on a reserved fingerprint is refused on chain; a third party's commit–reveal reservation beats a copy published first | refused tx at 1451194 (`wvUdljD8yyMy7/Fsj/LB7IqDieAQySna9AJnhoicsUY=`) |
| R4 | 14 engines registered, claimed, verified | Register 29.6M (upload) to 323.8M (Kilim) |
| R5 | create → mint → reveal 2/2 → list → buy; royalty and fee split correct to the ugnot; cancel, update price, burn; 50-token collection; soulbound and open modes; 256 KiB PNG upload in a collection mixing on-chain and IPFS files (badge Mixed) | Buy 29.5M at 1451347 (`Hc+D4ALCnHD+IqEPBu8EFPY7i3t/VcC6uSoSoHpazrc=`); Mint ×10 25.3M–31.4M |
| R6 | creator stays silent → beacon reveals in its grace window → Final "beacon-only"; multisig Pause/Unpause with bounded budget | beacon reveal 14.7M at 1451965; Pause tx at 1451247 |

Engine runs for Kilim, Giornate, Sima, Çınar and Ebru: 10 tokens each, Final 2/2, `TokenURI` bytes and traits
identical to the TypeScript twin 10/10.

</details>

### Mutation testing

[`scripts/mutants.py`](scripts/mutants.py) breaks each security check of the realms once and requires a failing Gno
test for every break: commit–reveal (14), salt and seed derivation (6), fee, royalty and engine-fee split (8), mint
checks (6), market and listing deposit (6), admin timelock and pause budget (5), SVG allowlist (6). Result on gno
v1.8.1, the gno release `p/safe/v2` was deployed with: **51/51 mutants caught**. It runs in CI ([`mutants.yml`](.github/workflows/mutants.yml)) on every change to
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
[Fairness](#fairness--trust-model) and closes when the drand provider ships. An external audit of the core is on
the [Roadmap](#roadmap). Secrets never live in this repo.

## Live deployment

Gno.land mainnet (`gnoland-1`), namespace `nym-sinopia000`.
Gallery home in gnoweb: https://gno.land/r/nym-sinopia000/sinopia/gallery ·
core: https://gno.land/r/nym-sinopia000/sinopia/core

**Fresh chain.** The 32 packages in `realms/` deploy in waves with the deploy tool (stage, gate, waves, bootstrap,
read-only `check`), the same run that brought Sinopia to mainnet; the site follows with one profile file
(`deploy/chains/<chain>.json`).

<details>
<summary>Package paths</summary>

| Component | Path |
|---|---|
| Site | https://sinopia.land |
| gnoweb | https://gno.land |
| core | `gno.land/r/nym-sinopia000/sinopia/core` |
| mint | `gno.land/r/nym-sinopia000/sinopia/mint/v1` |
| market | `gno.land/r/nym-sinopia000/sinopia/market/v1` |
| reader | `gno.land/r/nym-sinopia000/sinopia/reader` |
| gallery | `gno.land/r/nym-sinopia000/sinopia/gallery` |
| assets (upload stores) | `gno.land/r/nym-sinopia000/sinopia/assets/v1` |
| upload engine | `gno.land/r/nym-sinopia000/sinopia/engines/upload` |
| engine interface | `gno.land/p/nym-sinopia000/sinopia/engine/v2` |
| SVG allowlist | `gno.land/p/nym-sinopia000/sinopia/safe/v2` |
| engine adapters | `gno.land/r/nym-sinopia000/sinopia/engines/<name>` |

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
