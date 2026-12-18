# Changelog

Notable changes to Sinopia. Dates are UTC.

Sinopia was built in a private repository from 31 October 2026 and published as open source on 3 December 2026.
Everything under **Before the open-source release** summarises that private history, from the first commit to the
release day: the site went from 0.2.0 to 0.9.12 and the on-chain core from v1 to v4. Everything above it follows the
commits in this repository.

## Unreleased

### Tests

- The Gno suite runs on gno v1.9.0, the version Gno.land mainnet runs since block 2,300,801. 70 gas goldens moved by
  10 to 74,010 gas (at most 0.08%), from v1.9.0's gas accounting; no other expectation changed.
- `p/safe/v1`, `p/safe/v2`, `p/art/pafta/v1` and `spike/upload/store` stay byte for byte as deployed and are tested on
  gno v1.8.1 in their own CI group: gno v1.9.0 runs deployed code as it is and applies its new naming rules (a
  builtin name or `cur` as an identifier) to new packages. The mutation tests stay on v1.8.1 for the same reason.

### Docs

- README: mainnet first. The top links open the new demo video (recorded on mainnet), the gnoweb gallery and a token to
  verify from chain; the facts, collections, "Try it" steps, key transactions, admin multisig, engine table (the 12
  mainnet engines under their plain names), package paths and roadmap now describe `gnoland-1`. A new note on the
  tokens: every collection is a GRC721 with the creator's royalty inside the token (grc721 royalty extension). The
  rehearsals before mainnet stay in their own section.
- README: the judges' table links the 30-second no-wallet check; current test counts (1,232 frontend tests in 74
  files, the Gno suite on gno v1.9.0); 11 generative engines on mainnet; the 16–17 Dec items in "What's new"; Verify
  names the node that answered when it falls back.
- README: uploaded collections up front. The artist picks the storage for each file (on chain or IPFS, or both in
  one collection), with the sha256 check and the storage badge; a new "Artist storage" row in "At a glance"; rehearsal
  R5 names its mixed collection.
