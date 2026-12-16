# Sinopia architecture

One page: what runs where, who can change what, and how a token's art is fixed. Paths are relative to
`realms/`; on Gno.land mainnet (`gnoland-1`) they live under `gno.land/{p,r}/nym-sinopia000/sinopia/…`
(core: [`gno.land/r/nym-sinopia000/sinopia/core`](https://gno.land/r/nym-sinopia000/sinopia/core)); the Onyx testnet
deployment uses `gno.land/{p,r}/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia4/…`.

```mermaid
flowchart LR
  subgraph P["p/ packages (immutable)"]
    SAFE["safe/v2<br/>SVG allowlist"]
    EIF["engine/v2<br/>7-method interface"]
    ART["art/&lt;name&gt;<br/>Render, Traits"]
    MEDIA["media/v2"]
  end
  subgraph R["r/ realms"]
    CORE["core<br/>ledger · grc721 · commit–reveal<br/>engine registry · fees · timelocked admin"]
    ADP["engines/&lt;name&gt;<br/>stateless adapters"]
    MINT["mint/v1<br/>phases · fixed/Dutch · caps"]
    MKT["market/v1<br/>approval-based, no escrow"]
    ASSETS["assets/v1 + engines/upload<br/>sealed upload stores"]
    RAND["randomness/drand<br/>provider (ready, planned for upcoming drops)"]
    READ["reader<br/>batch JSON"]
    GAL["gallery<br/>gnoweb Render"]
  end
  BEACON["platform beacon<br/>(off-chain service)"]
  SITE["static site<br/>Studio · Create · Verify"]
  ART --> ADP --> CORE
  EIF --> ADP
  SAFE --> CORE
  MEDIA --> ASSETS --> CORE
  MINT --> CORE
  MKT --> CORE
  RAND -.-> CORE
  CORE --> READ
  CORE --> GAL
  BEACON -- "BeaconCommit / RevealBeaconSecret" --> CORE
  SITE -- "qeval reads, Adena txs" --> CORE
```

## core (`r/core`)

The one ledger. It holds every collection, its grc721 token with packed per-token state, royalty and payees, the
commit–reveal record, the engine registry and the fee settings. It imports no mutable realm, so minter, market,
reader and gallery can be replaced without touching a token. Hard limits are constants in source (`core.gno`): protocol
fee ≤ 5 %, royalty ≤ 10 %, engine author fee ≤ 5 %, supply ≤ 10,000, at most 10 mints per transaction. `core.Version()`
returns `sinopia-core/4`.

## Engines: `engine/v2`, art packages and adapters

An engine is two packages:

- **Art** (`p/art/<name>/v1|v2`): pure code. Seed, params and token input go in; an SVG and its traits come out. A `p/`
  package cannot change after it is published, so a token's art is fixed.
- **Adapter** (`r/engines/<name>`): a zero-size, stateless realm with no admin that implements the seven
  `engine/v2` methods (`Manifest`, `ValidateParams`, `TraitTypes`, `CheckLaunch`, `Traits`, `Render`, `Media`) by
  calling the art package. Core calls the engine through the adapter, so engine code runs with the adapter's authority,
  never core's, and only receives and returns plain values.

At `RegisterEngine` core runs `Conformance` (determinism, size limit, allowlist, trait limits) and stores the
engine's **fingerprint** (sha256 of its sample renders). The registry also records the author, the claim, the review
status set by the admin, the access policy (closed, licensed, open) and the author fee. The 14 platform engines'
fingerprints are reserved in core's source; anyone else can reserve a fingerprint with a commit–reveal
(`ReserveFingerprint`) before publishing, so a copy published first cannot take the name. Starter template:
`p/art/starter/v1` + `r/engines/starter`; guide: [`engines/write-an-engine.md`](engines/write-an-engine.md).

## SVG safety (`p/safe/v2`)

Every render is checked against an allowlist by a single-pass scanner before core returns it: shapes, paths,
gradients, patterns, filters such as `feTurbulence`, `symbol`/`use` are allowed; `<style>`, `<image>`, `<script>`,
animation, external references and event attributes are refused. Stored text (names, descriptions) passes
`safe.AssertText`.

## Sales and trading: `mint/v1`, `market/v1`

- **mint/v1** is the bound minter: sale phases, fixed price or Dutch auction, allowlists, lifetime wallet caps, up to
  10 tokens per transaction. It splits each payment into protocol fee, engine author fee and creator payees.
- **market/v1** is a fixed-price market that never holds the token: the seller approves, the buyer pays, royalty and
  protocol fee are paid in the same transaction. Stale listings can be cancelled by anyone.

## Reads: `reader` and `gallery`

- **reader** returns batch JSON (cards, trait counts, Studio traits) for the site, in bounded pages.
- **gallery** implements `Render` for gnoweb: every collection and token, its art, traits, badge and a "How to verify"
  recipe, readable from any gnoweb instance with no website and no wallet.

## Uploaded art: `assets/v1` + `engines/upload`

Artists who draw by hand create an asset store, add PNG or SVG files on chain (a 256 KiB PNG fits in one
transaction) or IPFS CIDv1 records, and `Seal` it (irreversible). The upload engine serves each token's file through
`core.TokenURI`; the site checks the sha256 of IPFS files before showing them. Token order comes from the same
commit–reveal as generative collections.

## Commit–reveal and the second source

Each reveal collection's token map is fixed by three inputs: the creator's secret, a second secret, and the public
mint-entropy accumulator. Both secrets are committed before minting opens and revealed after the sale closes; each
token's seed is `sha256("art|seed|v1|<cid>|<tid>|" + salt)`. The creator may reveal until the last ~15 minutes of the
reveal window; inside that grace period only the second source may reveal. Tokens cannot move until the collection is
Final, so nobody trades on early knowledge. The second source is chosen at launch:

- **Platform beacon** (the default today): an off-chain service run by Sinopia commits a secret before the first
  mint (`BeaconCommit`) and reveals it after the creator (`RevealBeaconSecret`). A `2/2` badge means both revealed;
  `beacon-only` means the creator stayed silent and the beacon finished alone.
- **Randomness provider**: a realm approved by a timelocked admin op, e.g. a drand relay that verifies the round's BLS
  signature on chain. The round is bound by the creator's reveal, before its value is on chain. The drand provider
  (`r/randomness/drand`) is built and tested and planned for upcoming drops. The formulas, byte for byte, with a worked
  example from the chain: [`seed-format.md`](seed-format.md).

The platform beacon is run by Sinopia; for Sinopia drops both commitments come from Sinopia, and drand adds an
independent source next.

## Admin: 2/3 multisig and timelock

The admin is a 2/3 multisig. It can only act through a closed list of ops, each queued for `TimelockBlocks` 48,800
blocks (~48 h) and executed afterwards (`PendingOps` shows them). It cannot move, approve or burn tokens and holds no
funds. Pause gates only create, mint and trade, expires by itself, and is limited to ~8 days per scope per ~30 days.

## Site and TypeScript twins (`frontend/`)

A static Next.js site that reads the chain with `vm/qeval` and sends transactions through Adena. Each platform
engine has a TypeScript twin that is checked byte for byte against the Gno goldens; the site uses it for fast
previews only when the on-chain fingerprint matches the twin's, and still compares with the chain's render in the
background. Token pages show the chain's `TokenURI`; **Recompute from chain** runs eight checks in the browser
against an independent node (provenance, both commitments, salt, badge, seed, re-render and artwork hash, engine
immutable and claimed).
