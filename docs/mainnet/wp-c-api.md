# sinopia4 core API (WP-C contract)

**Status: FINAL (2026-11-12, core-final round) — not deployed anywhere yet.** The C1 freeze of 2026-11-10 was the
first cut; the API then grew on purpose, by user decision, in the dated steps below. After the core-final round the
core, `engine/v2` and `types/v2` are frozen: once on mainnet they can never change. One reserved exception remains:
the **Adena-facing shape from K-1** (`TransferFrom`/`Approve` argument order, the `"c/<cid>"` key form,
`Name`/`Symbol`, metadata `traitType`) may still be adjusted if Onbloc's answer to the K-1 question requires it;
everything else changes only for bugs. Last full regression: `core-final-3`, 59 dirs, rc 0 (see `core-final-round.md`).

Change log after the C1 freeze (each step ran the full suite green before the next):
| Date | Step | What changed in the API |
|---|---|---|
| 2026-11-10 | C1 freeze (`wpc-9`) | first frozen cut: §1–§8 as of that day |
| 2026-11-10 | WP-Z | JSON/events spell the mode `"reveal"`/`"open"` (`modeName`) |
| 2026-11-10 | WP-J review fixes (`ce6cc49`) | J-1 Launch re-checks the engine (claimed, not deprecated/superseded); J-2 every registration signed by the manifest author; J-3 a commit reservation supersedes only records registered after its commit height |
| 2026-11-11 | §3a access policy (`2324f81`) | I-19: `SetEnginePolicy`, `GrantLicence`, `RevokeLicence`, policy/licence reads, `ParamsTaken`, `CreateRefusal`; collection JSON `access`; engine JSON `policy`, `licences` |
| 2026-11-11 | engine integration (`497e348`) | ten more rows in the in-source reserved table and ten adapters in the static payee deny set (no signature change) |
| 2026-11-12 | **core-final round** | A `FirstOwner`, `TokenState.firstOwner`, `engine.Input.FirstOwner`; B non-transferable collections (`CollectionSpec.Soulbound`, I-20, collection JSON `soulbound`, mint/v1 `CreateSoulbound`, market refusal); C optional engine gates `engine.CreateGate` / `engine.LaunchGate` (creator at create, mode at launch), `engine.Input.Salt`; `RenderWithInput` takes `firstOwner` |

The upload card's reserved fingerprint is filled in by WP-F before WP-J (`config.gno`).
Sources: `realms/r/core/**`, `realms/p/engine/v2`, `realms/p/types/v2`. Paths below use the source namespace
(`gno.land/{p,r}/g1jz6j9…ul06/sinopia/…`); staging rewrites the prefix (`sinopia4` on Onyx).

Conventions
- **Auth** = who may call. "wallet" = `cur.Previous().IsUserCall()`; "anyone" includes realms. "bound minter" = the realm
  path that created the collection. Every crossing function refuses attached coins from a wallet
  (`assertNoDeposit`) unless noted.
- Reads (non-crossing) never change state (I-12). JSON is produced by `safe.JSONWriter` (strings JSON-escaped, `<>&`
  as `<…`). Integers are JSON numbers, booleans JSON booleans.
- Unchanged = same signature and behaviour as sinopia3 (`realms/r/core` before WP-C), only the `types`/`engine` package
  versions changed (v1 → v2).
- `★` = new or changed in sinopia4.

## 1. Packages

### `p/types/v2` ★
Identical to v1 except:
- `const ModeReveal = ""`, `const ModeOpen = "open"` (the typed values in `LaunchSpec.Mode` / `CollectionInfo.Mode`).
  **JSON and events spell the mode `"reveal"` or `"open"`** (core `modeName`; Collection/Provenance JSON `"mode"`,
  `CollectionScheduled.mode`); the frontend schema accepts exactly these two (`schemas.ts` `SeedMode`). (WP-Z 2026-11-10)
- `LaunchSpec{StartHeight, EndHeight, RevealWindow int64; CreatorCommit string; UseBeacon bool; BeaconSource string;
  Mode string}`.
