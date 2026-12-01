# Uploaded collections — frontend F1 notes (read layer + collector views)

Owner: F1. Design: `uploaded-collections.md` (§0a overrides; API §5; frontend §12–§13). Date: 2026-11-04.
Status: implemented, tested, mock build checked in the browser. Live reads are wired against the realm code in
`realms/r/engines/upload` and `realms/r/assets/v1` as written on 2026-11-04 (not deployed; `uploadsDeployed: false`).

## Files

New
- `frontend/src/chain/cid.ts` — CIDv1 grammar (= `media.ParseCIDv1` / `CIDFromDigest`), `rawCidOf`, `cidV0ToV1`.
- `frontend/src/chain/perm.ts` — `permKey`, `permute` (4-round Feistel + cycle walk), `slotArtwork`, `slotEndsOf`, `assignToken`.
- `frontend/src/chain/assertSvg.ts` — exact port of `safe.AssertSVG` (+ `svgProblem`, `svgFixHint` for the wizard).
- `frontend/src/chain/upload.ts` — limits (D4), MIME/kind normalization, `isUploadEngine`, `storeIdOf`, storage-badge copy,
  `checkImage` (line-by-line port of `media/v1/image.gno`), `decodeDataUri`, formatting helpers.
- `frontend/src/chain/ipfs.ts` — `fetchVerified` (§12.3), `verifyBytes`, `verifyDataUri`, blob-URL registry.
- `frontend/src/chain/mock/{uploads,png}.ts` — mock stores with real bytes, mock gateways, tiny PNG encoder.
- `frontend/src/components/{StorageBadge,TierChip}.tsx`, `collection/SetComposition.tsx`, `token/UploadTokenInfo.tsx`,
  `provenance/UploadVerifyPanel.tsx`.
- Tests: `cid`, `perm`, `assertSvg`, `upload`, `ipfs`, `uploadVectors` (golden vectors), `uploadSchemas` (schemas + mock).

Changed
- `chain/schemas.ts` (Upload* schemas), `chain/realms.ts` (+8 methods), `realms.live.ts`, `mock/realms.mock.ts`, `mock/fixtures.ts`.
- `config/chain.ts` (profile fields), `deploy/chains/onyx-1.json` + `onyx-1.sinopia3.json`, `scripts/csp.mjs`.
- `data/{keys,hooks,art}.ts`, `components/Art.tsx`, `collection/{CollectionCard,CollectionHeader,CollectionView,Gallery}.tsx`,
  `token/{TokenView,TraitTable}.tsx`, `provenance/ProvenancePanel.tsx`.

## Chain profile (deploy/chains/*.json)
`realms.assets` = `…/sinopia3/assets/v1`, `realms.upload` = `uploadEngine` = `…/sinopia3/engines/upload`,
`mediaPkg` = `gno.land/p/g1jz6j9…/sinopia/media/v1`, `uploadsDeployed: false`, `ipfsGateways`
(ipfs.io path, dweb.link + w3s.link subdomain, trustless-gateway.link raw-only), `pinningApis` (Pinata uploads + api),
`storagePriceUgnot: 100`. All optional in the zod schema, so an older profile simply has no upload views.

Absent-tolerance: a collection is an upload collection only if `engineID === chain.uploadEngine` (local check, no read).
No collection can carry that id before the adapter is deployed and registered, so listing the paths now is harmless.
`uploadsDeployed` is for the wizard (F2) to stay off until the deploy; collector views do not need it.

## CSP (scripts/csp.mjs)
- `img-src 'self' data: blob:` — no remote image origin, ever.
- `connect-src` adds `https://ipfs.io https://*.ipfs.dweb.link https://*.ipfs.w3s.link https://trustless-gateway.link`
  (subdomain gateways are addressed as `https://<cid>.ipfs.<host>/` directly, so there is no path→subdomain redirect)
  and the pinning API origins. Inline-script hashes unchanged.
- `deploy/site/check-csp-live.mjs` only asserts inline-script hashes, not the source sets, so it was not changed.
  Integrator option: assert `img-src` has no `http` origin and that `blob:` is present.
- `deploy/site/nginx/sinopia-csp.placeholder.conf` (not mine) still has the old `img-src` (placeholder page only).

## fetchVerified (§12.3) — what it does
Gateway order from the profile, recently bad gateways (mismatch / oversize) last for 10 min; at most 4 artwork fetches in
flight (shared `createTaskQueue(4)`); AbortController 10 s to first body byte, 30 s total; caller's signal chained;
`credentials: "omit"`, `referrerPolicy: "no-referrer"`; raw CIDs `?format=raw` + `Accept: application/vnd.ipld.raw`;
UnixFS never from a `trustless` gateway; stream aborted above the on-chain size; exact size + sha256 (WebCrypto) must
equal the chain; then header check (media.CheckImage port). Raster → bytes → ref-counted `blob:` URL (revoked 5 s after
the last user unmounts; `Art.tsx` refuses any blob: URL it did not create). SVG → `sanitizeSvg` → `data:` URI, never a
blob. Cache Storage `sinopia-media-v1` keyed by sha256 (re-hashed on read; live only, off in mock). Results:
`verified | mismatch (red) | invalid (red) | unavailable`. On-chain art goes through `verifyDataUri` (same checks).

SVG rule split (D5): on-chain SVG is re-checked with AssertSVG (16 KiB); IPFS SVG only has to survive the display
sanitizer (64 KiB cap of `sanitize.ts`). An IPFS SVG over 64 KiB is therefore never displayed — the wizard should warn.