- README: the roadmap moves up and opens: January to June 2027 month by month (artist collaborations, curated
  seasons, verifiable prints, Çınar's spring drop, market offers, Engine SDK v2), payments in more tokens when IBC goes
  live on Gno.land mainnet, plans for other projects, monthly rhythm and usage targets; a new infrastructure section.
- README roadmap: a shared commit–reveal and seed package (February), an on-chain verification package for realms
  (April), a "living engines" kit in Engine SDK v2 (June) and an optional vault mode in the next core.
- README: the Ebru reveal (18 Dec 2026): Final 2/2, 26 sheets and their rarities, both reveal transactions, a link to
  verify a token; the "Try it" mint step points to the live drop.
- Docs: `docs/architecture.md` and `docs/engines/README.md` give the mainnet paths first (`nym-sinopia000`), the
  Onyx testnet paths after them.

## Site 0.9.31 (18 December 2026)

- Share cards: the build writes `/s/<cid>/<tid>/` for every token of a Final collection, a page whose X / Open Graph
  preview is the token's own artwork (`core.TokenURI`, 1200x630 `card.png`) and title with its rarity, and which
  sends the visitor on to the token page. "Share on X" and "Copy link" use it once a HEAD request finds it, and the
  token URL otherwise. The share text no longer names a second site, so the post's preview is Sinopia's.
- Rarity in colour: the collection gallery and the token's trait table show an engine's rarity tier in its own
  colour (Common grey, Uncommon gold, Rare red, Legendary and Mythic in bold), from the theme's colours, so both
  themes read.

## Site 0.9.30 (17 December 2026)

- Verify keeps working when the node it reads from is down: a read pinned to one node (the "independent node" of
  Recompute from chain and Verify assignment) now falls back to the profile's other nodes, and the panel names the
  node that answered. Every other read already walked the profile's nodes in order.
- After a failover the site stays on the node that answered for two minutes before trying the first one again, so a
  node that is down does not slow a read every half minute.
- Tests: a node made unreachable in a fake fetch, for reads, pinned reads, the head height, the block-time
  measurement and the indexer.

## Site 0.9.29 (17 December 2026)

- New page "Try without a wallet" at /try/: pick an engine, draw a random seed, and the page shows its own copy's
  drawing next to a Gno.land node's `core.RenderWith` for the same seed, with both sha256 hashes and the verdict
  (byte-identical, or an honest note if they ever differ) and a link to run the query yourself. Only engines whose
  bundled copy matches the fingerprint recorded on chain are used; the chain is asked only when the visitor presses
  the button. Linked from the home page and the top of the README.

## Site 0.9.28 (16 December 2026)

- Mint page: the edition as a wall. Every minted token is a sealed card, every sheet still for sale a red underdrawing,
  until the reveal turns them over.
- Mint page: "What the engine draws", sample artworks from the drop's engine with the collection's parameters, drawn in
  the browser from fixed sample seeds and labelled as samples; the drop's own artworks are decided at the reveal.
- Countdowns and time estimates use the block time measured from the chain (two block headers, refreshed every 10
  minutes) instead of a fixed average; on mainnet the average had drifted from ≈ 3.5 s to ≈ 3.9 s per block.
- On small screens the mint box comes first.

## Site 0.9.27 (15 December 2026)

- Uploaded artworks are shown whole in their frame. A wide or tall upload was cropped to the square frame; engine
  art still fills the frame as before.

## Site 0.9.26 (15 December 2026)

- robots.txt is written by a route with the conventional `User-agent` spelling. 0.9.25's generated file spelled it
  `User-Agent`, so the release check rolled that release back on both sites; 0.9.26 ships the same search changes.

## Site 0.9.25 (15 December 2026)

- Search: each site names its own origin. sinopia.land (mainnet) carries its own canonical links, Open Graph URLs,
  sitemap and robots.txt; testnet.sinopia.land stays reachable and leaves search results to the mainnet site
  (`noindex`, empty sitemap). Chain profiles gain `siteUrl` and `searchIndex`; robots.txt is generated per build.
- `security.txt` lists both sites as canonical locations.

## Site 0.9.24 (15 December 2026)

- Mainnet: collection 1, **Ebru · Mainnet Edition**, is marked as a Sinopia drop. It has 64 sheets of marbled paper:
  free to mint, up to two per wallet, revealed with the mainnet beacon after the sale.

## Site 0.9.23 (15 December 2026)

- Deploy: the unit tests clear the chain id as well as the profile, so the mainnet leg runs them with the same
  pinned profiles as the testnet leg.

## Site 0.9.22 (15 December 2026)

### Mainnet

- Sinopia is live on Gno.land mainnet (`gnoland-1`) under `gno.land/r/nym-sinopia000/sinopia/`: the core, mint,
  market, reader and gallery realms and all 12 engines, each registered and claimed by its author. The core is run by a
  2-of-3 admin multisig, and its randomness beacon is live.
- sinopia.land now serves the mainnet site; testnet.sinopia.land keeps serving Onyx. `deploy/site/mainnet.live` turns on
  the mainnet deploy.
- Deploy: one tag deploys two sites, testnet.sinopia.land (Onyx) and sinopia.land (Gno.land mainnet); the mainnet
  site turns on with `deploy/site/mainnet.live`. The release script takes the site as an optional argument (testnet by
  default).
- `deploy/chains/gnoland-1.json`: the Gno.land mainnet profile, namespace `nym-sinopia000`. Every engine ships its latest
  version under its plain name (Kilim, Strata, Rubrica, Cantiere, Giornate, Sima, Ebru, Cinar, Pafta, Katman, Genesis,
  Upload).
- Frontend: profile `engineAliases` maps a plain engine name to this site's bundled copy and applies the same in-art
  edits as the mainnet engine, byte for byte; a test checks each aliased copy against the mainnet fingerprint.
- Test: the render-budget sample test gets a 30 s timeout for slower machines.

### CI

- Gno tests and mutation tests run on gno v1.8.1, the version Gno.land mainnet runs (was v1.8.0). All 61 package
  directories pass on v1.8.1, gas goldens unchanged.

### Docs

- `docs/seed-format.md`: commitments, mint entropy, salt and token seed byte for byte, with a worked example read from
  the chain (collection 11, token 1; every value checked on 10 Dec 2026).
- README: wallet-only payments for Mint and Buy, the listing deposit return, and how a fresh chain is deployed.
- README and `docs/architecture.md` brought in line with the current state: 15 collections and 118 tokens on chain (height
  1,743,433), Ebru · First Edition's 4 reserved sheets, drand planned for upcoming drops, a link to the seed format.

## Site 0.9.21 (11 December 2026)

- Wallet messages name Adena itself instead of "the Adena window", so they read right whether Adena opens a popup or
  its side panel (the default since Adena 1.24.0).

## Site 0.9.20 (10 December 2026)

### Changed

- Token pages ask for the art as soon as they open: our engines are all SVG engines, so the page no longer waits for the
  engine record first. While the art loads, the frame says "Drawing the artwork from on-chain inputs…".

### Tests

- Mutation testing: `scripts/mutants.py` breaks each of 51 security checks once (commit–reveal, salt and seed, fee,
  royalty and engine-fee split, mint and market checks, listing deposit, admin timelock and pause budget, SVG
  allowlist) and requires a failing Gno test for every break; 51/51 are caught on gno v1.8.0. It runs in CI
  (`.github/workflows/mutants.yml`) on every change to `realms/` and weekly.
- `r/core/zz_rejects_test.gno`: the calls core rejects, with their exact messages, in one file; a beacon reveal from
  another address holding the right secret, and white-box tests for two guards no public call path reaches.
- `scripts/gno-test.sh`: `SKIP_LINT=1` runs the tests only.

### CI

- The Gno test workflow also runs daily, so its badge always reflects the current `main`.

### Docs

- README: "How Sinopia drops work" (the drop flow, the showcase reserve, the admin multisig and its members, what comes
  next), "What the chain rejects", mutation testing, and the Security section after the tests. Gno test counts: 109
  test files and 157 filetests, including 5 spike prototypes.

## Site 0.9.19 (9 December 2026)

### Fixed

- Countdowns, calendar files and "opens in" times on `onyx-1` use 3.82 s per block, measured over the last 10,000
  blocks (it was 3.54 s), so the Ebru · First Edition countdown now points at 15:00 UTC.

## Site 0.9.18 (9 December 2026)

### Added

- Collection 15, **Ebru · First Edition**, carries the "Sinopia drop" label: 64 sheets of marbled paper on the Ebru
  engine, free mint, up to three per wallet, sale from height 1,759,450 to 1,826,910 (10 Dec 15:00 UTC to 13 Dec
  15:00 UTC). Created at height 1,735,935 (`GpYuSjCMQfDUrdd2JXU9wHt+gsQmaOtObhAJe3kSCWY=`), launched at 1,735,937
  (`j8thSml0nM/P+g1hjTUvEdNxebgl0j0kllAm6+ZrtWg=`); tokens 1–4 reserved for the showcase at 1,735,947
  (`9nVQUfMc/Fk1G6ULB9qmf0XBHi8WsiuPIImMb10Hd4g=`).

### Docs

- README: the live drop under the top links and in the list of collections.

## Site 0.9.17 (8 December 2026)

### Changed

- Explore and the home page show the engine studies (collections 3, 4, 6, 9, 11 and 12) by default. Only the rehearsal
  runs (1, 2, 5, 7, 8, 10) and a tester's Genesis runs (13, 14) sit behind "Show platform test collections"; every page
  stays open by link.

### Docs

- README opens with three links: the demo video, a token in the no-wallet gallery and the same token's Recompute from
  chain. A short "For judges" table and the list of collections on chain follow; the longer evidence moved below as
  "Evidence per criterion". Test counts updated to 1,206 tests in 69 files.
- README links the demo video (2:30): https://www.youtube.com/watch?v=8LlzK7kUR9s.

## Site 0.9.16 (5 December 2026)

### Added

- Short Studio links: `/studio/?engine=giornatev2` opens a platform engine by its short name, and picking an engine in
  the Studio writes the short form to the address bar. Full engine ids still work, and engines outside the platform
  namespace keep their full id.

### Changed

- README: the Team section names the networks Hazen Network Solutions validates (Gno.land and AtomOne mainnet) and links its website.

## Site 0.9.15 (3 December 2026)

### Added

- Free mints: a sale phase priced 0 can be minted from the site. The price reads "Free", the cost box drops the fee
  split, and the Mint message sends nothing (the realm already accepted a floor price of 0). Market prices still start
  at 1 ugnot.
- Render budget in the SVG sanitizer: art is refused (and shown as the neutral placeholder) when `<use>` copies would
  draw more than 20,000 shapes, nest deeper than 8 levels or form a cycle, or when filters ask for a region beyond 3×
  the shape, more than 10 turbulence octaves or more than 64 primitives. Tests include a 2^30-shape `<use>` chain in
  under 2 KB and every platform engine's samples, which stay far below the limits.
- The upload wizard applies the same rule to on-chain SVGs (it already did for IPFS), so a file the site would never
  show is refused before upload.

### Changed

- README: a shorter Security section with the number of review passes and what they found; the 3 Dec review pass
  (Claude Mythos 5.2) added. Roadmap: the next core release carries the on-chain SVG expansion check and that
  pass's Low and Info items.
- README: shorter prose throughout; every number, table, link and command kept; "What's new" in date order.

## Site 0.9.14 (3 December 2026)

### Added

- CI for the realms (`.github/workflows/gno.yml`): `gno lint` + `gno test` on every package directory under `realms/`
  against gno v1.8.0, split into six parallel package groups. Runs on pushes to `main` and pull requests that touch
  `realms/`, `scripts/gno-test.sh` or the workflow, and on demand. README shows its status badge.
- CHANGELOG: a table of on-chain references (height and tx hash) for the v4 milestones.

### Changed

- README and docs lead with what Sinopia does: "Not checked yet" became a Roadmap (drand provider, external audit, more
  engines and artists, mainnet); the fairness section explains the commit–reveal timing rules and keeps one plain
  sentence on who runs the beacon; the engine docs lost their internal labels.
- The site calls the platform's own collections "Sinopia drop", and the badge explainers say in one sentence that the
  beacon is run by Sinopia.
- Collections 13 and 14 (wallet tests of the create flow) join the hidden test list, so Explore, the live drop and
  "Recently revealed" show only real sales; their pages stay reachable by link.
- Home page copy matches the engine policy: collect art from our signature engines, or launch from your own
  artworks or an engine you write. The "Open engines" principle now reads "Anyone can publish an engine".

### Fixed

- Realm docs: `realms/README.md` opens with the live v4 core (`sinopia4`) and marks the sinopia3 sections as history;
  internal labels and links to files outside this repository were replaced with plain descriptions; the Giornate notes
  lost their internal to-do section.
- README: test counts updated to the measured 1,193 frontend tests in 68 files.
- The site queries the public Onyx indexer first. Our own indexer sends no CORS header to browsers, so every page
  logged a blocked request before falling back; it stays as the second endpoint.

## Site 0.9.13 (3 December 2026)

### Changed

- Development now happens directly in this public repository. Every change to the realms, the site, the docs and the
  deploy workflow is a normal commit here, recorded in this file.
- The site deploy workflow moved into this repository (`.github/workflows/deploy.yml`). A `v*` tag checks that the tag
  matches `package.json`, installs, lints, typechecks, tests and builds the site, runs the build gates, confirms that the
  release script on the server matches the copy in this repository, uploads the build, switches the release atomically,
  verifies it and rolls back on failure, then checks the live site through the CDN. The server, user and key come from
  repository secrets; nothing about the host is in the code.
- README: the Çınar and Pafta GIFs start and end on full frames.

### Added

- First release built and deployed from this repository.

## 3 December 2026: open-source release

- Repository published under the Apache License 2.0. The drand package keeps its own licence (see `NOTICE`).
- Snapshot of site 0.9.12 and the v4 core (`sinopia4`) running on the Onyx testnet (`onyx-1`).

---

## Before the open-source release

### At a glance

| Date | Stage |
|---|---|
| 31 Oct | First realms, acceptance run and end-to-end flow on Onyx (core v1); first audit fixed; live site 0.2.0 and 0.3.0 |
| 1 Nov | Wallet testing fixes and instant art for the genesis engine; site 0.3.1 to 0.3.3 |
| 3 Nov | Pre-mainnet core (v2): packed storage, engine-author fee, pluggable randomness; review fixes live as core v3 (`sinopia3`); site 0.4.0 |
| 4 Nov | Five showcase engines and uploaded collections (on chain or IPFS); site 0.5.0 to 0.6.1 |
| 7 Nov | Platform randomness beacon service; drand provider prepared, not active; site 0.6.2 |
| 10 to 12 Nov | Core v4 (`sinopia4`) in code: safe/v2, engine/v2, engine access policies, ten new engines, final core round; rehearsal R0 |
| 13 Nov | Mint experience; site 0.7.0 |
| 17 to 19 Nov | Onyx upgraded to gno v1.8.0-rc.1: signing and gas tables updated |
| 21 to 25 Nov | Creating from the site, brand identity, profile, reveal ceremony, engine guide; site 0.7.1 to 0.8.12 |
| 25 Nov | Realm review of the v4 core; fixes merged |
| 27 Nov | v4 core deployed on Onyx; rehearsals R1 to R6 passed; admin moved to a 2-of-3 multisig with a timelock |
| 28 to 29 Nov | Live site switched to v4 (R9); engines reviewed on chain by the multisig after the timelock; site 0.8.13 to 0.9.5 |
| 1 Dec | Own domain, search metadata, security.txt; site 0.9.6 to 0.9.10 |
| 2 Dec | Shorter copy; every Sinopia engine becomes a signature engine; site 0.9.11 and 0.9.12 |

### On-chain references

Every milestone below is a transaction on the Onyx testnet (`onyx-1`). Anyone can check it: fetch the block from a public
RPC (`https://rpc.onyx.testnets.gno.land/block?height=<height>`); the transaction hash is the base64 sha256 of the tx
bytes in that block.

| Date (UTC) | Milestone | Height | Tx hash |
|---|---|---|---|
| 27 Nov | v4 core package added (rehearsal R1) | 1449962 | `keRsv7iNpQxixTv3AakTnAx1byNw/zzjQZ0VSptIzyA=` |
| 27 Nov | Genesis engine claimed by its author (R2) | 1449992 | `pmcQ5hE7zuIpKcbHhdyRrLIuHpuVG31D2ZwNUXRlyus=` |
| 27 Nov | Admin accepted by the 2-of-3 multisig, minter added in the same tx (R2) | 1450180 | `3f2+Zl9+zETTWGdPQF+1C8WkioabGUKg+T0NdRiN2Mw=` |
| 27 Nov | Multisig pause of creation and a timelocked proposal (R6) | 1451247 | `NiiNWiIhpU5ToHWa1qbsAXg7KYvIQDC+6aGOGEXF33Q=` |
| 29 Nov | After the timelock: thirteen engines reviewed, the copy engine deprecated (one multisig tx) | 1508131 | `7P+T+l++x5OPoycR/danuDTF2ZQ9bRVz3HRzwG0cASc=` |
| 2 Dec | Genesis set to closed by its author | 1578775 | `PZDGzJ+5ggo6a5jqVPuEHPZrm+YyJ9NJYAkv/o4ft70=` |
| 2 Dec | Katman set to closed by its author | 1578776 | `vp1yRvFV9pbWXHbrJZthMpyPyL/EwCVn7AXP8wmagvA=` |

### Signature engines: all platform engines closed (2 December 2026)

#### Changed

- Every engine Sinopia publishes is now a closed, signature engine: only its author creates collections with it, and
  those collections are released as Sinopia drops. Genesis and Katman, the last two open platform engines, were set to
  closed on chain by the engine author. An engine's access policy belongs to its author, so this change needs no admin
  operation and no timelock.
- What stays open to everyone: previewing every engine in the Studio, writing and registering your own engine, and
  uploading your own artworks (the Upload engine stays open).
- The v4 deploy profile records Genesis and Katman as closed, so a fresh deployment starts in the same state.

### Site 0.9.11 and 0.9.12 (2 December 2026)

#### Changed

- 0.9.11: shorter copy across the home, create, mint, Studio and token pages: 61 texts in 29 files were shortened or
  removed. The home page now opens with one sentence: launch a collection from a generative engine or your own
  artworks, and check every piece against the chain.
- 0.9.12: Create explains that Sinopia's engines are signature engines and links to the engine list and to the "Write
  an engine" guide instead of offering a generative collection on them.
- 0.9.12: the Studio's heading is "Engines", and "Create a collection with this engine" appears only for engines the
  connected wallet may use under the engine's access policy.

### Site 0.9.6 to 0.9.10: own domain, search and security.txt (1 December 2026)

#### Added

- 0.9.7: a "Built on gno.land" credit in the footer.
- 0.9.9: search metadata: a sitemap, `robots.txt`, a description and a canonical link per page, Open Graph tags and
  structured data (JSON-LD).
- 0.9.10: `/.well-known/security.txt` (RFC 9116) with a security contact, and a contact address in the footer.

#### Changed

- 0.9.6: the twelve collections the v4 rehearsals created are labelled as operator drops, so visitors can tell the
  platform's own sales from creators' sales.
- The site moved to its own domain. `testnet.sinopia.land` is the canonical address until mainnet; `sinopia.land`,
  `www.sinopia.land` and the previous address redirect to it with a permanent redirect that keeps the path and the
  query.
- 0.9.8: canonical links, share links and the deploy check use the new address.

### Site 0.9.5 (29 November 2026)

#### Changed

- Artwork comes first on phones; text follows it.
- Reveal copy describes what actually happens for each kind of collection.
- The home page shows six engine cards with a "Show all" link.
- The Studio opens on a featured engine instead of an empty choice.
- Explore invites creators while only a few collections exist.
- The create wizard lists its steps only after you choose the kind of collection.

### Admin: 2-of-3 multisig with a timelock (27 to 29 November 2026)

#### Added

- On 27 November, while the v4 core had no collection yet, the deployer configured it in bootstrap mode (fees, the
  beacon, the first engine review, the minter) and then proposed the admin transfer. Admin operations apply without a
  timelock only in this bootstrap window.
- A 2-of-3 multisig accepted the admin role and executed the minter operation in one transaction. From then on every
  admin operation needs two of three signatures and, now that collections exist, waits 48,800 blocks between proposal
  and execution, so any change is public for about two days before it can apply.
- The multisig proposed two batches: reviewing thirteen engines (Kilim, Giornate, Upload, Kilim · Niyet, Strata · Derin
  Zaman, Rubrica v2, Cantiere · Kasaba Dili, Giornate II, Sima, Ebru, Çınar, Pafta, Katman) and deprecating the copy
  engine registered during the squatting rehearsal.
- On 29 November, after the timelock, one multisig transaction executed all fourteen operations: thirteen engines are
  marked reviewed, the copy engine is deprecated and no operation is pending.
- The multisig also proved the pause path (see R6): a pause uses its whole budget at once and cannot be renewed.

### Site 0.8.13 to 0.9.4: the v4 core goes live (28 November 2026)

#### Added

- 0.8.13: the home hero draws one engine per tile, and the engines section shows cards with samples.
- 0.9.1: the home hero and engine cards show curated pieces from each engine.
- 0.9.3: reveal reminders as a calendar file (.ics) or a browser notification.

#### Changed

- 0.9.0: the live site reads the v4 core (`sinopia4`) instead of v3; the network label reads "Onyx testnet" (rehearsal
  R9).
- 0.9.2: the launch step names the one transaction it sends, and "Sale & reveal" stays inactive until the sale is
  launched.
- 0.9.4: reminders are a calendar file or a browser notification only; the third-party calendar link added in 0.9.3
  was removed.
- 0.9.4: Explore skips draft collections, and a profile can hide its own drafts.

### Rehearsals R7 to R9 and the switch of the live site (27 to 28 November 2026)

#### Changed

- R7 (optional, drand-backed sale) was skipped on purpose: the drand provider stays prepared but inactive (see the drand
  entry of 7 November).
- R8: a local build of the site pointed at the v4 core. Explore, collection, token, mint, Studio, create and profile
  pages read the new core without problems, and token art matched the core's `TokenURI` byte for byte. The
  wallet-signed checks moved to the live site after the switch.
- R9 (28 November): the live site switched to the v4 core (site 0.9.0). A v4 instance of the beacon service started on
  our server, and the v3 instance was stopped once the site no longer read the v3 core. The v3 collections stay readable
  through gnoweb and in wallets.

### Core v4 live on Onyx: rehearsals R1 to R6 (27 November 2026)

Each rehearsal ran on the Onyx testnet against the deployed v4 packages and was checked against the expected result.

#### Added

- R1: first package wave deployed (engine/v2, the Genesis art, core, the Genesis adapter, mint, market, reader,
  gallery). The core package used 176.2M gas to add. A first attempt on 10 November had stopped safely: the tool's
  pre-flight probe found that the testnet's package approver was not enabling new packages, so nothing was sent.
- R2: Genesis registered and claimed by its author; bootstrap configuration; admin handed to the 2-of-3 multisig (see
  the multisig entry).
- R3: squatting probes. Registering the Genesis art under another key was refused on chain because its fingerprint is
  reserved for its author. A third-party author who reserved a fingerprint first (commit–reveal) replaced a squatter's
  plain copy; the copy became superseded and cannot open collections. The copy's deprecation went through the
  multisig and its timelock.
- R4: the remaining waves: the engines and the upload packages. Fourteen engines registered, claimed and verified
  (author, fingerprint, claim, `VerifyEngine`). The heaviest registration was Kilim at 323.8M gas. The drand wave was
  left out.
- R5: end to end on chain, twelve collections:
  - create, a Dutch-auction mint, the wallet cap, refund of an overpayment, and the transfer lock until reveal;
  - reveal refused before the sale closed, then the creator's and the beacon's reveal: Final with a 2/2 badge and
    `VerifyProvenance` true;
  - approve, list, a wrong-price and a missing-deposit probe refused, buy: the seller, the royalty payees and the
    treasury received their exact shares to the ugnot;
  - a stale listing refused and cleaned up; update price, cancel and burn; the first owner record kept after a burn;
  - fifty tokens minted ten per transaction (25.3M to 31.4M gas per `Mint(10)`), and large reads of up to fifty cards;
  - open collections (no creator reserve) and non-transferable collections (no royalty, no transfer, approval or
    listing; burn allowed);
  - an uploaded collection mixing on-chain SVG, a 256 KiB PNG stored in one call (33.2M gas, 27.8 GNOT storage
    deposit) and IPFS, every token's image bytes equal to the local files;
  - engine access policies: open engines accept anyone, closed engines refuse other creators with a clear message;
  - collections on Kilim · Niyet, Giornate II, Sima, Çınar and Ebru: every token's `TokenURI` bytes and traits equal
    to the site's TypeScript twin of the engine.
- R6: the creator's grace period and the fallback badge: a silent creator was refused once their window ended, the
  beacon revealed alone and the collection became Final with the beacon-only badge. A multisig pause of creation was
  checked (paused creation refused, non-admin pause refused, renewal refused) and lifted.

#### Fixed

- Deployment and test scripts: gas limits raised where v1.8 measured higher, a resumable reveal step, the v4 argument
  order for approve and transfer, free mints without a zero send, retries when two signers locked the key store at
  once, and the admin transfer read back only after it is accepted.

### Realm review of the v4 core: site 0.8.11 and 0.8.12 (25 November 2026)

A review of the v4 realms found no critical or high issue and no risk to funds.

#### Fixed

- A sale with no mints can always be aborted: randomness requests, provider fulfilment and beacon reveals refuse a sale
  that minted nothing, and a creator's reveal no longer finalizes one, so only the creator ends it. Regression tests
  cover the provider and beacon paths. Two engines' gas goldens grew by 3,050 because the core's code grew.

#### Added

- 0.8.11: a trust note. The 2/2 and beacon-only badge texts say the beacon is run by the Sinopia operator; the gallery's
  fairness line says when a fair badge relies on the beacon operator; showcase and test collections carry an operator
  drop label; the home page and the README describe the trust model.
- 0.8.12: a "Write an engine" guide in the Studio: the engine/v2 interface, the rules core checks, gas budgets and the
  publish steps, plus an SVG checker that tests a pasted render against the chain's SVG allowlist in the browser. A
  starter engine, Orbits, passes the conformance and registration tests; it is not deployed.

### Site 0.8.9 and 0.8.10 (24 November 2026)

#### Added

- 0.8.9: reveal reminders in your calendar. After a mint, "Add the reveal to my calendar" downloads a one-event .ics
  file from the sale's end to the latest reveal. The creator's panel offers the creator's own reveal window with an
  alert before it closes. The file is built in the browser and nothing is sent.
- 0.8.10: a reveal ceremony. Before Final, each token on the mint page shows as a red-ochre underdrawing of the panel;
  when Final lands the tiles turn over one after another. The visitor's own tokens come first with a "yours" label, and
  "Replay the reveal" runs it again.

### Site 0.8.1 to 0.8.8 (23 November 2026)

#### Added

- 0.8.1: a creator reveal reminder. While the connected wallet has a collection waiting for its creator's reveal or
  Finalize, a strip on every page shows the time left in the creator's turn. The collection page gives the creator a
  reveal panel (window, countdown, secret file, Reveal and Finalize), and the create wizard's last step uses the same
  panel. New core read: collections by creator. It answers the first real wizard sale (22 November, signed in the
  wallet on the v1.8 testnet): its creator had no reminder to reveal, and the beacon-only fallback finalized it as
  designed.
- The first full 2/2 reveal from the site on the live chain worked on 23 November: a test sale opened in the wizard,
  the creator revealed from the new panel and the beacon followed.
- 0.8.3: "Send to another address" on the token page. The pre-flight refuses a malformed or own address, any Sinopia
  realm address (a token sent there could never move again), a non-owner, a non-transferable collection and a
  collection that is not Final yet. The owner's live listing is cancelled in the same transaction so it never goes
  stale.
- 0.8.4: the Sinopia brand identity: the mark (a gold lunette over the red sinopia contour), a hand-drawn lowercase
  wordmark, favicons, app icons, a web manifest, a social card image and brand colour tokens.
- 0.8.6: a profile page with the connected wallet's collections (state, minted count, the next reveal action) and its
  tokens grouped by collection. With no owner index on chain, it checks balances per collection and reads cards only
  where the wallet holds tokens, stopping once the balance is found.
- 0.8.7: when nothing is minting or scheduled, the home page shows the four most recently revealed collections instead
  of an empty box.
- 0.8.8: "Share on X" and "Copy link" on token and collection pages. Nothing is posted until the visitor posts it.

#### Changed

- 0.8.2: the home hero never opens on empty tiles. The first frame uses nine seeds drawn at build time by the site's
  byte-identical copy of the Genesis engine; the chain's answers replace them as they arrive, and only then does the
  caption say a Gno.land node computed them.
- 0.8.5: a simpler launch step: price, sale length (1 hour to 7 days) and a one-line summary. Phases, allowlists, Dutch
  auctions, wallet caps, start time and reveal window sit under "Customize the sale".

#### Fixed

- Deploys: the release script now waits for every CSP hash after the web server reloads. Before, a hash shared with
  the previous release let the check run too early and roll back a good deploy.

### Site 0.7.1 and 0.8.0: creating from the site (21 November 2026)

#### Added

- 0.8.0: generative collections from the site. Choose a registered engine and its params with chain-rendered samples,
  set name, symbol, royalty and supply, create in one transaction, then add the sale and launch, and reveal. Generative
  sales default to about two hours. "Create a collection with this engine" in the Studio opens the wizard with the
  engine and params filled in.
- 0.8.0: the transaction allowlist accepts any engine for creation, and only the upload engine may carry a store
  parameter.

#### Changed

- 0.7.1: platform test collections sit behind a toggle in Explore; the live drop never lands on a stuck test sale; a
  sale that ended with no mints reads "Ended · none minted" and sorts last; a token that never moved says it stayed
  with its first owner; the disabled offer button is gone.
- 0.7.1: frontend dependencies updated to Next.js 16.4.6 (`npm audit` clean).

### Gno v1.8.0-rc.1 (17 to 19 November 2026)

#### Changed

- Onyx upgraded to gno v1.8.0-rc.1, which refuses transactions signed by older clients. All signing, including the
  beacon service, moved to the v1.8.0-rc.1 client.
- The full realm regression ran again on v1.8.0-rc.1: 59 directories, the only differences were gas goldens (−4.5 % to
  +23.6 %, the largest Çınar's registration from 84M to 101M). 124 values were updated and behaviour is unchanged.
- Deploy gas and deposit limits for the first v4 wave re-set with headroom for v1.8.
- Deploy reads retry through network blips, and the wait for package enabling is up to two hours.

#### Added

- 18 November: the five showcase sales on the v3 core closed and were revealed 2/2 (creator first, then the beacon
  service).

### Site 0.7.0: mint experience (13 November 2026)

#### Added

- A wallet guide, a cost breakdown before signing, transaction progress, a success panel and a mint-day view.
- A fixed-price panel, and reveal copy that knows about uploaded collections.

#### Fixed

- The success panel stays after a mint that sells the collection out.

### Core v4 final round (12 November 2026)

#### Added

- First owner: core records who first received each token (run-length per token bucket) and passes it to engines.
- Non-transferable collections: no transfer and no approval, the market refuses listings, burning is allowed and the
  royalty is 0. The site shows a "Non-transferable" badge and the create wizard offers the option.
- Optional engine gates: an engine can check the creator at creation and the launch mode at launch, and receives the
  collection salt. Pafta refuses open mode; Katman checks the recorded creator.

#### Changed

- The engine interface and every reserved fingerprint stay unchanged.
- A review of this round found only informational notes; comments and API notes were corrected, and the
  e2e refusal probes now check the reason of each refusal, not only that it failed.

### Engine access policies and ten new engines (11 November 2026)

#### Added

- Engine access policies: closed (only the author creates), licensed (the author grants and revokes licences per
  wallet) and open. The policy is checked only when a collection is created, so existing collections are never
  affected. New engines start closed. New reads explain the policy and why a creation would be refused.
- A second collection with the same engine and the same params is refused.
- Ten engines on engine/v2, each with a Gno art package, an adapter and a byte-identical TypeScript twin checked
  against golden vectors:
  - Kilim · Niyet, Giornate II, Rubrica v2, Strata · Derin Zaman and Cantiere · Kasaba Dili: second versions of the
    showcase engines; four of them draw the token id into the piece;
  - Sima, Ebru;
  - Çınar: a living engine whose tree grows with its token on chain;
  - Katman: an open layered-portrait tool that builds tokens from a creator's sealed kit;
  - Pafta: 256 sheets that together form one map; it needs a beacon reveal and a supply of 256.
- The ten fingerprints are reserved in core's source, and the adapters are in the static list of addresses that can
  never be payees.
- The site shows each engine's policy, gives authors a licence panel and checks access before creating. The full
  regression and 1,086 frontend tests passed.

### Core v4 and engine/v2 (10 November 2026)

The v4 core (`sinopia4`) was written as the core intended for mainnet. The plan was testnet first: build it, review it,
rehearse it on Onyx, and only then move the live site.

#### Added

- safe/v2: a single-pass SVG scanner, about 3.3k gas per byte instead of about 30k, plus checks for raster media.
- engine/v2 and types/v2: engines can declare media, per-collection trait names and a launch check.
- Fingerprint protection: the platform engines' fingerprints are reserved in core's source; other authors can reserve
  a fingerprint with commit–reveal before publishing; an unclaimed registration stops blocking after a hold period; the
  admin can deprecate an engine behind the timelock.
- Media in core: `TokenURI` and token cards serve a checked raster data URI, an `ipfs://` CIDv1 or allowlisted SVG.
- Open mode: a collection without a reveal. Its salt is derived from the chain and the collection id; it has no
  creator reserve and no fair badge.
- A fixed set of platform addresses that can never be payees, paged pending admin operations, and a version read.
- Engines re-issued on engine/v2 under CC-BY-NC-4.0, with an author fee of 0 % for Genesis and 1 % for the showcase
  engines. Their render code is unchanged, so their fingerprints did not move.
- Uploads v2, a media-aware upload engine and plain-text asset names; mint, market, reader and gallery on the v4 core;
  the drand provider repointed to v4.
- The site can switch between core profiles.

#### Fixed

- From the review of the v4 core:
  - SVG `mask` accepts only `none` or a local `url(#id)`, and CSS image functions (`image()`, `image-set()`,
    `cross-fade()`, `element()`) are refused, so an artwork can never load an external image; the site's sanitizer
    refuses them too;
  - launching a draft is refused when its engine was deprecated, superseded or never claimed;
  - only the author named in a manifest can sign its registration, so a transaction signed by someone else cannot
    register a fee-earning copy of their engine;
  - a fingerprint reservation only supersedes registrations made after it was committed.

### Rehearsal R0 (10 November 2026)

#### Added

- R0 proved the deploy plan was ready: the plan and gate reported no errors and nothing pending, the deploy tool's
  self-test passed 39/39 and a full dry run succeeded. The mainnet stage differed from the testnet stage only in the
  per-chain configuration.
- Dedicated keys were created and funded for the treasury, the engine author, the three multisig members, the v4
  beacon and a throwaway squatting probe.
- R1 then stopped safely at its pre-flight probe because the testnet's package approver was not enabling packages; it
  was resumed on 27 November.

### Randomness beacon and commit–reveal: site 0.6.2 (7 November 2026)

Every reveal collection is finalized by commit–reveal: the creator and the platform beacon each commit a secret
before minting starts, and the token-to-art map is fixed only when both secrets are revealed after the sale closes. Neither
side can see the other's secret in time to steer the result.

#### Added

- A platform beacon service that commits, reveals and finalizes automatically for each collection. It stores each
  collection's secret durably before committing, reveals only after the creator or inside the grace window, finalizes
  after the deadline, skips sales with no mints, runs as a single instance and alerts when a reveal risks being missed.
  It has a self-test (33/33) and a dry-run mode, runs unprivileged on our server with no open port and signs with its
  own dedicated key. A backup script copies its secret store.
- The beacon role moved from the deployer to the beacon's dedicated key through a timelocked admin operation (10
  November).

#### Changed

- 0.6.2: minting waits for the beacon's commitment, and the create wizard starts the first phase at least 100 blocks
  after launch so the beacon has time to commit.

### drand provider: prepared, not active (7 November 2026)

#### Added

- A randomness provider for drand evmnet rounds, verified on chain with `p/drand/v0` from gnolang/gno#6268. It targets
  a future round with a 30-second margin, guards against stale rounds and lets anyone submit a verified round.
- An unmodified copy of `p/drand/v0` under our namespace, so the provider builds and deploys without waiting for the
  upstream package.
- A keeper script that requests, submits and fulfils rounds; it runs dry by default and has a self-test.
- On Onyx, the package and the provider are deployed and the provider is registered but inactive. The admin approval
  that would activate it is never executed before a keeper runs, because a provider without a keeper could let a
  creator pick the outcome by not fulfilling.

### Uploaded collections: site 0.6.0 and 0.6.1 (4 November 2026)

Creators can launch collections from their own artworks, stored on chain or on IPFS, with the same fair reveal as
generative collections.

#### Added

- A media package: CIDv1 grammar, image header checks and a permutation that shuffles tokens to artworks.
- An asset store per creator: a draft that collects artworks through an append-only byte log in chunks, each file
  checked (sha256 and image checks) when it completes, then an irreversible seal. A sealed set can no longer change.
- An upload engine that binds one sealed store to one draft collection, guards against binding someone else's store,
  shuffles tokens to artworks at reveal and serves each token's artwork with its real trait names.
- On the site: verified IPFS fetch (size, sha256 and header), a storage badge on every piece (on chain, IPFS or mixed),
  tier chips, set composition before reveal, and a `/create` wizard with resumable uploads.
- 0.6.0: uploads live on Onyx; a study collection mixing on-chain and IPFS artworks finalized with a mixed badge.
- A wallet test signed the whole upload flow: new store, artworks, bytes, seal, create and bind, then launch.

#### Fixed

- From the upload review:
  - reads are bounded: the store keeps composition counters, caps are 8 trait types, 100 values per type and 255 per
    store, and reads are paged; every read stays at or under 0.83B gas for the worst accepted store, checked by a
    permanent gas suite;
  - the wizard prices batches by content and splits them so no transaction exceeds the block limit;
  - before the sale ends the site samples the store's IPFS files and warns when they cannot be verified, and it hides
    the mint form when the odds cannot be read;
  - the wizard refuses SVGs the site could never display;
  - the review panel decodes an artwork batch before signing, and engines not yet reviewed carry an "unreviewed
    engine" chip.
- 0.6.1: 0.6.0 did not build in CI because an ignore rule left one source module out of the commit; the module was
  renamed and the build checked from a clean clone. 0.6.1 is the first deployed upload release.

### Showcase engines: site 0.5.0 (4 November 2026)

#### Added

- Five showcase engines: Kilim, Strata, Rubrica, Cantiere and Giornate. Each has a frozen art package, an adapter, a
  byte-identical TypeScript twin with golden vectors, size and gas tests, five rarity tiers and Studio params.
- Local rendering that takes engine params into account. A collection renders locally only when the bundled engine's
  fingerprint, params schema and canonical params all match the chain; background verification against the chain stays
  on for every engine.
- On Onyx: the five engines registered, study collections finalized 2/2 and showcase sales opened from separate creator
  wallets.

#### Changed

- 0.5.0: Explore lists live sales first, newest first; closed sales read "Sale ended".

#### Fixed

- From the engine review: art packages and adapters are published back to back and registered at once, keeping the
  window in which someone could register our fingerprint first to a few blocks. The lasting fix, fingerprint
  reservation, came in the v4 core.
- The site's sanitizer keeps `shape-rendering`, so pieces look the same on the site and in wallets; the Studio looks
  up chain-supplied engine ids safely.

### Market, royalties and the engine-author fee (31 October to 3 November 2026)

#### Added

- Market (31 October): approval-based listings. The seller approves the market and lists at a price; a buyer pays the
  price; the protocol fee and the royalty are paid in the same transaction. A buy states the price it expects, so a
  price change refuses it instead of charging more. Listings die when the token moves or the approval is revoked, and
  anyone can clean up a stale listing.
- Royalties: set per collection within a cap, paid on every secondary sale and split exactly between the royalty
  payees.
- Engine-author fee (3 November): an engine's manifest can ask for a fee (hard cap 5 %, plus a lower platform cap set
  by a timelocked admin operation). It is fixed per collection at launch, fixed per listing when listed, and waived
  when the creator is the engine's author. Primary and secondary sales split to the ugnot between protocol, engine
  author, payees and seller.
