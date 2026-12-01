# Upload wizard (F2) — working notes

Owner: agent F2. Scope: `frontend/src/app/create/*`, `frontend/src/components/create/*`,
`frontend/src/chain/pinning.ts`, `frontend/src/chain/uploadTx.ts` + tests. Design: `uploaded-collections.md`
(§0a wins; §5 API, §11 costs, §12.5 flow). Nothing here was broadcast; no chain tx, no git, no secrets.

## 2026-11-04 — starting state found
- No realm code for media/assets/upload yet (`realms/p/media`, `realms/r/assets`, `realms/r/engines/upload` absent);
  §0b API change log empty. F1's `chain/{upload,ipfs,cid,perm,assertSvg}.ts` absent.
- The frontend has **no creator UI and no creator-secret UX**. The only creator-secret flow that exists is
  `scripts/showcase-onyx.sh` (32 random bytes as hex, commit `art|commit|v2|<chain>|<cid>|creator|<secret>`,
  self-check of the formula against `safe.Commit` on chain with a throw-away probe; the real secret never goes to a
  node before reveal). The wizard reuses that format, `chain/provenance.commitOf`, and design §6.5's fallback
  (random secret, forced download, "I saved it" checkbox gates Launch). SignArbitrary derivation is not used
  (determinism still a hypothesis; Adena wrapper has no SignArbitrary).
- `chain/msgs.ts` refuses every creator call (SPECS = Mint/Approve/List/Buy/Cancel/UpdatePrice) and
  `realms.prepare` → `prepareTx` → `assertAllowed` runs on every plan, mock included.

## 2026-11-04 — implemented (F2)

### Files
- `frontend/src/app/create/{page,error}.tsx` — `/create` route (static export).
- `frontend/src/components/create/` — `CreateWizard.tsx` (11 steps, in-memory state only), `WizardContext.tsx`,
  `Step{Kind,Storage,Files,Traits,Summary,Upload,Verify,Seal,Collection,Launch,After}.tsx`, `useCreatorTx.ts`
  (data/useTx with the same guarantees + creator allowlist + confirmed-events callback), `ui.tsx`;
  `lib/{draft,files,image,gateway,secret,phases,mockChain}.ts` + tests (`lib/*.test.ts`, fixtures in
  `lib/fixtures.test-util.ts`).
- `frontend/src/chain/uploadTx.ts` — limits, CID/base64 helpers (on top of F1's `chain/cid.ts`), `CREATOR_SPECS`
  (allowlist entries), builders, `assertCreatorAllowed`, `prepareCreatorTx`, `CreatorReads` + `liveCreatorReads`,
  planners with plain-language pre-flight, upload batching/resume, cost model. Test: `uploadTx.test.ts`.
- `frontend/src/chain/pinning.ts` — `Pinner` interface; `createPinataPinner(jwt)` (artist's JWT in a closure only,
  fixed origin `https://uploads.pinata.cloud/v3/files`, CAR with `car=true`, root CID must come back unchanged,
  server text scrubbed, `dispose()`), `createSignedUrlPinner()` stub, `createMockPinner()`, `buildSingleBlockCar`.
  Test: `pinning.test.ts`.

### Reuse of F1 (landed while this was written)
- `chain/cid.ts` (parse, cidFromDigest, cidV0ToV1, base32), `chain/assertSvg.ts` (`svgProblem`, `svgFixHint`),
  `chain/upload.ts` (`checkImage` = media.CheckImage for dims/magic), `chain/ipfs.ts` (`gatewayUrl`, `gatewayHost`).
  My private AssertSVG port was deleted. Still private here (integrator may swap): `liveCreatorReads` JSON parsing —
  F1's `ArtworkSchema` has no `have`, which resume needs; `lib/gateway.ts` two-gateway check (F1's `fetchVerified`
  returns the first good copy + caches; Seal needs two independent gateways, no cache).

### Decisions / deviations (for review)
- Tx order: tx A = `mint.Create + upload.Bind`; tx B = `mint.AddPhase×1..3 + mint.Launch` (design §6 put phases in
  tx A; Create+Bind+3 phases = 5 > the 4-message cap of msgs.ts, and heights are fresher at launch).
- Phase heights are fixed when the artist presses Launch, outside the planner: the pre-flight re-check right before
  Adena rebuilds the messages and would otherwise refuse ("details changed") whenever a block passed during review
  (found in the mock walk).
- Payees: the wizard only sends "" (100% to the creator) — no split UI; allowlist refuses anything else.
- Creator secret: §6.5 fallback (random 32 B hex in memory, forced download, "saved" checkbox gates Launch) +
  chain-side formula self-check with a throw-away probe (`safe.Commit` via qeval), as `scripts/showcase-onyx.sh`.
  Nothing is written to browser storage (no draft, store id, key or secret); `beforeunload` warns.