- `CollectionInfo` gains `Mode string`, `TraitTypes []string` (a copy, the collection's effective list), `Salt string`
  (hex, "" before Final).
- `State`, `Payee`, `CollectionSpec`, `BeaconCommitted`, `Fees`, `Phase` (+ `Validate`, `Covers`, `PriceAt`),
  `MaxUnitPrice`, `PhaseAllow`, `PhasePublic`: unchanged.

### `p/engine/v2` ★
```go
type Input struct{ Seed, Params, CollectionID, TokenID string; MintHeight, LastMoveHeight, Moves, Height int64 // = v1
	Salt string; FirstOwner address }                     // ★ core-final: set on token reads of a Final collection only
type Trait struct{ Type, Value string }                                                                          // = v1
type Manifest struct {
	Name, Version, Description, License string
	Author address; ParamsSchema string; TraitTypes []string; Living bool; MaxSVGBytes int64; FeeBps int64 // = v1
	Kind string          // ★ KindSVG ("svg") | KindMedia ("media"), required
	MaxMediaBytes int64  // ★ media: 1..MaxMediaBytes (262,144); svg: 0
}
type Media struct{ Mime, Data, URI, Sha256 string } // ★ Data = raw file bytes as a string (not base64)
func (Media) IsZero() bool
type Engine interface {
	Manifest() Manifest
	ValidateParams(params string) error
	TraitTypes(params string) []string                     // ★ per collection; static engines: Manifest().TraitTypes
	CheckLaunch(cid, params string, maxSupply int64) error // ★ launch gate; nil for generative engines
	Traits(in Input) []Trait
	Render(in Input) string                                // SVG art (svg) or the token card (media)
	Media(in Input) Media                                  // ★ Media{} for svg engines
}
```
★ **Optional gates (core-final round, `gates.gno`).** `Engine` itself is unchanged (every engine written against
it keeps compiling, including the frozen art packages' test engines). A registered value that also implements one of
these gets it called — core finds it with a type assertion — in the creator's own transaction (I-16):
```go
const ModeReveal, ModeOpen = "", "open"   // = types.ModeReveal / ModeOpen
type Collection struct{ ID string; Creator address; Params string; MaxSupply int64; Mode string; Soulbound bool }
type CreateGate interface{ GateCreate(c Collection) error } // CreateCollection, after ValidateParams + TraitTypes; Mode ""
type LaunchGate interface{ GateLaunch(c Collection) error } // Launch, right after CheckLaunch, both modes; Mode set
```
An error aborts with `"create refused by engine: …"` / `"launch refused by engine: …"`. `Collection.ID` at create
is the id the collection is about to get. `Input.Salt` is the collection's final salt (so `Seed = safe.Seed(cid, tid,
Salt)`), `Input.FirstOwner` the address the token was minted to; both are `""` in `RenderWith`, `EngineTraits`,
`TraitsWith`, the registration sample and `VerifyEngine` (no fingerprint moves), and `RenderWithInput` passes its
`firstOwner` argument.
Engine-author notes (review K, 2026-11-12): (1) at create, `Mode` is always `""`, the same value as
`ModeReveal` — it means "no mode yet", so read `Mode` only in `GateLaunch` (K-2). (2) Each gate judges once: a
creator handover (`TransferCreator`/`AcceptCreator`) after create is not re-judged by `GateCreate`, so a per-creator
rule that must still hold at launch belongs in `GateLaunch` too (K-3). (3) Frontend: `transferMsg` has no soulbound
pre-check yet (no UI calls it); a future transfer UI gets a `planTransfer` with the same refusal as `planList` (K-5).

Constants: v1's (`MaxSVGBytes` 65,536, `MaxTraits` 32, `MaxTraitLen` 64, `MaxNameLen` 64, `MaxVersionLen` 32,
`MaxDescLen` 1,024, `MaxLicenseLen` 64, `MaxParamsSchema` 4,096, `MaxFeeBps` 500) + ★ `KindSVG`, `KindMedia`,
`MaxMediaBytes` 262,144, `MaxMediaSVGBytes` 16,384, `MaxDim` 4,096, `MimeSVG` `image/svg+xml`, `MimePNG` `image/png`,
`MimeWebP` `image/webp`, `MimeJPEG` `image/jpeg`, `IPFSScheme` `ipfs://`.

Functions: `SampleInput()`, `SampleSeed(i)` (= v1, fingerprints do not move), `ValidateManifest(m)` (+ kind rules),
★ `ValidateTraitTypes(tts)`, `ValidateTraits(m, ts)` (= `ValidateTraitsFor(m.TraitTypes, ts)`), ★
`ValidateTraitsFor(tts, ts)`, `CheckSVG(m, svg)`, ★ `CheckMedia(m, md)` (I-15 rule, §4), `Conformance(e, samples)`
(+ TraitTypes(""), Media rules).

## 2. Constants and badges (core)

Unchanged: `ProtocolFeeCapBps` 500, `RoyaltyCapBps` 1000, `CreateFeeCap` 1e9, `MaxPayees` 4, `MaxSupplyCap` 10,000,
`MaxMintPerTx` 10, `MaxReserveBps` 1000, `MaxSaleBlocks` 732,000, `RevealWindowMin` 1,017, `RevealWindowMax` 170,000,
`BeaconGraceBlocks` 254, `TimelockBlocks` 48,800, `MaxPauseBlocks` 195,000, `PauseWindowBlocks` 732,000,
`EngineFeeCapBps` 500, `ProviderWaitBlocks` 24,400, `ListingDepositCap` 5,000,000, `MaxNameLen` 64,
`MaxDescriptionLen` 1024, `MaxParamsLen` 1024, `MinSecretLen` 32, `MaxSecretLen` 256, `MaxPageSize` 50,
`MaxProviderNameLen` 64; badges `BadgeBoth` "2/2", `BadgeCreatorOnly` "creator-only", `BadgeBeaconOnly` "beacon-only",
`BadgeFallback` "fallback"; ops `OpFeeCreate` … `OpListingDeposit` (§7).

★ New: `CoreVersion` = `"sinopia-core/4"`, `BadgeOpen` = `"open"`, `ReservationTTLBlocks` = 170,000 (~7 days),
`UnclaimedHoldBlocks` = 24,400 (~1 day), `MinReserveSaltLen` = 32, `MaxReserveSaltLen` = 256, `MaxDeniedPayees` = 64,
`OpEngineDeprecate` = `"engine.deprecate"`, `OpPayeeDeny` = `"payee.deny"`, engine statuses `EngineUnclaimed`
"unclaimed", `EngineUnverified` "unverified", `EngineReviewed` "reviewed", `EngineDeprecated` "deprecated",
`EngineSuperseded` "superseded".

## 3. Engine registry ★ (ENG-M1 fix, I-14)

| Function | Auth | Behaviour | Events |
|---|---|---|---|
| ★ `RegisterEngine(cur, e engine.Engine, salt string) string` | the adapter realm itself (`/r/` path, no `#`); `OriginCaller` = signer | id = caller's pkg path, once. Checks manifest (incl. kind), `ValidateParams("")`, sample `Render(SampleInput())` passes `CheckSVG`, sample `Traits` pass the manifest list. fp = sha256(sample). ★ **Every registration requires `OriginCaller == Manifest.Author`** (WP-J J-2; panic `"an engine registration must be signed by the manifest author <addr>"`; checked after the in-source rule). **Reserved in source** (`config.gno`): requires `OriginCaller == Manifest.Author == reserved author`, priority 0, supersedes any other-author record. **`salt != ""`**: `MinReserveSaltLen..MaxReserveSaltLen`, `CheckText`; needs a reservation under key `Manifest.Author:commit` with `commit = ReservationCommit(chainId, fp, Manifest.Author, salt)`, valid (`h > height`, `h <= height + ReservationTTLBlocks`); priority = reservation height; the reservation is consumed. **Otherwise** priority = current height. Conflicts with each live (not deprecated, not superseded) record of the same fp whose author ≠ `Manifest.Author` (= `OriginCaller`): superseded if (a) this registration is in-source reserved, or (b) the record is unclaimed and `h > its registeredHeight + UnclaimedHoldBlocks`, or (c) this registration's priority < the record's priority — ★ i.e. a commit reservation supersedes only records registered **after** its commit height (WP-J J-3; a record registered at or before it, claimed or not, is never superseded by it; record priority ≤ its registeredHeight); otherwise panic `"engine renders the same art as <id>…"`. Returns id. | `EngineRegistered{id, author, feeBps, fingerprint, kind, reservation: "source"\|"commit"\|""}`; per superseded record `EngineSuperseded{id, by}` |
| ★ `ReserveFingerprint(cur, commitHex string)` | wallet (author = caller) | `commitHex` 64 hex. Stores `{height}` under `caller:commit`; refused while an unexpired one exists under that key. Valid for registrations in blocks `height+1 … height+ReservationTTLBlocks`. | `FingerprintReserved{author, commit, height, expires}` |
| `ClaimEngine(cur, id)` | wallet or realm = manifest author | sets claimed (a superseded/deprecated record stays so) | `EngineClaimed{id}` |
| `DeprecateEngine(cur, id)` | manifest author, engine claimed | no new collections | ★ `EngineDeprecated{id, by: "author"}` |

## 3a. Engine access policy ★ (I-19, 2026-11-11; full design `engine-access-policy.md`)

Constants `PolicyClosed` "closed", `PolicyLicensed` "licensed", `PolicyOpen` "open"; `AccessAuthor` "author",
`AccessLicence` "licence", `AccessOpen` "open"; `MaxLicencesPerEngine` 1,000, `MaxLicenceCollections` 1,000,
`LicenceFeeDefault` -1. Every registration starts **closed**.

| Function | Auth | Behaviour | Events |
|---|---|---|---|
| `SetEnginePolicy(cur, id, policy string)` | claimed manifest author (wallet or realm) | policy ∈ closed/licensed/open; refused when deprecated or superseded | `EnginePolicySet{id, policy}` |
| `GrantLicence(cur, id string, holder address, maxCollections, feeBps int64)` | claimed manifest author | holder valid, ≠ author; max 1..1000 (an update: ≥ used); feeBps -1 (manifest fee) or 0..500; ≤ 1000 live licences; refused when deprecated or superseded; an update keeps `used` | `LicenceGranted{id, holder, maxCollections, feeBps}` |
| `RevokeLicence(cur, id string, holder address)` | claimed manifest author | licence must exist; always allowed | `LicenceRevoked{id, holder, used}` |

Reads: `EnginePolicy(id) string`, `Licensed(id, holder) bool` (licence with room), `Licence(id, holder) string`
(`{"engine","holder","maxCollections","used","feeBps","grantedHeight"}` or `null`), `Licences(id, offset, limit) string`
(holder order), `ParamsTaken(id, params) string` (first cid or ""), `CreateRefusal(id, creator, params) string` (core's
refusal text for the engine gates, or "").

Reads:
- `Engine(id) string` → engine JSON (below). `Engines(offset, limit) string` → `[engine…]` in registration order.
- ★ `EnginesByFingerprint(fp string, offset, limit int64) string` → `[engine…]` with that fingerprint (squat scan).
- `EngineManifest(id) engine.Manifest` (copy), `EngineStatus(id) string`, `VerifyEngine(id) bool`,
  `EngineTraits(id, params, seed) []engine.Trait`, `TraitsWith(id, params, seed) string` (`[{trait_type, value}]`,
  checked against ★ `TraitTypes(params)`), `RenderWith(id, params, seed) string` (svg data URI: art or card).
- ★ `RenderWithInput(id, params, seed string, mintHeight, lastMove, moves, height int64, firstOwner address) string`
  → svg data URI of `Render` for that full input (`CollectionID`/`TokenID` "0", `Salt` "", `FirstOwner` =
  `firstOwner`, ★ core-final); same check and placeholder as `RenderWith`.
- ★ `ReservedFingerprints() string` → `[{name, fingerprint, author}]` (the in-source table).
- ★ `ReservedAuthor(fp string) address` → in-source reserved author or "".
- ★ `Reservation(author address, commitHex string) string` →
  `{author, commit, height, validFrom, expires, active}` or `null` when none.
- ★ `ReservationCommit(chainID, fp string, author address, salt string) string` →
  `sha256("art|fpres|v1|" + chainID + "|" + fp + "|" + author + "|" + salt)` (pure helper; the TS twin must match).
- ★ `CollectionsByEngine(id string, offset, limit int64) string` → `[collection…]` (creation order).

Engine JSON (★ = new keys, order as written):
```
{"id","pkgPath","name","version","description","license","author","feeBps","effectiveFeeBps","paramsSchema",
 "traitTypes":[…],"living","maxSvgBytes",★"kind",★"maxMediaBytes","fingerprint","status","registeredHeight",
 ★"reservation":"source"|"commit"|"",★"priority",★"supersededBy",★"deprecatedBy":"author"|"admin"|"",
 ★"collections",★"policy",★"licences"}
```

## 4. Collections and tokens

### Bound-minter calls
| Function | Auth | Behaviour | Events |
|---|---|---|---|
| `CreateCollection(cur, creator, spec types.CollectionSpec) string` | approved, non-deprecated minter; scope `create` not paused | as sinopia3 + ★ `spec.Soulbound` needs `RoyaltyBps 0` (`"a non-transferable collection has no secondary sales; royaltyBps must be 0"`); engine must be claimed, not deprecated, ★ not superseded; ★ I-19 (§3a): creator allowed by the engine's policy (author always; `open` anyone; `licensed` a licence with room, counted, its fee snapshotted into the collection), and non-empty params not already used on this engine by another creator (checked before any engine code runs); ★ after `ValidateParams`: `tts := TraitTypes(params)` must pass `ValidateTraitTypes`; stored per collection only when ≠ manifest list; ★ then the engine's `GateCreate` when it implements `engine.CreateGate` (core-final); ★ indexed per engine (`CollectionsByEngine`, engine `collections` count); payees: ★ deny set (§7) | `CollectionCreated{cid, creator, minter, engine, token, ★access, ★soulbound: "true"\|"false"}` |
| ★ `Launch(cur, cid, l types.LaunchSpec)` | bound minter | Draft only; window rules unchanged. ★ The engine must still be claimed, not deprecated, not superseded (WP-J J-1: same gate and texts as `CreateCollection`, checked right before `CheckLaunch`, both modes; covers a relaunch after `AbortLaunch`; a collection already Scheduled or later is not affected). `Mode ""`: unchanged (commit, beacon/provider, first audit M2). ★ `Mode "open"`: `CreatorCommit ""`, `UseBeacon false`, `BeaconSource ""`, `RevealWindow 0`; allowed even when a beacon is configured. Any other mode refused. ★ Then `CheckLaunch(cid, params, maxSupply)` of the engine and, when it implements `engine.LaunchGate`, `GateLaunch` with the mode (core-final): an error aborts (`"launch refused by engine: …"`). Snapshots fees. | `CollectionScheduled{cid, start, end, revealWindow, useBeacon, beaconSource, creatorCommit, engineAuthor, engineFeeBps, ★mode}` |
| `AbortLaunch(cur, cid)` | bound minter | unchanged (mode reset) | `CollectionState` |
| `ReserveTo(cur, cid, to, n) (first, last)` | bound minter | unchanged; ★ open collections refused (`"an open collection has no creator reserve"`) | `Reserved`, `Minted`×n |
| `MintTo(cur, cid, to, n) (first, last)` | bound minter | unchanged (open: no beacon wait) | `MintBatch`, `Minted`×n, `CollectionState` on sell-out |

### Lifecycle / provenance (anyone unless noted)
- `CloseMint(cur, cid)`, `BeaconCommit(cur, cid, commit)` (beacon), `RevealCreatorSecret(cur, cid, secret)` (creator),
  `RevealBeaconSecret(cur, cid, secret)` (beacon), `Finalize(cur, cid)`, `RequestRandomness(cur, cid) int64`,
  `FulfillRandomness(cur, cid)`: unchanged for reveal mode. ★ Open mode: reveals/beacon/randomness calls are refused
  (`"an open collection has no secrets"` / not waiting for a beacon); `Finalize` works as soon as the collection is
  Closed and `minted > 0`; salt = `sha256("art|open|v1|" + chainId + "|" + cid)`, badge `"open"`.
- Events unchanged: `BeaconCommitted`, `CreatorRevealed`, `BeaconRevealed`, `RandomnessRequested`,
  `CollectionFinal{cid, salt, badge}`, `CollectionState{cid, state}`.

### Creator
`TransferCreator`, `AcceptCreator`, `SetPayees(cur, cid, payees)` (★ deny set): unchanged.

### ★ Non-transferable collections (core-final round, I-20)
`types.CollectionSpec.Soulbound` (fixed at creation, `types.CollectionInfo.Soulbound`, collection JSON `"soulbound"`).
Its tokens never change owner: `TransferFrom`, `Approve` and `SetApprovalForAll(…, true)` panic
`"tokens of a non-transferable collection never move or get approved"` (before and after Final; revoking an
approval-for-all stays possible), and the grc721 hook (`lockExt.OnTransfer`) refuses every transfer with the same text,
so a direct `Token(cid).RealmTeller` transfer fails too. `Burn` by the owner after Final is allowed (I-11 still locks
burns before Final). `RoyaltyBps` must be 0; the royalty sub-treasury and `SetPayees` work as for any collection (gifts
sent to it are distributed). Composes with both modes (open = badges, POAP-like), reserves, the beacon, licences.
market/v1 `List` refuses it (`"tokens of a non-transferable collection cannot be listed"`); mint/v1 has
`CreateSoulbound` (same arguments as `Create`). A token held by a realm address (a K-2 token-bound account) never
leaves that address, but who controls the realm is that realm's rule (a TBA follows its anchor token).

### Owners (never paused, I-2)
★ `Approve(cur, cid string, to address, tid string)` and ★ `TransferFrom(cur, cid string, from, to address, tid string)`
— **argument order changed** to grc721's with the collection key first (K-1, Onbloc option A); behaviour unchanged
(first audit L3 nonce bump, I-11 lock, H-2 move counter).
`SetApprovalForAll(cur, cid, op, approved)`, `Burn(cur, cid, tid)`, `DistributeRoyalties(cur, cid) int64`: unchanged
(★ refused for non-transferable collections as above).
(K-2: `caller(cur)` stays `cur.Previous().Address()`, so `cur.Sub` token-bound accounts work; no `#` check on owner paths.)

### ★ Collection key (K-1)
Every function taking a `cid` accepts `"<cid>"` **or** `"c/<cid>"` (the token sub-path in `Token(cid).ID()` =
`…/core#c/<cid>.<SYMBOL>.<seq>`). Events, JSON and keys always carry the bare id. `★ Name(cid) string`,
`★ Symbol(cid) string`.

### Token and collection reads
| Read | Returns |
|---|---|
| ★ `TokenURI(cid, tid) (string, error)` | error for an unknown token. Before Final: placeholder SVG data URI. Kind svg: `Render` → `CheckSVG` → `data:image/svg+xml;base64,…` (placeholder "Engine output rejected" on failure). ★ Kind media: `Media(in)`; if `CheckMedia` passes: `Data` → `data:<mime>;base64,<b64>`, `URI` → the `ipfs://<CIDv1>` string as is; else (incl. `Media{}`) the card as for svg (I-15). |
| ★ `TokenCard(cid, tid) (string, error)` | the checked SVG card data URI (= `TokenURI` for svg engines) |
| ★ `TokenMediaInfo(cid, tid) string` | `{"source":"placeholder"\|"svg"\|"card"\|"data"\|"ipfs","mime","sha256","uri","bytes"}` — what `TokenURI` returns, without the payload (`uri` only for ipfs; `bytes` = file size for data, else 0) |
| ★ `TokenMetadata(cid, tid) string` | `{"name":"<coll> #<tid>","description","image":<TokenURI, unescaped raw string>,★"image_mime"?,★"image_sha256"?,"attributes":[{"trait_type","traitType","value"}…]}` (★ `traitType` duplicate for Adena, K-1); `image_mime`/`image_sha256` only for checked media (`image_sha256` omitted when empty) |
| `TokenTraits(cid, tid) string` | `[{trait_type, value}]`; ★ checked against the collection's trait list; before Final `[{"trait_type":"Status","value":"Unrevealed"}]` |
| ★ `FirstOwner(cid, tid string) address` | the address the token was minted to (sale mint or reserve), whoever holds it now; kept after a burn; panics for a never-minted id (core-final) |
| ★ `TokenState(cid, tid) string` | `{"mintHeight","lastMoveHeight","moves",★"firstOwner"}` |
| `TokenTraitList(cid, tid) []engine.Trait`, `TokenSeed`, `TokenMoves`, `OwnerOf`, `BalanceOf`, `Token(cid) *grc721.Token`, `Royalty(cid) *royalty.Royalty`, `RoyaltyAddress`, `ApprovalNonces`, `MintedTotal`, `MintedBy`, `PrimaryPayees`, `PrimaryFeeBps`, `EngineFee`, `CollectionsByCreator`, `Collections`, `CollectionCount` | unchanged |
| ★ `Info(cid) types.CollectionInfo` | + `Mode`, `TraitTypes` (copy), `Salt`, ★ `Soulbound` |
| ★ `Salt(cid) string` | hex salt; "" before Final |
| ★ `CollectionTraitTypes(cid) string` | `["…"]` the collection's trait list |
| `Provenance(cid) string` | as sinopia3 + ★ `"mode"` after `"reserved"`; open: commits/secrets "" |
| `VerifyProvenance(cid) bool` | ★ open: Final and salt == open salt |
| `FairLaunch(cid) bool` | ★ always false for open |

Collection JSON (★ = new keys):
```
{"cid","name","symbol","description","creator","engine","params","minter","state","maxSupply","minted","reserved",
 "royaltyBps","royaltyAddress","primaryPayees","royaltyPayees","startHeight","endHeight","createdHeight","token",
 "engineAuthor","engineFeeBps",★"traitTypes":[…],★"access":"author"|"licence"|"open",★"soulbound":bool,
 (after Launch:) ★"mode":"reveal"|"open","revealDeadline","useBeacon","beaconSource","badge","fair",★"salt"}
```

## 5. Invariants added (I-1…I-13 unchanged)
- **I-14** every engine registration is signed by its manifest author (★ WP-J J-2); a fingerprint reserved in source
  can only be registered with `OriginCaller == Manifest.Author ==` its author; a reservation-backed registration wins
  over any other-author record with a later priority — only records registered after the reservation's commit height
  (★ WP-J J-3); an unclaimed record of another author blocks a registration for at most `UnclaimedHoldBlocks`; a
  deprecated or superseded engine backs no new collection and no Launch (★ WP-J J-1).
  ★ What the commit proves is only "had the art at the commit height": a reservation made after the art became public
  (e.g. after the author's p/ package was added) but before the author's own Register still wins. Third-party authors
  therefore reserve **before** publishing the p/ art package (`ReserveFingerprint`, wait one block, addpkg, then
  `Register(…, salt)`); the docs and the site's engine flow must say so.
- **I-15** `TokenURI` is only ever core's placeholder, an allowlisted SVG, a header-checked raster data URI of an
  allowlisted type, or an `ipfs://` CIDv1 URI.
- **I-16** engine code runs on a state-changing path only in the engine user's own tx: `RegisterEngine`
  (Manifest, ValidateParams(""), sample Render/Traits), `CreateCollection` (ValidateParams, TraitTypes), `Launch`
  (CheckLaunch). Never with core's `cur`.
- **I-17** an open collection never has a reserve, a commitment or a beacon, and is never a fair launch.
- **I-18** the payee deny set only grows (no op removes an entry).
- **I-19** ★ a collection is created on an engine only by the engine's manifest author, by anyone while the policy is
  open, or by a holder of a licence with room while it is licensed — judged at creation only (a later policy or
  licence change never touches an existing collection); a licence's used count never exceeds its maximum; a non-empty
  (engine, params) pair is refused to anyone but the current creator of the first collection with it; no admin op
  changes a policy or a licence.

- **I-20** ★ (core-final round) a token of a non-transferable collection never changes owner: core refuses every
  transfer of it (also through a RealmTeller, by the grc721 hook) and every approval through core, the market never
  lists it, the flag is fixed at creation and needs royaltyBps 0; its owner may burn it once the collection is Final.
  Every token's first owner is recorded once at mint and never changes.

## 6. Fees, admin, misc reads
`FeeConfig() types.Fees`, `Fees() string`, `ListingDeposit()`, `Beacon()`, `Admin()`, `IsMinter(path)`,
`Paused(scope)`, `PauseBudget(scope)`, `SelfAddress()`, `RandomnessProviders(off, lim)`, `Render(path)`: unchanged.
★ `PendingOps(offset, limit int64) string` (was unpaged) → `[{id, op, arg, proposed, earliest}]`.
★ `Version() string` = `"sinopia-core/4"`.
★ `DeniedPayees(offset, limit int64) string` → `[{"path","address","source":"static"|"op"|"minter"}]`.
★ `IsDeniedPayee(addr address) bool`.

## 7. Admin ops (`ProposeOp(cur, op, arg) string`, `ExecuteOp(cur, id)`, `CancelOp(cur, id)`; admin only; timelock
48,800 blocks once a collection exists)
Unchanged: `fee.create`, `fee.primary`, `fee.secondary`, `fee.engine`, `treasury` (address; refused if denied),
`beacon`, `minter.add` (★ also adds the minter's address to the deny set), `minter.deprecate`, `engine.review`,
`admin.transfer`, `randomness.add`, `randomness.deprecate`, `listing.deposit`.
★ `engine.deprecate <engine id>` — engine exists and is not deprecated; effect: deprecated (no new collections, ★ no
Launch of an existing Draft (WP-J J-1); launched collections sell and render on); event `EngineDeprecated{id, by: "admin"}` in addition to `OpExecuted`.
★ `payee.deny <realm path>` — `<domain>/r/…`, no `#`, ≤ 256 chars, not already denied, at most `MaxDeniedPayees`
op entries; effect: `PackageAddress(path)` refused as payee/treasury from then on; event `PayeeDenied{path, address}`.
`AcceptAdmin(cur)`, `Pause(cur, scope)`, `Unpause(cur, scope)`: unchanged.

## 8. Deploy-time configuration (`realms/r/core/config.gno`, rewritten per chain by WP-H)
- `initialAdmin` (bootstrap admin = deployer; `admin.transfer` → multisig before `minter.add`),
  `initialTreasury` (separate key), `platformAuthor` (engine-author key for the reserved fingerprints).
- `reservedFingerprints`: genesis, kilim, strata, rubrica, cantiere, giornate (from `docs/engines/README.md`), upload
  (placeholder until WP-F).
- `staticDeniedRealms`: realm paths relative to core's parent (`mint/v1`, `market/v1`, `reader`, `gallery`,
  `engines/{genesis,kilim,strata,rubrica,cantiere,giornate,upload}`, `assets/v1`, `randomness/drand`, `offers/v1`,
  `mint/v2`, `market/v2`).
- Defaults: `fees.CreateFee` 0 (bootstrap sets 1 GNOT), primary/secondary 250 bps, engine cap 500, listing deposit
  407,700 (WP-D re-measures).