- Listing deposit return (3 November): a listing's storage deposit is pinned when it is listed and paid back to the
  seller by the buyer, so neither side loses it. Since core v3 the amount is a core parameter (default 407,700 ugnot,
  capped at 5 GNOT) changed only through the timelock.

#### Changed

- Listings are packed into one value with a single price index and a permanent sentinel key, so every listing costs
  about the same storage.
- The site shows the engine fee and the deposit return, and warns that a new approval cancels active listings.

### Site 0.4.0: core v3 live (3 November 2026)

#### Fixed

- From the review of core v2:
  - with a randomness provider, the creator's reveal binds the provider's round in the same transaction, and a silent
    creator's round is bound in the grace period or by the first Finalize after the deadline, so no one can wait for a
    public round and then choose whether to use it; the creator-only fallback applies only after the provider failed
    for 24,400 blocks;
  - the listing deposit return is a timelocked core parameter instead of a constant in an immutable market;
  - re-registering a live engine's art under a different author is refused, so the engine-author fee cannot be dodged
    by re-wrapping the public art package;
  - the site never re-approves the market, and warns that a re-approval from another tool cancels listings.

#### Changed

- Core v3 (`sinopia3`) deployed on Onyx with these fixes and an end-to-end pass; it served the live site until 28
  November.
