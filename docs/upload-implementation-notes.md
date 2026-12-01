# Uploaded collections — realm implementation notes (WP1–WP5, "R")

Running log of the realm side of `uploaded-collections.md` (§0a overrides the rest). API changes are also
appended to that document's §0b. Unmeasured items are marked **hypothesis**.

## Status
- 2026-11-04 done (realm side R: WP1–WP5). Full regression RUN_ID `upload-r-all`: `gno lint` clean, all 32 realm
  packages (28 with tests) `ok`, rc 0. Nothing deployed, no chain tx, no git.
- 2026-11-04 started. Packages: `realms/p/media/v1`, `realms/r/assets/v1`, `realms/r/engines/upload`;
  WP4 additions in `realms/r/reader`, `realms/r/gallery`; vectors `docs/test-vectors/upload-v1.json`.

## Module paths
- `gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v1`
- `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1`
- `gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload`
  (sources name `…/sinopia/…`; `deploy-onyx.sh` rewrites r/ paths to `$SUB`, p/ stays shared. The adapter derives the
  assets path from its own path, so the rewrite keeps them consistent.)

## Files
- `realms/p/media/v1/`: `media.gno` (kinds, types, limits, Artwork/StoreInfo, Badge), `cid.gno` (CIDv1 grammar),
  `image.gno` (CheckImage), `perm.gno` (PermKey, Permute, Slot), `media_test.gno`, `zz_vectors_test.gno` (generated).
- `realms/r/assets/v1/`: `assets.gno` (state, writes), `record.gno` (103-byte packed record, 64 per bucket),
  `reads.gno`, `assets_test.gno`.
- `realms/r/engines/upload/`: `upload.gno` (engine/v1 impl, Bind/Unbind/Settle, resolution), `render.gno` (card,
  certificate), `reads.gno` (token reads, Status, badge, batches), `fixture_test.gno`, `upload_test.gno`,
  `zz_gas_test.gno` (per-op gas, `-print-runtime-metrics` for storage), `zz_invariants_test.gno` (U-1..U-4 + P),
  `z_upload_flow_filetest.gno`, `z_upload_evil_filetest.gno`, `z_bytes_upload_*_filetest.gno` (9 storage scenarios).
- `realms/r/reader/reader_upload_test.gno`, `realms/r/gallery/gallery_upload_test.gno` (+ edits in reader.gno, gallery.gno).
- `docs/test-vectors/upload-v1.json` + its generator `docs/test-vectors/gen-upload-v1.py` (independent Python
  transcription; also writes the Gno table, so Gno = Python = TS).

## Implementation decisions (not spelled out in the design)
- **Where the file checks run.** sha256 + `CheckImage` (AssertSVG for SVG) run in the `AppendBytes` call that
  completes an artwork, not in `Seal`: a store of 100 SVGs could never be sealed in one tx otherwise (0.5 B gas each).
  `Seal` only checks `received == declared on-chain bytes`.
- **Byte log order.** `logOff` = sum of the declared sizes of earlier on-chain artworks, fixed at `AddArtworks`.
  `AppendBytes` requires `logOff + have == received`, which is "lowest incomplete on-chain artwork" in O(1) and keeps
  the log contiguous; `Truncate` cuts the log to the first dropped on-chain artwork's `logOff`.
- **Duplicate sha256** without one avl key per artwork: one sorted string of 32-byte digests per store (`shaIndex`),
  merged once per `AddArtworks` (binary search, one copy). 32 B per artwork.
- **Record** = 103 bytes (design said 95; it forgot `logOff` and counted `traits` short), 64 per bucket with the
  titles (u8-length-prefixed) in the same bucket object.
- **Binding.** `bound: store -> cid`, `byCID: cid -> {store, salt, key}`. `Settle` caches salt and key (both final);
  the lazy path parses `"salt":"…"` from `core.Provenance` (pattern unforgeable: JSONWriter escapes `"`).
- **Render consistency check** = binding exists ∧ params == "store:"+bound store ∧ core says Final, same params, this
  engine ∧ seed == safe.Seed(cid, tid, salt) ∧ 1 ≤ tid ≤ maxSupply. Anything else returns the card.
- **Unbound after Final** (T14 residual): core shows the card, `core.TokenTraits` = `[{Storage: Not bound}]`, upload
  reads `[{Status: Not ready}]`; the collection can never be bound later (not Draft), so its art never appears.
