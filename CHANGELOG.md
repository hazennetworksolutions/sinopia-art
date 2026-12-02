# Changelog

Notable changes to Sinopia. Dates are UTC.

Sinopia was built in a private repository from 31 October 2026 and published as open source on 3 December 2026.
Everything under **Before the open-source release** summarises that private history, from the first commit to the
release day: the site went from 0.2.0 to 0.9.12 and the on-chain core from v1 to v4. Everything above it follows the
commits in this repository.

## Unreleased

Nothing yet.

## Site 0.9.13 (3 December 2026)

- README: the Çınar and Pafta GIFs start and end on full frames.
- The site deploy workflow now runs from this repository: a `v*` tag builds, checks and releases the site. The
  server, user and key come from repository secrets; nothing about the host is in the code.
- First release built and deployed from this repository.

## 3 December 2026: open-source release

- Repository published under the Apache License 2.0. The drand package keeps its own licence (see `NOTICE`).
- Snapshot of site 0.9.12 and the v4 core (`sinopia4`) running on the Onyx testnet (`onyx-1`).

---

## Before the open-source release

### At a glance

| Date | Stage |
|---|---|
| 31 Oct | First realms, acceptance run and end-to-end flow on Onyx (core v1); first audit fixed; live site 0.3.0 |
| 3 Nov | Pre-mainnet core (v2), then review fixes live (core v3, `sinopia3`); site 0.4.0 |
| 4 Nov | Showcase engines and uploaded collections (on chain or IPFS); site 0.5.0 to 0.6.1 |
| 7 Nov | Platform randomness beacon, drand provider prepared; site 0.6.2 |
| 10 to 12 Nov | Core v4 (`sinopia4`): safe/v2, engine/v2, engine access policies; ten new engines; first rehearsal steps |
| 13 Nov | Mint experience; site 0.7.0 |
| 17 to 19 Nov | Onyx upgrade to gno v1.8.0-rc.1: signing and gas tables updated |
| 21 to 25 Nov | Creating from the site, brand identity, reveal ceremony; site 0.7.1 to 0.8.12 |
| 25 Nov | Realm review of the v4 core; fixes merged |
| 27 Nov | v4 core deployed on Onyx; rehearsals R1 to R6 passed; admin moved to a 2-of-3 multisig |
| 28 to 29 Nov | Live site switched to v4 (R9); engines reviewed on chain by multisig after the timelock; site 0.9.0 to 0.9.5 |
| 1 Dec | Own domain, search metadata, security.txt; site 0.9.6 to 0.9.10 |
| 2 Dec | Shorter copy; every Sinopia engine becomes a signature engine; site 0.9.11 and 0.9.12 |

### Site 0.9.11 and 0.9.12 (2 December 2026)

- Shorter copy across the home, create, mint, studio and token pages.
- All of Sinopia's own engines are signature (closed) engines: their collections are released as Sinopia drops. Anyone
  can still preview every engine in the Studio, write and register their own engine, or upload their own artworks.
- Create and the Studio say so, and offer "Create a collection" only for engines the connected wallet may use.

### Site 0.9.6 to 0.9.10 (1 December 2026)

- The site moved to its own domain, `testnet.sinopia.land`. `sinopia.land` and `www` redirect to it, keeping the path.
- Search: sitemap, robots, a description and canonical link per page, Open Graph tags, structured data.
- `/.well-known/security.txt` (RFC 9116) and a contact address in the footer.
- Footer credit: "Built on gno.land".
- The platform's rehearsal collections are labelled as operator drops.

### Site 0.9.0 to 0.9.5: the v4 core goes live (28 to 29 November)

- Rehearsal R9: the live site switched from the v3 core to the v4 core; the v3 beacon instance was stopped.
- Home: each hero tile and engine card draws curated pieces from its engine.
- The launch step names its one transaction; sale and reveal settings wait until the sale is launched.
- Reveal reminders as a calendar file (.ics) or a browser notification.
- Explore skips drafts and invites creators while few collections exist; a profile can hide its drafts.
- Artwork comes first on phones; the Studio opens on a featured engine.
- On chain, after the admin timelock: thirteen engines marked reviewed and the test engine deprecated, in one 2-of-3
  multisig transaction.