- 0.4.0: the site points at `sinopia3`; engine cards show a collection count only when the chain reports one.

### Core v2: pre-mainnet core (3 November 2026)

#### Added

- Packed storage: per-token state takes 16 bytes, 128 tokens per key. A mint stores about 2.1 KB (about 4.1 KB for a
  wallet's first mint), an approval about 2.0 KB, a transfer almost nothing and a listing about 4.1 KB.
- The engine-author fee and the listing deposit return (see the market entry).
- Pluggable randomness: at launch a collection uses either the committed platform beacon or an admin-approved provider
  realm. Rounds are bound by core, not by the creator's timing.
- Deployed on Onyx as `sinopia2` with an end-to-end pass.

#### Fixed

- The first v2 market paid a wrong deposit return for a listing in an empty tree, because the first insert costs less
  storage than later ones; a permanent sentinel key fixes it, which is why v2 moved to a new set of paths.

### Site 0.3.1 to 0.3.3 (1 November 2026)

#### Added

- 0.3.3: instant art for the Genesis engine. Genesis collections, identified by engine path and on-chain fingerprint,
  never by name, render locally at once; the chain's render is fetched in the background, two at a time and visible
  pieces first, and compared byte for byte. On a mismatch the chain wins.
- A storage cost analysis measured the bytes per mint, approval and listing; its prototype cut 55 % to 58 % per mint and
  became the packed storage of core v2.

#### Fixed

- 0.3.1: deposit caps for approve, list and buy raised after wallet testing: a first-time approval locks 401,800 ugnot
  and the old cap made the wallet's simulation refuse it.
- 0.3.2: when the user continues to the wallet, the site re-runs its pre-flight. A price change, a sold listing or a
  changed plan is refused with the site's own message before the wallet opens. Manual wallet testing passed 15 of 20
  steps; the failure found was the deposit-cap bug fixed in 0.3.1, and balances reconciled to the ugnot.

### First audit (31 October 2026)

An audit of the first core found four medium and five low issues. All were fixed, turned into regression tests and
redeployed on Onyx the same day.

#### Fixed

- The creator's reveal window ends before the beacon's grace period; if the beacon reveals first, the collection
  finalizes as beacon-only, so the creator can never reveal last and choose the outcome.
- No creator-only reveal and no creator reserve while a beacon exists; a fair-launch read and a fair flag show which
  collections had both sides.
- The SVG check is an allowlist XML parser: no namespace prefixes, no script schemes, no CSS escapes.
- The gallery shows user text as plain text, so a description cannot carry a phishing link or a tracking image.
- Commitments are scoped per collection, so no one can burn a collection's beacon commitment in advance.
- A pause has a budget and cannot be renewed forever.
- A listing is tied to the approval it was made under: once the approval is revoked, re-approving does not bring back
  the old price.
- A single-address allowlist can mint.
- Platform realms are refused as payees or treasury, so no payment can get stuck in a realm.
- Royalties are settled before payees change, fees are snapshotted, collection creation costs 1 GNOT, and a sale with
  no mints cannot be finalized.
- Coverage-gap tests and a seeded invariant driver were added.

### Site 0.2.0 and 0.3.0 (31 October 2026)

#### Added

- 0.2.0: the first site release: a static Next.js site whose home hero and Studio render Genesis art from the chain,
  with CI and a tag-triggered deploy through build gates and a restricted deploy gate on the server.
- Wallet and transaction hardening before going live: a deposit cap per message from measured storage deposits (the
  network default was 100 GNOT); a pre-sign review panel (realm, function, arguments, amounts, fee cap, deposit cap,
  network, host); a strict realm and function allowlist; exact send amounts with integer math; pre-flight reads (price,
  eligibility, cap, listing, ownership, pause, approval); a transaction state machine with a double-submit lock and no
  blind resend; confirmation through the RPC, then the indexer; full wallet error mapping. 152 tests.
- 0.3.0: the site switched from mock data to the live Onyx chain.

### Core v1: first version (31 October 2026)

#### Added

- The first realms: core (grc721 tokens with royalties), mint (phases, Dutch auction, commit–reveal, lifetime wallet
  caps, allowlists), market (approval-based), the Genesis engine, reader and gallery; shared packages for types, SVG
  safety, the engine interface and the Genesis art.
- An acceptance run on Onyx confirmed the engine registry, per-collection token and treasury addresses and the transfer
  lock until reveal.
- First end-to-end flow live on Onyx: create, mint, reveal, list and buy.
- Deploy scripts declare measured gas plus a margin to keep fees low.

#### Fixed

- A creator reserve is refused before the beacon commits, which could otherwise deadlock a sale.