- **TraitLists ≤ 500 typed** (reader.TraitCounts computes K once for the whole page); TraitsBatch JSON stays ≤ 50.
- **first audit L5.** Royalty payees are read from `core.Collection` JSON (no typed getter in core); primary from
  `core.PrimaryPayees`. Refused: `chain.PackageAddress(assets path)` and this realm's address.
- **code review L3 / ENG-M1.** The card SVG lives in the adapter (r/), so a squatter would have to copy it after seeing our
  addpkg; same accepted residual as the engines (deploy: Register right after the adapter is enabled). The upload
  engine's fee is 0, so a fee-free re-wrap gains nothing.

## Measurements (gno v1.7.0 test VM on the test VM, RUN_ID upload-r, 2026-11-04)

Gas = `--- GAS` of one unit test doing only that operation (`zz_gas_test.gno`; empty test = 0.35M). Test-VM gas;
on Onyx add the ≈ 20M cold-load offset per tx found in WP0 (**hypothesis** until a real tx). Bytes = `// Storage:`
of the `z_bytes_upload_*` filetests (locked there) and `-print-runtime-metrics`. 100 ugnot/B.

| Operation | Gas | Deposit | Design §11 / spike |
|---|---|---|---|
| NewStore (2 trait types, 2 tiers) / max header (16, 8) | 3.2M | 6,442 B / 8,748 B (0.64 / 0.87 GNOT) | ~3.5 KB: higher (dictionary + sha-index objects) |
| AddArtworks, 100 IPFS lines, 2 traits | **460M** (951M before the split/hex/event work) | 20,334 B = **203 B/record** | ~100–150 B + 2 KB/64: as designed |
| first record of a store (new bucket) | 10M (filetest total) | 2,875 B | |
| AppendBytes 256 KiB PNG (one call, completes) | **13.2M** | 277,101 B = 1.057 B/B (27.7 GNOT) | ×1.065: confirmed (spike 5.4M harness) |
| AppendBytes completing a 16 KiB SVG (sha + AssertSVG) | **490M** | 16 KiB svg + record = 19,537 B | spike Seal SVG16 494M |
| Seal (any store) | 0.75M | 0 | |
| Bind | 19.8M | +2,967 B in the adapter (0.30 GNOT) | ~4 KB |
| Settle | 14.5M | ≈ +196 B | ~0.1 KB |
| adapter TokenURI, PNG 64 KiB / 256 KiB | **265M / 1.01B** | — | spike 250M / 994M |
| core.TokenURI, stored 16 KiB SVG / PNG certificate | 568M / 53M | — | spike 575M / 22M (tiny certificate) |
| core.TokenTraits (lazy salt) | 23M | — | spike 22.6M |
| TokenArtwork lazy / settled | 29M / 15.6M | — | |
| TokenMetadata (IPFS token) | 30M | — | |
| **TraitsBatch 50** (50 distinct artworks) lazy / settled | **347M / 333M** | — | fits the 3B query cap (H-U4) |
| **TraitLists 500** (= reader.TraitCounts page) lazy / settled | **763M / 749M** | — | fits (H-U4) |
| SetComposition, 100 artworks | 31M | — | |
| components: core.Info 0.6M, core.OwnerOf 0.66M, assets.Info 1.26M, Permute(500) 0.5M, SlotArtwork 1.9M, ArtworkAt 2.4M, core.Provenance 10.6M | | | |

Full flow filetest (store → Create+Bind → beacon launch → paid mint → 2/2 reveal → Settle → market List/Buy): 674M
test gas in total.

Wizard gas-wanted (test gas + 20M + margin, **hypothesis** until Onyx): NewStore 30M; AddArtworks 100 lines 600M (scale
~5M/line); AppendBytes raster chunk 50M (≈ 15M + 20M per ≤256 KiB); **the chunk that completes an SVG 600M**
(AssertSVG ≈ 30k gas/B); Seal 30M; Bind 50M; Settle 40M.

Cost examples (deposit only; gas fee ≈ +0.5 GNOT per 100 AddArtworks lines):
- 100 IPFS artworks: NewStore 0.64 + records 2.03 + Bind 0.30 + standard Create/Launch ≈ 3.6 → **≈ 6.6 GNOT** (design 5.6).
- 10,000 IPFS artworks: records ≈ 203 GNOT + gas ≈ 46 GNOT (design ≈ 160). **hypothesis:** the per-batch rewrite of
  the 320 KB sha index at 10k artworks was not measured at that scale.