## Views (D8 "CS case")
- Collection card / header: storage badge (computed / On-chain / IPFS · hash-locked / Mixed n·m / Not ready) with an
  explainer tooltip (hover + keyboard focus; `inert` title-only variant inside card links).
- Upload collection before Final: cover = core's placeholder (local, byte-identical to core), default tab "The set":
  tier rows (slots / total, odds, bar), trait-value odds (collapsed), store line (artworks, on-chain bytes, IPFS count,
  sealed height), "Creator-assigned" chip, note that files are verifiable on chain / IPFS. No artwork is fetched or shown.
  Gallery shows only placeholders. "Go to the mint" is hidden unless `Status.ready` (red warning with the reason).
- After Final: gallery and token page show the verified file; gallery cards show `#tid ed. 3/5` and the tier with a
  creator chip (generative cards: rarity with an "engine-computed" chip). Token page: title, edition, per-token storage
  badge, creator tier chip, real trait names (from `TokenArtwork.traits`), caption "verified now via <gateway> (a live
  check by this site, not a chain claim)" / "not reachable" / mismatch, `ipfs://` CID as text, raw-query link, gateway
  privacy note (D9). Provenance tab: "Verify assignment" (salt → K → slot → artwork/edition → record sha256 → shown
  file's sha256), read from the last configured RPC.
- `useTokenArtView` dispatches to `useUploadArt` for upload collections, so RevealGrid/CollectionCard/Gallery/TokenView
  all get upload art without per-page code; `useEngineSampleView` never asks the chain for the upload adapter's
  RenderWith (it fails in qeval with store params by design) and returns the generic card locally.

## Mock mode (`npm run build:mock`)
- #6 "Tessere" — store 3, 10 on-chain artworks (7 SVG, 3 PNG), 40 slots, minting (pre-reveal: placeholder + set).
- #7 "Vetri" — store 4, mixed (4 IPFS incl. one UnixFS, 2 on-chain), 18 slots, Final. Mock gateway A serves tampered
  bytes for "Amber Drop" (fallback to B is visible), nobody serves "Sea Glass" (token shows "Not reachable").
- Assignment in the mock uses the real `assignToken` with the mock salt; bytes go through the real verifier.
- "Sinopia Upload" engine record added to the mock engine list (fee 0, 20 trait slots, 16 KiB SVG).

## Realm shapes the schemas accept (checked against realm code 2026-11-04)
- `upload.Status` {cid, upload, state, store, bound, ready, reason, badge, settled, maxSupply, slots};
  ready is forced false unless `bound && reason ∈ {"", "ready"}`; unknown badge → "unbound".
- `upload.TokenArtwork` {collection, tid, revealed, ready, reason, …art}; normalized to `{revealed:false, reason}` unless
  revealed AND ready. `traits` already contain Tier/Edition/Storage (the UI only adds a missing one).
- `upload.SetComposition` {collection, store, ready, reason, set: assets.Composition}; lifted; trait arrays → map;
  `untiered` shown as a "No tier" row.
- `assets.Store` (state "sealed"/"draft", badge "empty" → unbound), `assets.Artworks` (kind/mime short names).
- §0b API change log was empty at hand-off; re-check it before deploy.

## Golden vectors
`docs/test-vectors/upload-v1.json` (from `gen-upload-v1.py`) is read by `uploadVectors.test.ts`: CID valid/invalid,
PermKey, Permute (full tables n ≤ 33 and points to 10,000), assignments (shuffled + edition) and CheckImage ok/bad — all
pass. The suite skips itself only if the file is missing.

## Open items for the integrator
1. F2 has its own copies of AssertSVG (`components/create/lib/assertSvg.ts`), CID parsing (`chain/uploadTx.ts`) and image
   sniffing (`components/create/lib/image.ts`). Prefer one source: `chain/assertSvg.ts`, `chain/cid.ts`,
   `chain/upload.ts#checkImage` are vector-tested against Gno.
2. `components/mint/MintBox.tsx` gating on `useUploadStatus(c).data?.ready` (not in F1's file set). The collection page
   already hides the mint link.
3. `components/mint/RevealGrid.tsx` and `home/LiveDrop.tsx`: pass `upload={art.upload}` to `ChainArt` (shows the
   unavailable/mismatch panel instead of an endless skeleton); LiveDrop could show `placeholderSvg(c.name, "Unrevealed")`
   for an upload drop instead of the generic "Sinopia Upload" card.
4. Footer/FAQ privacy note (D9) — SiteFooter is outside F1; the token page carries the note for IPFS tokens.
5. A platform dedicated gateway (D2, later) goes first in `ipfsGateways`; CSP follows automatically.
6. Full `npm run build` in the shared tree currently fails only on F2's in-progress `components/create/CreateWizard.tsx`
   (missing Step* modules). F1's tree builds (mock and live) with `components/create` + `app/create` removed.

## Integration (2026-11-04, WP9 prep)
Open items 1–4 closed by the integrator: F2 uses `cid.ts`, `assertSvg.ts`, `upload.ts#sniffMime/checkImage` and
`ipfs.ts#fetchGatewayBytes` (its two-gateway pre-seal check stays, no cache); `MintBox` is gated on `upload.Status.ready`
(and `planMint` re-checks); `RevealGrid` / `LiveDrop` pass the upload art state (LiveDrop: cover + drop table for an upload
drop, mint link only while ready); the D9 privacy note is in the site footer. Schemas now read the realm's full JSON and are
locked by `chain/uploadContract.test.ts` against `realms/r/engines/upload/z_upload_contract_filetest.gno`. Report:
the internal integration report (not published).
