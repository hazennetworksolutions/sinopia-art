# Uploaded collections — design (2026-11-04)

Status: design only, nothing implemented. Scope: let artists sell their own images next to generative ("art as code") collections, with on-chain or IPFS storage, an honest storage badge, creator-assigned tiers and a fair token→artwork assignment, without weakening any existing guarantee (README "Security-audit fixes", "Pre-mainnet core", "Core-v2 review fixes"; reports `sinopia-security-audit.md`, `sinopia-core-v2-review.md`, and the earlier prototype's off-chain audit).

Measured numbers used here come from internal measurement notes (Onyx MVP results, spike results, storage-cost analysis) that are not part of this snapshot. Everything not measured is marked **hypothesis** and has a closing step in §19.

## 0a. Decisions and contract deltas (2026-11-05) — THIS SECTION OVERRIDES THE REST

Status: approved by the user, implementation started. Where this section and later sections disagree, this
section wins. Any further API change must be appended to §0b "API change log" by the realm owner.

Decisions:
- **D1** engine-only on the live sinopia3 core; no core change now. Media-capable engine/v2 goes into the
  pre-mainnet core freeze.
- **D2** pinning: platform-owned Pinata account (OpenSea model, the artist opens no account). The signed-upload
  service (small Cloudflare Worker issuing short-lived Pinata upload URLs) and the co-pin keeper come in a later
  phase once the account exists. **This phase:** IPFS artworks are accepted by CID (the artist may pin anywhere),
  and the wizard offers an optional in-browser upload with the artist's own Pinata JWT (kept in memory only).
  Pinning code sits behind one interface (`chain/pinning.ts`) so the platform provider drops in later.
- **D3** upload engine fee 0 bps.
- **D4** caps: on-chain **SVG ≤ 16,384 B** (WP0: AssertSVG ~30–50k gas/B; 64 KiB SVG exceeds 3B gas),
  on-chain raster ≤ 262,144 B per artwork, ≤ 4 MiB on-chain bytes per store, ≤ 10,000 artworks.
  **D4b (upload review M1, 2026-11-04):** trait caps tightened so every read of the largest store the realm accepts stays
  ≤ 1B test gas (⅓ of the 3B query cap): **≤ 8 trait types** (was 16), **≤ 32 B per value** (was 40), **≤ 100 distinct
  values per type** (was 255), **≤ 255 distinct values per store** (new), tiers ≤ 8, titles ≤ 64 B, names ≤ 20 B (unchanged);
  pages `assets.Artworks` ≤ 20 (was 50), `upload.TraitsBatch` ≤ 20 (was 50), `reader.Cards` ≤ 20 and
  `reader.TraitCounts` ≤ 200 for uploaded collections. The set composition is kept as counters by the writes, so the drop
  table never loops over artworks and cannot become unreadable; the site still refuses to offer the mint whenever it cannot
  read the odds. Worst cases: `realms/r/reader/zz_worst_gas_test.gno` + `scripts/gas-bounds.py`.
- **D5** on-chain types: svg, png, webp, jpeg. IPFS: same plus svg sanitized on display. No gif/avif for now.
- **D6** no ordered / pinned-reserve / buyer-picks modes.
- **D7** hidden-set mode: phase 2.
- **D8 "CS case" presentation:** the set is public on chain by nature, but the **site does not show artworks
  before reveal**. Collection page before Final shows the cover (core placeholder) and the **set composition**
  (tier counts and odds, e.g. "1 Legendary · 4 Epic · …", like a case's drop table). Artworks appear only after
  Final. A small note says the files are verifiable on chain / IPFS.
- **D9** gateways as §12.2; privacy note in the footer/FAQ.
- **D10/D11/D12** testnet: as recommended; no on-chain previews; no mint/v1.1 now (UI uses `upload.Status` to
  warn on a not-ready collection; residual documented).

Contract deltas from WP0 (upload spike, `realms/spike/upload/`):
- `AppendBytes(cur realm, storeID string, idx, offset int64, chunk []byte)` — raw bytes, decoded natively by the
  keeper (1.1M gas / 16 KiB vs 110M via VM base64). MaxChunk = 262,144 B per call (tx body limit ~540 KB raw);
  the wizard batches several calls per tx where the wallet allows.
- `media.CheckImage`: SVG cap 16,384 B (not 65,536).
- `TraitsBatch` / reader trait counts: compute the permutation key K once per call (or use the Settle cache);
  never per token. limit ≤ 50.
- Adapter Manifest `MaxSVGBytes` = 16,384 for the certificate SVG (core TokenURI path).

Work packages for this phase (one owner per file set):
- **R (realms):** WP1 `realms/p/media/v1/*`, WP2 `realms/r/assets/v1/*`, WP3 `realms/r/engines/upload/*`,
  WP4 `realms/r/reader/*` + `realms/r/gallery/*`, WP5 filetests/invariants/bytes, docs `docs/test-vectors/upload-v1.json`.
- **F1 (frontend reads + collector views):** `frontend/src/chain/{upload,ipfs,cid,perm,assertSvg}.ts` (new),
  `chain/schemas.ts`, `chain/realms*.ts` + mock, `config/chain.ts`, `scripts/csp.mjs`, `deploy/chains/*.json`,
  `components/StorageBadge.tsx`, `components/TierChip.tsx`, `components/Art.tsx`, `components/collection/*`,
  `components/token/*`, `components/provenance/*`.
- **F2 (creator wizard):** `frontend/src/app/create/*`, `components/create/*`, `chain/pinning.ts`,
  `chain/uploadTx.ts` (upload write-message builders + plans; does NOT edit `chain/msgs.ts` — the integrator
  merges allowlists), wizard tests.
- Later: WP9 deploy/e2e (integrator), WP10 independent review.

## 0b. API change log
(append here: date, function, old → new, reason)

**2026-11-04, realm owner (WP1–WP5), implemented in `realms/p/media/v1`, `realms/r/assets/v1`,
`realms/r/engines/upload`, `realms/r/reader`, `realms/r/gallery`.** Signatures of §5 are kept; the items below are
clarifications (grammar, JSON shapes) and additions. Details and measurements: `docs/upload-implementation-notes.md`.

media/v1
- `ParseMime("gif")` panics ("gif is not supported"), per D5. `MimeGIF` stays defined (CheckImage can read GIF headers).
- `CheckImage` SVG cap = `MaxSVGBytes` 16,384 (as §0a). WebP: the RIFF size field must equal file size − 8.
- Added: constants `CodecRaw`/`CodecDagPB`, `MaxSVGBytes`, `MaxRasterBytes` (262,144), `MaxIPFSRaw` (1 MiB),
  `MaxIPFSUnixFS` (50 MiB); `MimeName(m)` ("svg"…), `KindName(k)` ("chain"|"ipfs"), `MaxBytes(kind, mime)`,
  `Badge(onchainN, ipfsN)` ("onchain"|"ipfs"|"mixed"|"empty"), `IsHex32(s)`, `Slot(K, artworks, slots, tid)` (the
  single-artwork rule in one place), `Artwork.SlotStart()`. Reason: one definition shared by store, adapter and gallery.

assets/v1
- `AddArtworks` line = exactly `8 + len(traitTypes)` `|`-fields (one value per trait type, "" = none). sha256 must be
  lower-case hex (one spelling). title ≤ 64 B (= engine.MaxTraitLen); trait values ≤ 40 B without leading/trailing
  spaces; size caps per kind: chain svg 16,384, chain raster 262,144, ipfs raw 1 MiB, ipfs dag-pb 50 MiB.
- `NewStore` names: ≤ 20 B, no `:`, no leading/trailing space, unique ignoring case; trait types **Tier, Edition,
  Storage, Status, Artwork are reserved** (the adapter adds those attributes itself). Tiers may use them.
- `AppendBytes(cur, storeID string, idx, offset int64, chunk []byte)` (§0a), `MaxChunk` 262,144. The completing chunk
  runs sha256 + `CheckImage` (for SVG: AssertSVG, ≈0.5 B gas at 16 KiB); `Seal` only checks completeness (cheap).
  Wizard: give the final chunk of an SVG a gas-wanted of ~600M.
- `Truncate(cur, storeID, keep)`: keep 0..n−1; dictionary values first used by dropped artworks stay (owner-paid, small).
- Added reads: `StoreCount()`, `ArtworkJSON(storeID, idx)`, `Composition(storeID)` (JSON), `TierSlots(storeID)`
  (typed). `Store` JSON = `{id, owner, label, state:"draft"|"sealed", createdHeight, sealedHeight, artworks, slots,
  onchainN, ipfsN, onchainBytes, received, complete, nextUpload, badge, traitTypes, tiers}` (`received` = on-chain bytes
  stored, `nextUpload` = index AppendBytes expects, −1 when complete: the wizard resumes from these).
  `Artworks` items = `{index, kind, mime, mimeType, size, have, complete, editions, slotStart, slotEnd, sha256, digest,
  cid, title, tier, traits:[{trait_type,value}]}`; `cid` "" for chain, `digest` "" unless dag-pb.
  `Composition` = `{store, sealed, artworks, slots, tiers:[{name, artworks, slots}], untiered:{artworks, slots},
  traits:[{trait_type, values:[{value, artworks, slots}], none:{artworks, slots}}]}`.

engines/upload
- Manifest: `ParamsSchema` "" (Studio offers no store params; RenderWith with store params fails in qeval anyway).
- `ValidateParams` also refuses a store that is already bound (fail at Create, not only at Bind).
- `TokenArtwork` JSON: the collection id is under **`collection`** (the design's `cid` key is the IPFS CID);
  added `tid, ready, reason, assignment ("shuffled"|"edition"), mimeType, digest, tierSource`. **`uri` is
  `"ipfs://<cid>"` for IPFS art and `""` for on-chain art** (base64 of 256 KiB costs ~1 B gas; read the bytes with
  `TokenImage`/`TokenURI`). Before Final: only `{collection, tid, revealed:false, ready:false, reason}`.
- `Status` JSON adds `state, maxSupply, slots`: `{cid, upload, state, store, bound, ready, reason, badge, settled,
  maxSupply, slots}`.
- `TraitsBatch` = `[{tid, traits:[{trait_type,value}]}]`, burned tokens skipped. Real-name attributes, in order:
  `Tier` (if any), the creator's types (non-empty values, store order), `Edition` "e/E" (if E > 1), `Storage`
  ("On-chain"|"IPFS"). Before Final `[{Status: Unrevealed}]`; Final but not ready `[{Status: Not ready}]`.
  `core.TokenTraits` of a Final collection that is not bound: `[{Storage: "Not bound"}]`.
- `SetComposition` = `{collection, store, ready, reason, set: <assets.Composition>}`.
- `TokenMetadata.properties` = `{collection, store, artwork, edition "e/E", storage "onchain"|"ipfs", cid (ipfs only),
  title, tier, tierSource "creator", assignment, fair}`.
- Token reads on a collection of another engine panic ("does not use the upload engine"); `TokenURI` returns that as
  its error. `StorageBadge`/`Status`/`IsUpload` work for any collection.
- Added (typed, for reader/gallery): `SelfPath()`, `AssetsPath()`, `StoreOf(cid)`, `Readiness(cid) (ready, reason,
  store, badge)`, `Assignment(cid, tid) (ready, slot, edition, media.Artwork)`, `TokenTraitList(cid, tid)`,
  `TraitLists(cid, offset, limit ≤ 500) ([]tid, [][]engine.Trait)` (K computed once per call), `Author()`,
  constants `Reason*`, `MaxTraitsBatch` 50, `MaxTraitLists` 500.

Late additions (same day, gas work): `media.Raw32(hex) (raw, ok)` (one-pass lower-case hex decode);
`assets.ArtworkMeta(storeID, idx)` = `ArtworkAt` without `SHA256/Digest/CID` (cheap form for trait batches; a CID costs
~0.6M gas to encode). `ArtworkAdded.sha256/cid` are the line's own (already canonical) strings.

reader / gallery
- `reader.Cards` / `reader.TraitCounts` use `upload.TraitLists` for upload collections (real names, one K per call);
  new `reader.SetComposition(cid)` and `reader.UploadStatus(cid)` (pass-through). `reader.Art` unchanged.
- gallery: collection page shows storage badge, store line, drop-table composition, red "Not ready" line; token page
  shows on-chain art via `upload.TokenImage`, IPFS as escaped text + sha256, tier line, upload verification steps.

**2026-11-04, integrator (WP9 prep).** No realm API change and no realm code change. Added
`realms/r/engines/upload/z_upload_contract_filetest.gno` (test only): prints every JSON read the frontend parses ("CONTRACT
<name> <json>", 50 lines, golden `// Output:`), read directly by `frontend/src/chain/uploadContract.test.ts`, so a JSON
change fails the filetest first and, once its golden is updated, the frontend test. Frontend side: one allowlist
(`chain/msgs.ts` SPECS ⊇ `CREATOR_SPECS`, `sendRange` for Create's fee), schemas read `received/nextUpload/have/digest/
slotStart/state/maxSupply/slots/tierSource`, `TokenArtwork` Final-but-not-ready → `{revealed:false, notReady:true}`.
Deploy: reader/gallery go to new paths `…/sinopia3/reader2`, `…/gallery2` (profile `deploy/chains/onyx-1.uploads.json`).

**2026-11-04, review fixes (upload review M1, upload review L1; internal upload review).** Realm changes
before the immutable addpkg; nothing was deployed.
- assets/v1: caps per D4b (`MaxTraitTypes` 8, `MaxValueLen` 32, `MaxDictValues` 100, new `MaxStoreValues` 255, `MaxPage`
  20). One store-wide dictionary (a record stores value id + 1; record 95 B, was 103). Composition counters (per tier, per
  value) kept by `AddArtworks`/`Truncate`; names and values JSON-escaped once at write time. `Composition`, `TierSlots`,
  `Store` (incl. `nextUpload`) are O(tiers + values); `Artworks`/`ArtworkJSON`/`Composition` emit the same JSON bytes as
  before. AddArtworks looks values up in a per-call map (was a linear scan). New typed read `CountsJSON(store, idx[],
  edition[])`.
- media/v1: `Artwork` gains `TierJSON`, `TraitsJSON` (escaped by the store; filled by assets reads).
- engines/upload: manifest trait slots follow `assets.MaxTraitTypes` (12 trait types, was 20; fingerprint unchanged);
  `MaxTraitsBatch` 20, `MaxTraitLists` 250; new `TraitJSONLists(cid, off, lim ≤ 20)` and `TraitCounts(cid, off, lim ≤ 200)`
  (JSON; order Tier, creator types, Edition, Storage); token trait JSON built from the escaped parts (same bytes).
- reader: `Cards` ≤ 20 for uploaded collections (`upload.TraitJSONLists`), `TraitCounts` ≤ 200 (`upload.TraitCounts`).
- Measured (test VM, worst store at the new caps): every read ≤ 0.83B (was up to 43.8B); AddArtworks 100 lines with 8 × 32 B
  values 0.72B (known values) / 0.96B (all new). Storage: NewStore 7,200 B (2/2) – 9,425 B (8/8), +233 B per record.
- `Status.ready` needs no composition check on chain: the composition is computed from counters and cannot fail; the site
  additionally hides the mint form when it cannot read it.

**2026-11-10, sinopia4 (mainnet plan WP-F, integrated by WP-Z; `docs/mainnet/wp-f-notes.md`, `wp-z-report.md`).** Not
deployed; the live sinopia3 upload set (above) is unchanged. Wave 3 of the rehearsal = `p/media/v2`, `r/assets/v1`,
`r/engines/upload`.
- media/v2: media/v1 minus `image.gno`/`cid.gno`; `CheckImage`, `ParseCIDv1`, `CIDFromDigest`, `IsIPFSURI`, `Raw32`…
  delegate to `p/safe/v2` (the checks core applies to every media engine, I-15). Permute/PermKey unchanged (same keys).
- assets/v1: imports media/v2 + safe/v2; store logic, limits, record encoding and JSON bytes unchanged, **except (WP-Z,
  orchestrator decision): every stored user text — label, trait type and tier names, titles, values — refuses `<`, `>`,
  `&`, `"`, `\`** (`assertPlain`, error `"<field>: may not contain any of <>&\"\\"`; the wizard and the allowlist mirror
  it in `frontend/src/chain/uploadRules.ts` `checkPlain`). Reason: core JSON-escapes upload traits on every per-token
  read (M-30); with these bytes gone the text takes safe/v2's native fast path. Worst store `reader.Cards(20)` 2.16B →
  0.63B, `TraitCounts` 3.60B (200) → 0.72B (50).
- engines/upload: engine/v2 **media engine** (v2.0.0): `core.TokenURI` = the file itself (`data:<mime>;base64,…` or
  `ipfs://<CIDv1>`), `core.TokenCard` = certificate card, `core.TokenMediaInfo`, real trait names through core
  (`TraitTypes(params)` from the sealed store), **T14 closed by core**: `CheckLaunch` refuses a Launch of an unbound /
  unsealed / slot-mismatched collection; **upload review I2 SetPayees residual closed**: core's static deny list refuses
  `engines/upload` and `assets/v1` as payees at Create and SetPayees (the adapter's Bind payee check is gone);
  **upload review I6**: `TokenArtwork.mimeVerified` (true = on-chain, type checked; false = IPFS, the creator's claim; the token
  page says which); **M-4**: `TokenMetadata.image` written raw, no out-of-gas at 256 KiB. The v2 card fingerprint
  `0e414b46…7d34efd1` is **reserved in core's source** (`config.gno`, I-14): only the platform author key registers it.
  `upload.TokenURI`/`TokenImage` are thin wrappers of core (read core). Every cid argument accepts `"c/<cid>"` (K-1).
- reader/gallery (WP-D): read upload art and traits **through core only** (no import of upload/assets); reader
  `SetComposition`/`UploadStatus` removed (call the adapter); media page caps `Cards` 20, `TraitCounts` 50.
- mint/v1 `Launch` has a trailing `mode` argument (`""` = commit–reveal, `"open"`); the wizard sends `""`.
- Still open (site side, unchanged): upload review I7 (visitor memory/cache), upload review L2 (IPFS availability is a site probe only).

## 0. Recommendation in one paragraph

Implement uploaded collections **as an engine**, with no change to `r/core`, `mint/v1` or `market/v1` and no new core namespace:
- a pure package `p/<ns>/sinopia/media/v1` (CID parsing, image header checks, salt-keyed permutation);
- an immutable asset-store realm `r/<ns>/<sub>/assets/v1` (per-creator stores, chunked on-chain bytes or IPFS CIDs plus sha256, creator traits and tiers, irreversible `Seal`);
- an immutable engine adapter `r/<ns>/<sub>/engines/upload`. It registers with core like genesis, binds one sealed store to one Draft collection, renders the assigned artwork, computes the storage badge and exposes the canonical TokenURI/metadata.

Mint phases, Dutch auction, caps, allowlists, reserves, royalties, the market, the engine fee and the transfer lock until Final all keep working, because they run unchanged through core and mint/v1.

The engine path has two real limits, both caused by immutable core rather than by this design:
- `core.TokenURI` can only return allowlisted SVG ≤ 64 KiB. For PNG/WebP/IPFS tokens it returns an on-chain certificate SVG, not the picture.
- `core.TokenTraits` can only use the trait types the engine declared at registration, so traits come out as fixed slots.

Our own surfaces read the adapter's `TokenURI`/`TokenMetadata` and are unaffected. Removing the limits for third-party readers needs a media-capable engine/v2 in a new core (`sinopia4`). That is decision D1, best taken together with the pre-mainnet core freeze. Sealed stores are core-agnostic, so they can be reused by a v2 adapter.

## 1. What the code allows (constraints that shaped the design)

| Fact (file) | Consequence |
|---|---|
| `core.TokenURI` = `data:image/svg+xml;base64,` + `renderToken` → `engine.CheckSVG` = `safe.AssertSVG(svg, manifest.MaxSVGBytes ≤ 65536)` (`r/core/tokens.gno`, `p/safe/v1/svg.gno`). The allowlist has no `image`; `href` must be `#id`; attribute values cannot contain `:`. | Through core only allowlisted SVG can be the art. PNG/WebP cannot be embedded and `ipfs://` cannot be referenced. |
| Before Final, core returns its own placeholder and `Status: Unrevealed` and never calls the engine (`TokenURI`, `tokenTraits`). | The pre-reveal secrecy of the assignment is enforced by core for free. |
| `RegisterEngine` copies `Manifest` once; `ValidateTraits` checks types against that copy (`r/core/engines.go`, `p/engine/v1`). `MaxTraits` 32, `MaxTraitLen` 64. | One upload engine can only expose a fixed set of trait type names. Per-collection adapters are rejected (one addpkg per collection, which design §2.3 explicitly avoided). |
| Engine methods run with the adapter's authority. Engine code runs on a tx path only in `CreateCollection` (`ValidateParams`) and in `RegisterEngine` (I-12). | The adapter may read anything; it must never write in `ValidateParams`/`Render`/`Traits`. Binding is a separate crossing call. |
| `RenderWith(id, params, seed)` / `TraitsWith` are public and take any seed, with `CollectionID "0"`. Registration renders `SampleInput()` (`CollectionID "0"`, params ""). | The adapter must never derive an assignment from `Input.Seed` alone. With `CollectionID "0"` or params "" it must not call core (`mustCollection("0")` would panic and make `Register` fail). |
| Collection params are fixed at `CreateCollection` (≤ 1024 chars, `AssertText`); there is no setter. `AbortLaunch` returns to Draft only with 0 mints. | `params = "store:<id>"` pins the store for the collection's life. "Draft" means no token was ever minted. |
| `core.Info(cid)` (typed) gives creator, engineID, params, state, maxSupply. The salt is only in `core.Provenance(cid)` JSON (`"salt":"<hex>"`, after Final). | The adapter gets the salt by reading `Provenance` (lazy) or caches it once with `Settle`. |
| Storage: 100 ugnot/B. A new avl key ≈ 2.0 KB. Values packed in one string ≈ 1 B/B. Freed storage refunds the signer that frees it. | Records are packed in buckets and bytes go in large segments. Only the owner can free Draft data, so refunds go to the payer. |
| gnoweb `sanitize.ImageURL` accepts `data:image/{svg+xml,png,jpeg,gif,webp}` and http(s), not `ipfs:`. gnoweb `img-src` allows `data:` (spike D1). | The gallery can show on-chain raster art inline. IPFS art is text only (no remote images, first audit M4). |
| qeval returned a 1 MiB answer (spike A7). Genesis `Register` 155.3M gas, `VerifyEngine` ~347M gas worth of work inside the query limit. | A 64 KiB data URI per read is fine; heavier batch reads must be paged. |
| Frontend CSP (`frontend/scripts/csp.mjs`): `img-src 'self' data:`, `connect-src` = RPC + indexer only. The frontend has no creator calls at all (`chain/msgs.ts` SPECS: Mint, Approve, List, Buy, Cancel, UpdatePrice). | The creator wizard is new work. CSP gains `blob:` and the configured gateways only. |

## 2. Options evaluated

**A. Upload engine, no core change (recommended).** Described in §3–§10.
- Pros: zero risk to the audited ledger; no redeploy; existing collections and markets untouched; ships on sinopia3.
- Cons: the two limits above.

**B. New collection kind inside core (sinopia4).** Core would store assets, return `data:image/png` / `ipfs://` from `TokenURI`, hold creator trait types and compute the badge.
- Pros: canonical TokenURI for every consumer; one read surface.
- Cons: core grows by an asset store (hundreds of lines in the immutable, most-reviewed package); a new r/ namespace (core, mint, market, engines/genesis, reader, gallery all import core's path); a re-review of core; the media allowlist frozen inside core forever; Onyx test collections stranded on sinopia3. Not recommended: it puts storage policy into the ledger.

**C. Small generic core extension (candidate for sinopia4 if D1 = yes).** A `p/engine/v2` with an optional `Media(in) (mime, uri string)` and per-collection `TraitTypes(params)`. Core validates (SVG → AssertSVG; png/webp → magic + dims + size cap; `ipfs://` → CIDv1 grammar) and exposes a typed `Salt(cid)`. All upload logic stays in the adapter and store from option A.
- Removes both limits with maybe +150 lines in core.
- If D1 = yes, do C, not B, and reuse sealed stores.

**Rejected variants.**
- One engine adapter per collection (addpkg per drop, inert approval on mainnet, code review L3 fingerprint collisions).
- Binding inside `ValidateParams` (writes on an engine path, which breaks the I-12 spirit; `ValidateParams` also runs on read paths).
- Off-chain metadata JSON as the trait source (OA B1: rarity breaks when IPFS is slow; the chain cannot count it).
- http(s) URIs (no integrity, tracking pixels, OA S3).
- "Folder CID + index" (OA B6 BaseURI confusion).

## 3. Components and package map

| Package | Kind | Holds | Imports |
|---|---|---|---|
| `p/<ns>/sinopia/media/v1` | pure | constants, `ParseCIDv1`, `CIDFromDigest`, `CheckImage` (PNG IHDR / WebP VP8,VP8L,VP8X / JPEG SOFn / GIF LSD dims; SVG via `safe.AssertSVG`), `PermKey`, `Permute`, typed views `Artwork`, `StoreInfo` | `p/safe/v1` |
| `r/<ns>/<sub>/assets/v1` | immutable realm, not private, no coins | stores, packed artwork records, trait dictionaries, byte log | media/v1, safe/v1, `p/nt/avl/v0` |
| `r/<ns>/<sub>/engines/upload` | immutable adapter, not private, no coins | bindings `store ↔ cid`, cached perm keys | core, assets/v1, media/v1, engine/v1, safe/v1 |
| `r/…/reader`, `r/…/gallery` | private, redeployed in place | none | + engines/upload, assets/v1 |

Import direction stays acyclic: p/ ← core ← {mint, market, engines/*}; assets/v1 imports no realm; engines/upload ← {reader, gallery}. Core imports none of them.

## 4. Storage layout and limits (assets/v1)

```
type store struct {
  id          int64
  owner       address           // creator wallet (IsUserCall only)
  label       string            // ≤ 64, AssertText
  state       int               // Draft=0, Sealed=1
  traitTypes  []string          // ≤ 16, each ≤ 20 chars, no '|' ':'; order = slot order
  tiers       []string          // ≤ 8, each ≤ 20, ordered low→high (e.g. Common…Legendary); may be empty
  dict        [16][]string      // per trait type: distinct values (≤ 255 per type, each ≤ 40)
  n           int64             // artworks
  slots       int64             // Σ editions
  onchainN, ipfsN int64
  onchainBytes int64
  logLen      int64             // bytes in the byte log
  records     avl.Tree          // PadInt(idx/64) -> packed string of 64 fixed records
  titles      avl.Tree          // PadInt(idx/64) -> concatenation of u8-len-prefixed titles (scan ≤ 64)
  log         avl.Tree          // PadInt(seg) -> string ≤ SegmentBytes (raw bytes; SVG as text)
  sealedHeight int64
}
var stores avl.Tree // PadInt(id) -> *store ; storeCount int64
```

Fixed record (95 B):
- `kind u8` (1 chain, 2 ipfs-raw, 3 ipfs-unixfs) · `mime u8` (1 svg, 2 png, 3 webp, 4 jpeg, 5 gif)
- `size u32` · `have u32` (bytes received; = size when complete; ipfs: = size at add)
- `editions u32` · `slotEnd u32` (prefix sum, exclusive) · `logOff u32` (chain only)
- `tier u8` (0 = none, else 1-based) · `traits [16]u8` (dict index + 1, 0 = none)
- `sha256 [32]` (of the file bytes) · `digest [32]` (dag-pb root digest for unixfs, zero otherwise; a raw CID is derived from sha256)

Limits (constants, hypothesis until WP0/WP5 measurements):

| Constant | Value | Why |
|---|---|---|
| `MaxArtworks` | 10,000 | = core `MaxSupplyCap` |
| `MaxSlots` | 10,000 | Bind requires `slots == maxSupply` |
| `MaxEditions` | 10,000 | |
| `MaxTraitTypes` / `MaxTiers` / `MaxDictValues` | 16 / 8 / 255 | manifest slots, u8 indexes |
| `MaxOnchainBytes` | 65,536 per artwork | = `engine.MaxSVGBytes`; one-or-few-tx upload, qeval-friendly (D4) |
| `MaxStoreOnchainBytes` | 4 MiB per store | bounds one store at ~430 GNOT of deposit (D4) |
| `MaxChunk` | 16 KiB raw per `AppendBytes` | hypothesis, WP0 measures base64-decode gas |
| `SegmentBytes` | 32 KiB | 2 KB key overhead ≈ 6% |
| `MaxBatch` | 100 records per `AddArtworks` | |
| `MaxIPFSRawBytes` | 1 MiB (single raw block, CID = sha256) | |
| `MaxIPFSBytes` | 50 MiB (UnixFS) | declared; the frontend enforces it while streaming |
| `MaxDim` | 4096 px per side | decompression-bomb guard for on-chain raster |

## 5. Gno API

### 5.1 `p/<ns>/sinopia/media/v1`

```go
package media
const (
  KindChain = 1; KindIPFSRaw = 2; KindIPFSUnixFS = 3
  MimeSVG = 1; MimePNG = 2; MimeWebP = 3; MimeJPEG = 4; MimeGIF = 5
  MaxDim = 4096
  PermDomain = "art|upload|perm|v1|" // under safe.Domain "art"
)
type Artwork struct {           // plain data, crosses realm boundaries as a copy
  Index int64; Kind, Mime int; Size, Have, Editions, SlotEnd int64
  SHA256, Digest, CID, Title, Tier string; Traits []string; Complete bool
}
type StoreInfo struct {
  ID string; Owner address; Label string; Sealed bool; SealedHeight int64
  Artworks, Slots, OnchainN, IPFSN, OnchainBytes int64
  TraitTypes, Tiers []string
}
func MimeType(m int) string                          // "image/png" …
func ParseMime(s string) int                          // "svg"|"png"|"webp"|"jpeg"|"gif" -> const; panics otherwise
func ParseCIDv1(s string) (codec int, digestHex string, err error) // multibase 'b', base32 lower, v1, codec 0x55|0x70, mh 0x12 0x20; CIDv0/uppercase/other hashes refused
func CIDFromDigest(codec int, digestHex string) string
func CheckImage(mime int, data string) (w, h int, err error)        // magic + header dims ≤ MaxDim; SVG: safe.AssertSVG(data, 65536)
func PermKey(cid, salt string) string                // safe.Sha256Hex(PermDomain + cid + "|" + salt)
func Permute(keyHex string, n, x int64) int64        // bijection on [0,n), §7
```

### 5.2 `r/<ns>/<sub>/assets/v1`

Every write: `assertNoDeposit`; `cur.Previous().IsUserCall()` required (the owner is a wallet); owner-only; Draft-only unless noted; events for the indexer and pin keeper.

```go
func NewStore(cur realm, label, traitTypes, tiers string) string
  // traitTypes/tiers: '|'-separated; returns storeID. Event StoreCreated{store, owner}.
func AddArtworks(cur realm, storeID, batch string) string
  // batch: ≤100 lines "\n"-separated; each line "kind|mime|size|sha256|cid|editions|tier|title|v1|…|vN"
  //   kind "chain"|"ipfs"; cid "" for chain; ipfs: ParseCIDv1, raw codec ⇒ digest must equal sha256
  //   (chain-verified binding), dag-pb ⇒ digest stored; tier "" or one of tiers; values "" or ≤40 chars;
  //   no duplicate sha256 inside the store (use editions instead).
  // returns "first-last". Event ArtworkAdded{store, idx, kind, mime, size, sha256, cid, editions, tier} per line.
func AppendBytes(cur realm, storeID string, idx, offset int64, chunk string)
  // only for the lowest incomplete chain artwork; offset == have (resume = read Have);
  // chunk = base64 (raster) or raw UTF-8 text (svg), decoded ≤ MaxChunk; on have == size:
  // sha256 == declared, CheckImage ok, else panic (tx reverts, nothing stored). Event ArtworkComplete{store, idx}.
func Truncate(cur realm, storeID string, keep int64)
  // drops artworks ≥ keep, cuts the byte log back, frees storage → refund to the owner (signer).
func Seal(cur realm, storeID string)
  // requires n ≥ 1 and every artwork complete; irreversible. Event StoreSealed{store, artworks, slots, onchainN, ipfsN, onchainBytes}.

// reads (pure; public before any sale — the set is public by design, D8)
func Store(storeID string) string                         // JSON incl. badge
func Info(storeID string) media.StoreInfo
func Artworks(storeID string, offset, limit int64) string // JSON, limit ≤ 50
func ArtworkAt(storeID string, idx int64) media.Artwork
func ArtworkBytes(storeID string, idx int64) string       // raw bytes, "" until complete or for ipfs
func ArtworkDataURI(storeID string, idx int64) string     // "data:<mime>;base64,…", "" for ipfs
func SlotArtwork(storeID string, slot int64) (idx, edition int64) // binary search on SlotEnd
func Render(path string) string                           // minimal; links to the gallery
```

### 5.3 `r/<ns>/<sub>/engines/upload` (engine/v1 adapter)

```go
type impl struct{}  // zero-size, declared here (borrow rule #1)
func (impl) Manifest() engine.Manifest
  // Name "Sinopia Upload", Version "1.0.0", License "artist's own", Author = platform engine key,
  // TraitTypes = ["Creator tier","Artwork","Edition","Storage","Trait 1",…,"Trait 16"] (20),
  // Living false, MaxSVGBytes 65536, FeeBps = D3 (fixed forever at Register).
func (impl) ValidateParams(p string) error
  // "" ok (registration); else exactly "store:<id>", store exists and is Sealed, and
  // store.Owner == unsafe.OriginCaller() (art theft guard; reads fail in qeval: intended). No writes.
func (impl) Traits(in engine.Input) []engine.Trait  // §8; [] for params "" / CollectionID "0"
func (impl) Render(in engine.Input) string          // §10.1; never calls core for params "" / CollectionID "0"

func Register(cur realm) string                     // core.RegisterEngine(cross(cur), impl{}); anyone, once
func Bind(cur realm, cid string)
  // caller == core creator == store owner; core state Draft; Info.EngineID == this realm;
  // params == "store:<id>"; store Sealed; store not bound elsewhere; Info.MaxSupply == store.Slots;
  // primary and royalty payees ≠ assets/v1 and ≠ this realm (first audit L5). Event StoreBound{store, cid}.
func Unbind(cur realm, cid string)                  // creator, core state Draft only. Event StoreUnbound.
func Settle(cur realm, cid string)                  // anyone, after Final; caches K; idempotent. Event Settled{cid, key}.

// reads — every token read returns core's placeholder / "Unrevealed" before Final
func IsUpload(cid string) bool
func Status(cid string) string        // {cid, upload, store, bound, ready, reason, badge, settled}
                                      // reason ∈ not-upload|no-store|store-not-sealed|unbound|bound-elsewhere|supply-mismatch|ready
func StorageBadge(cid string) string  // "computed"|"onchain"|"ipfs"|"mixed"|"unbound"
func TokenArtwork(cid, tid string) string // {revealed, store, artwork, slot, edition, editions, kind, mime, size, sha256, cid, uri, tier, title, traits:[{trait_type,value}]}
func TokenURI(cid, tid string) (string, error)   // canonical art URI: data:<mime>;base64,… | ipfs://<cidv1>
func TokenMetadata(cid, tid string) string       // §10.2
func TokenImage(cid, tid string) string          // data URI for chain artworks, "" for ipfs
func TokenTraits(cid, tid string) string         // real type names
func TraitsBatch(cid string, offset, limit int64) string // ≤ 50 tokens, K computed once
func SetComposition(cid string) string           // slots per tier / trait value over the planned set
func Render(path string) string
```

Adapter state:
- `bound avl: storeID -> cid`, `byCID avl: cid -> *binding{store string; key string}`, about 4 KB per Bind (creator pays);
- `Settle` adds 64 B.

### 5.4 reader / gallery (private, in place)

- `reader.Cards`: when `upload.IsUpload(cid)`, traits come from `upload.TraitsBatch` (real names).
- `reader.TraitCounts` for upload collections pages through `TraitsBatch`. New `reader.SetComposition(cid)` passes through.
- `reader.Art` stays `core.TokenURI` (no behaviour change).
- `gallery` token page for upload collections:
  - on-chain art via `upload.TokenImage` through `sanitize.ImageURL`;
  - IPFS as plain text `ipfs\://…` + sha256, never a remote image;
  - a storage badge line, "Tier assigned by the creator", and the verification steps from §7.
- Collection page: store line, set composition, `Status` warning if not ready.

## 6. State machines

Store (assets/v1):
```
Draft --AddArtworks/AppendBytes/Truncate--> Draft --Seal--> Sealed   (no way back; bytes and records immutable)
```
Artwork in Draft: `declared` → (chain: `AppendBytes`…) → `complete`. IPFS artworks are complete at add. `Seal` requires every artwork complete.

Binding (adapter), overlaid on core's machine:
```
core Draft:   unbound --Bind--> bound --Unbind--> unbound      (only while core says Draft)
core Scheduled/Minting/Closed: binding frozen (Bind/Unbind refuse)
core Final:   bound --Settle (optional, anyone)--> bound+settled
```
Ready = bound ∧ store sealed ∧ supply match. The frontend shows mint UI only when `Status.ready`.

Creator tx order (frontend, multi-message where shown):
1. `NewStore` → `AddArtworks`×k → `AppendBytes`×m (batched, resumable).
2. IPFS only: pin + gateway verification (off-chain gate).
3. `Seal`.
4. One tx: `mint.Create(…, "upload engine", "store:<id>", maxSupply = slots, …, expectedCID)` + `upload.Bind(cid)` + `mint.AddPhase`×1..3.
5. Existing Launch / beacon / reserve / sale / reveal flow.
6. After Final, `upload.Settle(cid)` (automatic, optional).

## 7. Fairness: token → artwork assignment

- **Frozen before sale.** The store is sealed before `Bind`. `Bind` happens only in core Draft (which means no token was ever minted). Core params pin `store:<id>` forever. So the set, its order, tiers, traits and editions are fixed before `Launch`, before the creator commitment and before any mint.
- **Slots.** Artwork i occupies slots `[slotEnd(i-1), slotEnd(i))`; `slots = Σ editions = maxSupply` (checked at Bind).
- **Key.** `K = media.PermKey(cid, salt)`. The salt comes from commit–reveal v2 (creator + beacon/provider + mint entropy) and exists only at Final.
- **Assignment.** `slot(tid) = Permute(K, slots, tid-1)`; `(artwork, edition) = SlotArtwork(store, slot)`; edition = position inside the artwork's range + 1.
- **Single-artwork stores (1/1, editions).** No permutation: `slot = tid-1`, edition = tid ("Edition 3 of 50").
- **Permute (4-round Feistel with cycle walking, exact spec for Gno and TS):**
  ```
  if n == 1: return 0
  b = bitlen(n-1); if b < 2: b = 2; if b odd: b++ ; h = b/2 ; mask = 2^h - 1
  loop: L = x >> h ; R = x & mask
        for r in 0..3: F = uint64(first 8 bytes of sha256(K + "|" + r + "|" + R)) & mask ; (L, R) = (R, L xor F)
        x = (L << h) | R
        if x < n: return x            // terminates: the cycle returns below n; expected ≤ 4 walks (2^b < 4n)
  ```
  This is a bijection: every minted token gets a distinct slot. Unsold supply leaves random slots unassigned. A burn keeps its assignment. Cost ≤ ~16 sha256 per lookup.
- **Snipe resistance.**
  - Before Final, core shows one placeholder for every token and never calls the engine.
  - Every adapter token read checks `core.Info(cid).State == final`.
  - `RenderWith`/`TraitsWith` use `CollectionID "0"`, so they only ever produce the generic card.
  - `Render` also checks `in.Params == Info.Params` and `in.Seed == safe.Seed(cid, tid, salt)`, so only core's real call yields art.
  - Tokens are locked until Final (I-11), so nobody trades on partial knowledge.
- **Same guarantees and labels as generative.**
  - 2/2 or beacon-only + beacon launch ⇒ `FairLaunch` true ("fair launch").
  - Creator-only (no beacon configured) ⇒ not fair, same text (first audit M2).
  - The creator reserve (beacon launches only) gets shuffled slots like everyone else, so the creator cannot keep the Legendary.
- **1/1 and small editions.**
  - A 1/1 is `maxSupply 1`, one artwork. Use the shortest reveal window (1,017 blocks).
  - The sale sells out at once → Closed → the creator reveals immediately (wizard prompt) → the beacon reveals → Final within minutes.
  - If the creator is silent, the result is beacon-only at the grace period.
  - The lock is the same as for generative and is bounded.
  - The site shows the known artwork pre-sale ("this is the only artwork of this collection").
- **"Pick a specific piece"** sales are not supported in v1: either one collection per piece (create fee + ~2.3 GNOT deposit each) or a future mint/v2 (D6).
- **Salt access.** The lazy path parses `"salt":"…"` from `core.Provenance(cid)`. JSONWriter escapes `"` in every string, so the 8-byte pattern cannot be forged by a secret. `Settle` caches K once to save gas. Both give the same K, so the art never changes.

## 8. Traits and tiers

- The creator defines ≤ 16 trait types, an ordered tier list (≤ 8, e.g. Common, Uncommon, Rare, Epic, Legendary), and per artwork a tier, values and editions. Everything is frozen at Seal.
- Set composition (slots per tier and value ÷ slots) is public and immutable before the sale. The site shows it as "1 of 100 slots is Legendary (creator-assigned)".
- After Final the site also shows the minted distribution (`TraitsBatch`).
- Adapter reads (`TokenTraits`, `TokenMetadata`, `TraitsBatch`) use the real type names, plus `Tier`, `Edition`, `Storage` and `properties.tierSource = "creator"`.
- `core.TokenTraits` (engine/v1 slots, limit of option A): `Creator tier` = tier; `Artwork` = title or `#<idx+1>`; `Edition` = "e/E" when E > 1; `Storage` = "On-chain"|"IPFS"; `Trait k` = "<Type>: <Value>" (≤ 20 + 2 + 40 ≤ 64).
- Generative collections keep engine-computed traits and say so ("Traits computed by the engine from the seed").
- Label rule, frontend everywhere: a "Creator-assigned" chip next to every tier and rarity number of an upload collection; "Engine-computed" for generative.

## 9. Storage badge

Computed by `upload.StorageBadge(cid)` from what the sealed store actually holds:
- `computed`: the collection's engine is not this adapter (any generative engine). Core renders the art on chain, true by construction.
- `onchain`: `ipfsN == 0`. Every artwork's bytes are in assets/v1 and were hash- and format-checked at upload.
- `ipfs`: `onchainN == 0`.
- `mixed`: both > 0.
- `unbound`: an upload collection that is not ready (red; mint hidden).

A creator cannot make a "chain" record without storing and verifying the bytes, and an "ipfs" record always says ipfs. The prototype's "web link" kind is gone: no http URI is accepted anywhere. Only the platform's configured upload-engine path (chain profile `uploadEngine`) is trusted for these badges. Any other engine is shown as `computed`.

What the site shows:

| Kind | Badge | Tooltip | Art shown from | Extra line |
|---|---|---|---|---|
| Generative | **Computed on-chain** | The art is generated by on-chain code from the revealed seed; nothing to host. | `core.TokenURI` | "Traits computed by the engine" |
| Upload, on-chain | **On-chain** | Every file is stored in the chain itself (N files, X KB); nothing to host, nothing to expire. | `upload.TokenImage` (SVG also via core) | "Tiers assigned by the creator" |
| Upload, IPFS | **IPFS · hash-locked** | Files live on IPFS; the chain stores each file's sha256 and CID, so they cannot be swapped. Availability depends on pinning. | gateway fetch, sha256-verified | "Availability: verified now via <gateway>" or "not reachable from configured gateways" (live check by this site, not a chain claim) |
| Upload, mixed | **Mixed** (n on-chain · m IPFS) | as above, per token | per token | per-token Storage chip |
| Not ready | **Not ready** (red) | The artwork set is not locked to this collection; do not mint. | none | mint button hidden |

## 10. Rendering, TokenURI and metadata

### 10.1 What `Render` returns to core (core.TokenURI)
- Chain + SVG artwork: the stored SVG. It passed `AssertSVG` at upload, and core re-checks it.
- Chain raster, or IPFS: a certificate SVG (allowlisted, ~1–2 KB, `safe.XMLEscape` for text). It shows: collection name, `#tid`, artwork title, "Legendary — creator tier", "PNG · 48.2 KB · stored on-chain" or "IPFS · bafkrei…", "sha256 9f86d0…", "full image: <adapter> TokenURI".
- Params ""/CollectionID "0", or any failed consistency check: the generic "Sinopia Upload" card. This is also the registration sample, so the fingerprint is unique (code review L3 OK).

### 10.2 `upload.TokenMetadata`
```json
{"name":"<Collection> #<tid>","description":"<collection description>",
 "image":"data:image/png;base64,…" | "ipfs://bafkrei…",
 "image_mime":"image/png","image_sha256":"<hex>","image_size":48213,
 "attributes":[{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Background","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}],
 "properties":{"collection":"<cid>","store":"<id>","artwork":17,"edition":"2/5","storage":"ipfs","tierSource":"creator","assignment":"shuffled"|"edition","fair":true}}
```
- Written with `safe.JSONWriter`.
- Before Final: `image` = core placeholder, `attributes` = `[{"trait_type":"Status","value":"Unrevealed"}]`.
- Wallets and indexers: the gateway-independent `ipfs://` URI plus sha256.
- A future `c/<slug>` wrapper (design §2.5.8) must call `upload.TokenURI/TokenMetadata` for upload collections. Adena support stays open question S-2.

### 10.3 gnoweb
- `data:image/png|webp|svg+xml` inline (allowed by `sanitize.ImageURL`, gnoweb `img-src data:`).
- IPFS: text only, no remote images (first audit M4).
- Every creator string goes through `plainText`.

## 11. Costs (shown before the first signature)

Deposit = bytes × storage price (100 ugnot/B on Onyx, read from the chain profile; re-measure if it changes, the code review L2 lesson). Estimates, to be locked by `z_bytes_upload_*` filetests:

| Item | Bytes | GNOT |
|---|---|---|
| NewStore | ~3.5 KB | ~0.35 |
| per artwork record (+ title, new dict values) | ~100–150 B + 2 KB per 64 records | ~0.013 + 0.2/64 |
| on-chain bytes | size × ~1.065 (32 KiB segments) | 10 KB ≈ 1.07; 64 KiB ≈ 6.98 |
| Bind / Settle | ~4 KB / ~0.1 KB | ~0.4 / ~0.01 |
| standard (measured): Create deposit + create fee + Launch | 2,341,400 ugnot + 1 GNOT + ~0.24 | ~3.6 |

Examples:

| Collection | Total |
|---|---|
| 1/1 on-chain 40 KB PNG | ≈ 8.7 GNOT |
| 100 IPFS artworks | ≈ 5.6 GNOT |
| 100 on-chain 8 KB SVGs | ≈ 92 GNOT |
| 10,000 IPFS artworks | ≈ 160 GNOT (records dominate) |

Sealed data is never freed, so its deposit is the price of permanence. Draft data freed by `Truncate` refunds the owner, because only the owner can sign it.

Gas: upload txs are deposit-dominated (Onyx 1 ugnot/1000 gas). Per-tx gas for 16 KiB chunks and 100-record batches is a hypothesis (WP0). The wizard sizes chunks and multi-message batches from measured numbers and computes each message's `max_deposit` from its byte count.

## 12. Off-chain: IPFS pinning, gateways, CSP, fetch and verify, upload UX

### 12.1 CIDs
- The browser computes the CID before any upload.
- Files ≤ 1 MiB: raw-leaf CIDv1 (`bafkrei…`, codec 0x55). The CID's digest is the file's sha256, and assets/v1 verifies that on chain.
- Larger files: UnixFS CIDv1 (`bafybei…`) plus the separate sha256 of the bytes.
- The pinning service receives a CAR built client-side, so it cannot change the CID. CIDv0 is converted to v1.

### 12.2 Pinning and gateway options (no server work in O1/O2)

| Option | How | Cost (as of 2025, verify) | Ops | Risk |
|---|---|---|---|---|
| **O1 (recommended)**: creator pins (BYO key) + platform co-pin keeper | The wizard uploads the CAR with the creator's own Pinata/Filebase/Storacha credentials (kept in memory only). A scheduled GitHub Action (platform account secret) reads `StoreSealed`/`StoreBound`/`ArtworkAdded` from the indexer and pins every CID through the provider API (IPFS Pinning Service API). The platform's dedicated gateway serves co-pinned content. | free tiers ~1–5 GB; paid ~$10–20/month for 100 GB–1 TB | none on our servers; one paid account (D2) | pinning outage → fallback gateways; creator unpins → keeper copy remains |
| **O2**: Storacha (Filecoin-backed) | The creator logs in by email in the browser (w3up client, UCAN), uploads the CAR to their own space; the keeper co-pins as in O1. | free 5 GB, paid tiers | none | young ecosystem, API churn |
| **O3**: own kubo node + nginx gateway | kubo on a server, gateway limited to our pins | disk + bandwidth only | **needs your explicit approval** (shared production machines), GC, monitoring, abuse/DMCA handling | single point of failure; ops load |

Gateways in the chain profile (`ipfsGateways`, ordered): the platform's dedicated gateway (O1), then public gateways (`ipfs.io`, `dweb.link`, `w3s.link`, `trustless-gateway.link` for `?format=raw`). Never `cloudflare-ipfs.com` (shut down, OA S4). Because every byte is hash-checked, a gateway cannot substitute content; it can only be slow or unavailable.

### 12.3 Frontend fetch and verify (`chain/ipfs.ts`)
- `fetchVerified({cid, sha256, size, mime})`: try gateways in order, at most 4 concurrent, lazy (useInView).
- Timeouts: AbortController 10 s to first byte, 30 s total.
- Raw CIDs: `GET /ipfs/<cid>?format=raw` with `Accept: application/vnd.ipld.raw`. UnixFS: `GET /ipfs/<cid>`.
- Stream with a byte counter and abort above `size`. sha256 via WebCrypto must equal the on-chain value; on mismatch, mark the gateway as bad and try the next.
- After the hash: header sniff (same dims ≤ 4096 rule and same mime as on chain).
- Display:
  - raster → `blob:` URL from `new Blob([bytes], {type: onChainMime})`, revoked on unmount;
  - SVG from IPFS → `sanitizeSvg` → `data:` URI. A blob of SVG would run script if opened as a document in our origin, so it is never a blob.
- Cache: Cache Storage keyed `sha256:<hex>`, immutable, no TTL.
- Gateway URLs never go into `<img src>`. Gateways see the visitor's IP only for platform-chosen gateways (privacy note, D9), never a creator-chosen host (no tracking pixels, OA S3).

### 12.4 CSP (`frontend/scripts/csp.mjs`, from the chain profile)
- `img-src 'self' data: blob:`.
- `connect-src 'self' <rpc> <indexer> <ipfsGateways> <pinningApis>`. Pinning API origins are added only for the providers the wizard supports.
- Unchanged: `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, hashed inline scripts. `deploy/site/check-csp-live.mjs` is extended to assert the new set.

### 12.5 Upload UX (wizard `/create`)
1. Kind: Generative (existing Studio) or Upload.
2. Storage: On-chain (live cost: bytes × price, segment overhead) / IPFS (choose provider; paste key or log in) / per-file override (→ Mixed).
3. Files: drag & drop.
   - Client checks: magic, mime, dims ≤ 4096, size caps.
   - SVG: exact TS port of `AssertSVG`, with a fix-it hint for `style=`, `<image>`, comments.
   - Optional "strip metadata" (EXIF/GPS) before hashing.
   - sha256 + CID computed locally.
4. Traits & tiers: table editor + CSV import, tier order, editions; set-composition preview labelled "creator-assigned".
5. Summary: total deposit, number of txs and signatures, fees, irreversibility of Seal.
6. Upload: batched multi-message txs with progress. Resumable from chain state (`Artworks`, `Have`): the chain, not the browser, is the source of truth.
7. IPFS: pin, then verify every file through two configured gateways (hash match) before Seal is enabled.
8. Seal (typed confirmation) → Create + Bind + phases (one tx) → Launch with the creator secret UX (design §6.5) → reserve (beacon only) → sale.
9. After the sale: reveal prompt; on Final, auto `Settle`.

## 13. Frontend changes (by area)

- `deploy/chains/*.json`: `realms.assets`, `realms.upload`, `uploadEngine`, `ipfsGateways`, `pinningApis`, `storagePriceUgnot`.
- `chain/schemas.ts`: Store, Artwork, Status, TokenArtwork, metadata (zod; malformed data never crashes a page, OA S2).
- `chain/msgs.ts` SPECS + `allowedCalls()`: `NewStore`, `AddArtworks`, `AppendBytes`, `Truncate`, `Seal`, `Bind`, `Unbind`, `Settle`, plus the missing creator calls `mint.Create`, `AddPhase`, `Launch`, `Reserve`, `core.RevealCreatorSecret`, `core.Finalize`, each with `depositCap` from byte counts.
- New `chain/{upload,ipfs,cid,perm,assertSvg,imageHeader,pinning}.ts`. `perm.ts` and `cid.ts` share golden vectors with Gno (`docs/test-vectors/upload-v1.json`).
- Components:
  - `StorageBadge.tsx` (new, from §9 copy);
  - `TierChip.tsx` ("Creator-assigned");
  - `Art.tsx` (raster/blob/IPFS states: loading, verified, mismatch, unavailable);
  - collection "Set" tab (pre-reveal composition and artworks);
  - token page "Verify assignment" (salt → K → slot → artwork → sha256, recomputed from a second RPC like the existing Verify);
  - mint gating on `Status.ready`.
- `/create` route and `components/create/*` (§12.5).

## 14. Security analysis

### 14.1 New threats

| # | Threat | Mitigation |
|---|---|---|
| T1 | Art theft: a stranger sells an artist's sealed store | `ValidateParams`: owner == OriginCaller; `Bind`: caller == creator == owner |
| T2 | Art swap after sale | `Seal` irreversible (immutable, non-private code); params fixed by core; `Bind` only in Draft (0 mints ever) |
| T3 | Same store sold twice | one binding per store; cross-store duplicates detected by the indexer from sha256 in `ArtworkAdded` (site warning) |
| T4 | Sniping rare pieces | Feistel(K from salt), core placeholder before Final, Final check in every adapter read, `CollectionID "0"` card for RenderWith, seed/params consistency check |
| T5 | Pre-reveal leak via side reads | `TokenArtwork`/`TokenImage`/`TraitsBatch` return Unrevealed before Final; the set itself is public by design (D8) |
| T6 | Malicious content | on-chain SVG: `AssertSVG` at upload + at render; raster: magic + dims ≤ 4096 (decompression bombs), `<img>` only; IPFS: hash + header check client-side, SVG sanitized → data:; EXIF strip option |
| T7 | Gateway abuse (tracking, rate limits, wrong bytes, CSP gaps) | configured gateways via connect-src only, img-src has no remote origins, sha256 verification, timeouts, fallback list, immutable cache |
| T8 | Deposit griefing (refund theft, forced payments) | only the owner writes or frees a store; stores are free to create but every byte is paid by its creator |
| T9 | Read gas DoS | O(1) record reads, O(log) slot search, ≤ ~16 sha256 per lookup, paged batches ≤ 50 |
| T10 | Unpinned IPFS content | badge says availability depends on pinning; live check line; co-pin keeper |
| T11 | CID ↔ hash lies (UnixFS) | raw CIDs verified on chain; UnixFS bytes verified client-side against the on-chain sha256 (mismatch = red) |
| T12 | Panicking adapter | core contains it: only reads of upload collections fail; mutators never call the engine (I-12) |
| T13 | Supply ≠ slots | `Bind` refuses; `Status.supply-mismatch` |
| T14 | Unbound launch (scam or mistake) | `Status` red, mint hidden, gallery warning; residual: other clients can still mint; full fix = mint/v1.1 checks `upload.Status` before Launch (D12) |
| T15 | Re-entrant read core→adapter→core fails | WP0 filetest first; fallback = `Settle`-only K (art shows after the first Settle) |
| T16 | Text injection (titles, trait or tier names) | `safe.AssertText`, `|`/`:` refused in names, `JSONWriter`, gallery `plainText` |
| T17 | Illegal content | on-chain data cannot be removed; the site supports a display blocklist in the chain profile; documented policy |

### 14.2 Check against every past finding

| ID | Effect of this design |
|---|---|
| first audit M1, code review M1 | Not reopened: no new reveal order or randomness; the assignment is a pure function of the final salt; `Settle` is permissionless and deterministic (no choice). |
| first audit M2 | Not reopened: creator-only launches stay unfair and labelled; reserves still need a beacon; the creator cannot steer slots. |
| first audit M3 | Kept: on-chain SVG passes `AssertSVG` at upload and again in core; raster is never parsed as markup; IPFS SVG is sanitized client-side. |
| first audit M4 | Kept: no remote images in the gallery; all strings `plainText`; IPFS shown as escaped text. |
| first audit L1 | N/A: no commitments in the new realms. |
| first audit L2 | Unchanged: core pause still gates create and mint; store writes carry no value. |
| first audit L3, code review I1/I2/I3/I8 | Unchanged: the market is untouched. |
| first audit L4 | N/A. |
| first audit L5 | The new realms are not in core's `platformRealms`: `Bind` refuses them as primary/royalty payees; residual for `SetPayees` after Final (frontend refuses). The new realms accept no coins (`assertNoDeposit`). |
| first audit I1–I6, I8, I9 | Unchanged. I6: stores need no fee; spam pays its own deposit. |
| first audit I7 | The adapter is stateful by design; `Living=false` and `VerifyEngine` stay true; immutability comes from sealed-store code. Engine page states "stateful platform engine: art read from sealed stores"; admin `engine.review` after reading the code. |
| code review L2 | Cost formulas read the storage price from the profile; re-measure `z_bytes_upload_*` if it changes. |
| code review L3 | Unique sample, so no collision. A third-party adapter could read our public sealed stores; with D3 = 0 there is no fee to avoid; with a fee this is the documented code review L3 class. |
| code review I4–I7 | Unaffected. |
| H-ENG-1 / I-12 | Adapter `ValidateParams`/`Render`/`Traits` write nothing; the adapter exports no non-crossing mutator; a permanent filetest covers it. |
| RA H-1, M-9 | JSONWriter + plainText for all new strings. |
| OA B1 | Traits come from chain reads, never IPFS JSON. |
| OA B6 | No BaseURI; every token resolves to its own hash-pinned artwork. |
| OA S2 | zod schemas on every new read. |
| OA S3 | img-src stays local; gateways only via connect-src. |
| OA S4 | Timeouts, fallback list, no cloudflare-ipfs. |
| OA S9 | Shuffle keyed by the post-sale salt, not a public seed. |

## 15. Test plan

**Unit, p/media/v1:**
- CID parse accept/reject (raw, dag-pb, v0, uppercase, other multihash, garbage, length).
- `CIDFromDigest` round trip.
- Image headers for every mime incl. truncated and oversized dims.
- `Permute` bijection: full enumeration for n ∈ {1, 2, 3, 4, 5, 7, 8, 127, 128, 129, 1000}; spot checks to 10,000.
- Golden vectors shared with TS.

**Unit, assets/v1:**
- Owner-only, wallet-only, Draft-only.
- Chunk order, resume, size cap, sha mismatch revert, CheckImage revert, AssertSVG reject list (the first audit M3 regress cases).
- Dictionary limits, editions and prefix sums, Truncate + log cut.
- Seal requirements and irreversibility; no-coins; text hygiene; JSON escaping; badge counters.

**Unit, engines/upload:**
- Manifest + `engine.Conformance`; `ValidateParams` grammar and owner check.
- Bind/Unbind rule matrix (each refusal reason); Render card paths (params "", CollectionID "0", RenderWith with real params).
- Placeholder before Final; assignment equals the vectors.
- Edition mode; minted < slots; burn; `Settle` idempotent and only after Final; lazy K == settled K.
- `StorageBadge` for generative/onchain/ipfs/mixed/unbound; metadata JSON shape.

**Filetests:**
- `z_upload_reentry_filetest` (WP0: core.TokenURI → adapter → core.Info/Provenance).
- `z_upload_flow_filetest` (store → seal → Create + Bind → launch → beacon → mint → reveal → Final). Checks: `core.TokenURI` = stored SVG (svg) / certificate (png); `upload.TokenURI` = data/ipfs; market List/Buy with engine fee.
- `z_upload_evil_filetest` (stranger binds, post-seal writes, Bind after Launch, ValidateParams write attempt → readonly, panicking reads contained).
- `z_bytes_upload_*` (deposit per record, per KB, per segment, Bind) to lock §11.

**Invariants (`engines/upload/zz_invariants_test.gno`, same driver style, 3 seeds):**
- U-1: a sealed store's records and bytes hash is constant across all steps.
- U-2: minted tokens map to distinct slots.
- U-3: before Final, every upload read is placeholder/Unrevealed.
- U-4: badge == f(record kinds).
- U-5: the existing I-1..I-13 suites run unchanged and stay green (core untouched).

**Frontend (vitest):**
- perm/cid golden vectors; assertSvg parity with the Gno cases.
- `fetchVerified` (timeout, wrong bytes, oversize, mime mismatch, fallback); CSP output.
- msgs allowlist and deposit caps; wizard resume from chain state.

**Onyx e2e (`e2e-onyx.sh upload…`):**
- Deploy, Register (gas), Claim.
- Measure AppendBytes at 4/16/32/64 KiB and AddArtworks at 10/50/100.
- Collections: 3-artwork on-chain SVG with editions (Dutch phase + allowlist), 1/1 PNG, 20-artwork IPFS (raw CIDs pinned via the D2 provider), mixed.
- Reveal → Final; recompute slots off-chain; gallery pages; live frontend; `check-csp-live`; Cards(50)/TraitsBatch(50) query gas.

## 16. Deploy plan

- No new core namespace. New packages in order:
  1. `p/<ns>/sinopia/media/v1`
  2. `r/<ns>/sinopia3/assets/v1`
  3. `r/<ns>/sinopia3/engines/upload`
- Then `upload.Register()` (anyone; gas measured) and `core.ClaimEngine(<upload path>)` from the engine-author key (TODO mainnet key).
- Optional `engine.review` op (48,800-block timelock now that collections exist).
- Redeploy `reader` and `gallery` in place (private).
- Frontend profile + build + CSP.
- `deploy-onyx.sh`: add the three dirs to the staging list (stage without tests, wait for inert), `pkgaddr.py` addresses, a `check` step for `StorageBadge` on a known cid.
- Mainnet: three more packages in the first approval round (13 total vs the "≤ 10" principle, D10).
- Before `Register`, fix D3 (fee) and the trait-slot count: both are frozen in the manifest.

## 17. Work packages (parallel; one owner per file set)

| WP | Scope | Files (exclusive) | Depends on | Est. |
|---|---|---|---|---|
| WP0 | Spike/measure: re-entrant read, base64 gas per KiB, max arg/tx size on Onyx and in Adena, sha256 gas | `realms/spike/upload/*`, numbers appended to `docs/onyx-mvp-results.md` (section "Upload spike") | — | 1 d |
| WP1 | p/media/v1 + golden vectors | `realms/p/media/v1/*`, `docs/test-vectors/upload-v1.json` | API in §5.1 | 2.5 d |
| WP2 | assets/v1 store | `realms/r/assets/v1/*` (non-filetest tests) | WP1 API (stub OK) | 4 d |
| WP3 | engines/upload adapter | `realms/r/engines/upload/*.gno` (+ unit tests) | WP1, WP2 APIs | 3 d |
| WP4 | reader + gallery | `realms/r/reader/*`, `realms/r/gallery/*` | WP3 API | 1.5 d |
| WP5 | Integration filetests, invariants, storage filetests | `realms/r/engines/upload/z_*_filetest.gno`, `zz_invariants_test.gno`, `z_bytes_upload_*` | WP2, WP3 | 3 d |
| WP6 | Frontend chain layer | `frontend/src/chain/{upload,ipfs,cid,perm,assertSvg,imageHeader}.ts` (new), `chain/schemas.ts`, `chain/msgs.ts`, `config/chain.ts`, `frontend/scripts/csp.mjs`, `deploy/chains/*.json`, `deploy/site/check-csp-live.mjs` | §5 API, vectors | 3 d |
| WP7 | Creator wizard | `frontend/src/app/create/*`, `frontend/src/components/create/*`, `frontend/src/chain/pinning.ts` | WP6 | 5 d |
| WP8 | Collector views | `components/StorageBadge.tsx`, `components/TierChip.tsx`, `components/Art.tsx`, `components/collection/*`, `components/token/*`, `components/provenance/*`, `components/mint/MintBox.tsx` (gating) | WP6 | 3 d |
| WP9 | Deploy + Onyx e2e + docs | the private sinopia3 deploy tool, `e2e-onyx.sh`, `scripts/pkgaddr.py` inputs, `realms/README.md`, `docs/onyx-mvp-results.md` | all | 2 d |
| WP10 | Independent security review of WP1–WP3 + CSP | internal report | WP5 | 1.5 d |

Total ≈ 29.5 agent-days of work. Critical path WP0 → WP1 → WP2/WP3 → WP5 → WP9 ≈ 11–12 days. WP6–WP8 run in parallel once §5 is frozen.

## 18. Open decisions for the user

- **D1** Engine-only on sinopia3 now (recommended), or also schedule option C (media engine/v2 + typed salt) for a sinopia4 pre-mainnet core.
- **D2** Pinning provider (Pinata / Filebase / Storacha) and a paid platform account for the co-pin keeper (GitHub Action, no server). Own kubo node only with explicit server approval.
- **D3** Upload engine fee: 0 (recommended; avoids the code review L3 re-wrap incentive) or 1–2% to fund pinning. Fixed forever at Register.
- **D4** Limits: 64 KiB per on-chain artwork (raise to 256 KiB after measurement?), 4 MiB per store, 10,000 artworks.
- **D5** File types: on-chain svg/png/webp (+jpeg/gif?); IPFS also svg (sanitized), avif?
- **D6** Non-shuffled "ordered" mode, pinned creator-reserve artworks, or buyer-picks-piece (mint/v2). Default: none.
- **D7** Hidden-set mode (commit a root before sale, deliver bytes/CIDs after reveal): phase 2.
- **D8** Confirm the art set is public before the sale (inevitable for on-chain and plain IPFS).
- **D9** Gateway list and the privacy note that the chosen gateways see visitor IPs.
- **D10** Mainnet package count 13 (> 10) and running `engine.review` for the upload engine.
- **D11** Optional small on-chain previews (≤ 8 KB WebP) for IPFS artworks.
- **D12** A small mint/v1.1 that refuses `Launch` for upload collections that are not ready (closes T14).

## 19. Hypotheses to close (owner)

| ID | Hypothesis | Owner |
|---|---|---|
| H-U1 | core → adapter → core read works in qeval and tx | WP0 |
| H-U2 | base64 decode ≤ ~X M gas per 16 KiB | WP0 |
| H-U3 | Onyx tx/arg size and Adena payload accept ≥ 64 KiB | WP0 |
| H-U4 | `Cards(50)`/`TraitsBatch(50)` fit the query gas cap | WP5/WP9 |
| H-U5 | 64 KiB data URI renders in gnoweb | WP9 |
| H-U6 | Deposit table §11 | WP5 |
| H-U7 | Pinning provider accepts client-built CAR with raw leaves and serves `?format=raw` | WP7/D2 |

### Critical files for implementation
- realms/r/core/tokens.gno (TokenURI/renderToken/tokenInput, the constraints the adapter lives within)
- realms/r/core/engines.gno (RegisterEngine, code review L3, manifest copy)
- realms/p/engine/v1/engine.gno (Input/Manifest/limits/Conformance)
- realms/r/engines/genesis/genesis.gno (adapter pattern to follow)
- frontend/src/chain/msgs.ts and frontend/scripts/csp.mjs (tx allowlist, CSP)