### Core v4 on Onyx: rehearsals R1 to R6 (27 November)

- R1: first package wave deployed. R2: Genesis engine registered and claimed; bootstrap (fees, beacon, engine review,
  minter), then the admin handed over to a 2-of-3 multisig with a timelock on every admin operation.
- R3: squatting probes refused. R4: remaining package waves, including the engines and uploads.
- R5: end-to-end on chain: create, mint (Dutch auction, wallet caps, refunds), reveal, list, buy, stale-listing
  cleanup, ten-per-transaction mints, large reads, open and non-transferable collections, uploads on chain, and the
  engine access policies.
- R6: the creator's grace period and the beacon-only fallback badge, plus a multisig pause.
- Deployment and test scripts fixed along the way (gas table, resumable reveal, argument order, retries).

### Realm review of the v4 core (25 November)

- A sale with no mints can always be aborted.
- A trust note for the platform beacon and for operator drops, shown on the site (site 0.8.11).

### Site 0.7.1 to 0.8.13: creating from the site (21 to 28 November)

- Create generative collections from the site: engine, collection, launch, reveal.
- Brand identity, profile page, sending a token, share links, a reveal ceremony and a reveal reminder for creators.
- "Write an engine" guide with an SVG checker and a starter engine.
- Test collections hidden from the site; empty sales read "Ended · none minted".
- Home hero draws one engine per tile.
- Frontend dependencies updated (Next.js 16.4.6).

### Gno v1.8.0-rc.1 (17 to 19 November)

- Onyx upgraded to gno v1.8.0-rc.1, which refuses transactions from older clients: signing moved to the v1.8.0-rc.1
  client.
- Gas tables re-measured with headroom; deployment reads retry through network blips. Behaviour unchanged; the full
  regression suite passed.

### Site 0.7.0: mint experience (13 November)

- Wallet guide, cost breakdown, transaction progress, success panel and a mint-day view.
- Reveal copy that knows about uploaded collections; fixed-price panel.

### Core v4 and ten engines (10 to 12 November)

- Core v4 (`sinopia4`) with safe/v2 and engine/v2: reserved fingerprints, media engines, open collections.
- Engine access policies (closed, licensed, open), author-signed engine registration and refusal of duplicate params.
- Final core round: first-owner records, non-transferable collections and engine gates.
- Ten engines on engine/v2: Kilim · Niyet, Giornate II, Rubrica v2, Strata · Derin Zaman, Cantiere · Kasaba Dili, Sima,
  Çınar (a living engine whose tree grows with its token), Katman, Pafta (256 sheets that form one map) and Ebru.
- Rehearsal R0 (plan, gate, dry run, keys) passed; R1 waited for the testnet's package approver.

### Randomness beacon: site 0.6.2 (7 November)

- Platform beacon service: automatic commit, reveal and finalize for each collection, with a backup of its key store.
- Minting waits for the beacon; the creation wizard delays the first phase accordingly.
- A drand round provider, a dry-run keeper and an unmodified copy of `p/drand/v0`, kept for a later switch.

### Uploaded collections: site 0.5.0 to 0.6.1 (4 November)

- Uploaded collections: artworks stored on chain or on IPFS, with a storage badge on every piece.
- Upload review fixes: bounded reads, batches priced by content size, IPFS checks before the sale.
- Five showcase engines and local rendering that takes engine params into account.
- Explore lists live sales first, newest first; closed sales read "Sale ended".

### Core v2 and v3: pre-mainnet core (3 November)

- Core v2: packed storage, an engine-author fee and pluggable randomness (a committed beacon or a provider realm).
- Core v3 (`sinopia3`): review fixes deployed on Onyx; it served the live site until 28 November. Site 0.4.0.

### Core v1: first version (31 October to 1 November)

- Realms, frontend and chain configuration; an acceptance run on the Onyx testnet.
- First end-to-end flow live on Onyx, and the site deploy pipeline.
- First audit: wallet and transaction layer hardened, all medium and low findings fixed and redeployed.
- Live site 0.3.0 to 0.3.3; instant art for the genesis engine, checked against the chain's render.
- Higher deposit caps for approve, list and buy after wallet testing.