- Packing: ≤ 4 messages, ≤ 480 KiB raw, ≤ 2.5B est. gas per tx. SVG append gas 55k/B (16 KiB ≈ 0.93B; realm note says
  give the final SVG chunk ~600M). Adena payload size still hypothesis H-U3.
- AddArtworks builder validates each structured record before joining (a `|` in a title would shift fields).
- Live mode respects profile `uploadsDeployed` (false now): all write buttons disabled with a notice.

### Allowlist entries for msgs.ts (CREATOR_SPECS, `creatorAllowlist()`)
assets/v1: NewStore(3) · AddArtworks(2) · AppendBytes(4, chunk base64 1..262,144 B) · Truncate(2) · Seal(1);
mint/v1: Create(10; engineID == uploadEngine, params store:<id>, payees "", expectedCID required, send 1..1,000 GNOT)
· AddPhase(10) · Launch(5; beaconSource ""|"committed") · Reserve(2; 1..10); engines/upload: Bind · Unbind · Settle
(cid); core: RevealCreatorSecret(2; 64 hex) · Finalize(1). Deposit caps = 1.5× estimate (bytes × storage price).
msgs.ts `Spec` has no `sendRange`: Create needs it (or a context-bound exact fee). summary.ts must shorten long args
(Review prints every arg: a 256 KiB chunk) — `creatorTitle`/`argPreview` in uploadTx.ts are ready to move.

### Verified
- `npm run lint`, `typecheck`, `vitest` (476 tests incl. 70 new: uploadTx 34, pinning 9, wizard lib 27), `build:mock`, `build` all green.
- Mock walk in the browser pane (served `out/` with the production CSP): kind → mixed storage → 3 files + mock pin →
  CSV traits/tiers → summary → NewStore → auto-batched upload → 2-gateway check (mock) → typed Seal → Create+Bind
  (#101 ready) → secret + phases + Launch → mock end of sale → reveal → Finalize → Settle. No console errors.

### Open
- Hypotheses: Pinata v3 keeps a client CAR root (`car=true`, H-U7); Adena accepts ~480 KiB txs (H-U3); AddArtworks gas
  per line, Create/Bind gas, record/Bind deposits (H-U6) until z_bytes_upload_* filetests.
- UnixFS (> 1 MiB) files: pinned as plain files, provider's CID accepted only after the two-gateway sha256 check.
- No header nav link to /create (SiteHeader not mine); Studio could link "Upload instead".
- After Final the wizard offers Settle manually ("auto" Settle not done: it is a signed tx).

## Integration (2026-11-04, WP9 prep)
`CREATOR_SPECS` moved to `chain/uploadRules.ts` and merged into the one allowlist in `chain/msgs.ts` (Spec gains `sendRange`,
`doc`; paths from the profile only, fail closed). `prepareCreatorTx` = `tx.prepareTx` with the creator labels; titles and the
shortened arguments (AppendBytes chunk = size + sha256, AddArtworks batch = records + size + sha256) live in `summary.ts`.
`liveCreatorReads` is backed by `realms` + F1's schemas (resume from `have` / `nextUpload`). Gas from the realm notes:
AddArtworks 30M + 5.7M/line, raster chunk ≈ 50M, the chunk that completes an SVG 40M + 34k/B (≈ 600M at 16 KiB), Seal 30M,
Bind 50M, Settle 40M; deposits from the `z_bytes_upload_*` measurements. `/create` explains that uploads are coming (link to
Studio) while the profile says `uploadsDeployed: false`; the header has a Create link.

## Review fixes (2026-11-04)
- New caps (realm D4b, `LIMITS`): ≤ 8 trait types, values ≤ 32 B, ≤ 100 distinct values per type, ≤ 255 distinct values
  per set (`checkArtworkSet` refuses more; the Traits step states the limits). Record pages are 20 (`UPLOAD_PAGE`).
- upload review L1: AddArtworks gas by content (`addArtworksGas`, measured worst 0.96B per 100-line batch); `batchTxs` splits batches
  at ≤ 1.2B estimated and packs ≤ 2.0B per tx.
- upload review L3: an IPFS SVG the site could never display (> 64 KiB or refused by `sanitizeSvg`) is refused in the Files step
  (`LocalFile.displayError`, `storageIssue`).
- upload review I4: the review panel decodes an AddArtworks batch: records, on-chain/IPFS counts, slots, file bytes, tiers, plus the
  batch size and sha256 (`summary.batchSummary`).