- 1/1 on-chain 40 KB PNG: 0.64 + 0.29 + 4.3 + 0.30 + 3.6 ≈ 9.1 GNOT (design 8.7).

## Test counts (2026-11-04)
- p/media/v1: 16 tests PASS (CID vectors + 1-char mutations, image headers incl. every truncation, first audit M3 SVG cases,
  Permute vectors, bijection full enumeration n ∈ 1..257 boundaries ×3 keys, 1000, 1023–1025, 4095, 4097, 10000).
- r/assets/v1: 12 tests + 17 gas microbenchmarks PASS.
- r/engines/upload: 12 unit + 32 gas + invariants (3 seeds × 3 collections, U-1..U-4 + 36 random bijections) + 11
  filetests (flow, evil, 9 storage) = 55 PASS.
- r/reader: 3 PASS (1 new); r/gallery: 3 PASS (1 new).

## Open items
- On chain only: real gas (cold-load offset), Adena payload size for AppendBytes 256 KiB (H-U3 wallet side),
  gnoweb rendering of a 256 KiB data URI (H-U5), indexer events shape check.
- Deploy (WP9): add `p/media/v1`, `r/assets/v1`, `r/engines/upload` to `deploy-onyx.sh` (after `r/core`, before reader /
  gallery, which now import them); `upload.Register()` (gas ≈ 20M + 20M) + `core.ClaimEngine` from the author key.
- reader and gallery now import engines/upload and assets/v1: they must be redeployed after those two exist.
- The 10k-artwork AddArtworks gas (sha-index rewrite) and the Cards(50) query on an upload collection are not measured.

## upload review M1/L1 re-measure (2026-11-04, review fixes; RUN_IDs upfix4, upload-fix)

Worst store at the new caps (`realms/r/reader/zz_worst_gas_test.gno`, the reviewer's PoC shape scaled): 9,999 IPFS dag-pb
artworks, 10,000 slots, 8 trait types × 31 values (248) of 32 B made of '<' (6 B each once escaped), 8 tiers, 20 B names,
64 B '<' titles, every artwork with every trait, 500 minted, Final. Test-VM gas per read (on Onyx add ≈ 20M cold load);
`python3 scripts/gas-bounds.py <log>` fails any read > 1B or AddArtworks > 1.5B.

| Read | Before (review PoC) | After |
|---|---|---|
| `upload.SetComposition` / `assets.Composition` | 43.8B / 43.8B | **266M / 28M** |
| `assets.Artworks(…, MaxPage)` | 3.6B (50) | **532M** (20) |
| `reader.Cards(…, max)` | 3.1B (50) | **558M** (20) |
| `upload.TraitsBatch(…, max)` | 2.86B (50) | **460M** (20) |
| `upload.TraitLists(…, max)` | 1.45B (500) | **800M** (250) |
| `reader.TraitCounts(…, max)` | 8.7B (500) | **827M** (200, counted by assets over integer ids) |
| `assets.TierSlots` / `assets.Store` / `upload.Status` | 1.36B / — / 3.6M | **0.6M / 16M / 3.4M** |
| TokenArtwork / TokenMetadata / TokenTraits | 54M (metadata) | 41M / 41M / 19M |
| core.TokenURI / core.TokenTraits | 64M / 64M | 71M / 105M |
| AddArtworks 100 lines × 8 values, all new / all known | 2.63B (full 255-value dicts) | **959M / 720M** |
| building the whole store (100 batches) | ≈ 270B | 99.7B |

What changed: composition counters + names escaped once (no per-artwork loop, no per-read escaping of creator text); a
fast `jsonStr` (same bytes as `safe.JSONString` without per-character hex formatting); a per-call value map in AddArtworks;
token trait JSON assembled from the escaped parts (`media.Artwork.TierJSON/TraitsJSON`); `TraitCounts` counted in assets
over integer ids. Storage after the change (`z_bytes_upload_*` goldens): NewStore 7,200 B (2 types, 2 tiers) / 9,425 B
(8, 8); first record 3,702 B over the empty store; 100 records 23,259 B (≈ 233 B each incl. their new values); Bind 2,967 B
(unchanged); 256 KiB PNG 286,431 − 9,330 = 277,101 B (unchanged).

Wizard gas (frontend `uploadRules.addArtworksGas`): 30M + 4.8M/line + 0.35M/value + 1.2M per distinct value in the batch
(≈ 1.09B for the worst batch, measured 0.96B); batches are split to ≤ 1.2B and txs packed to ≤ 2.0B estimated, so no tx
approaches the 3B block gas.
