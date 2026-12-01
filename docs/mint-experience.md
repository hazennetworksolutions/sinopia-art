# Mint experience (2026-11-13)

## 1. Audit of the flow before this change

Walked in the code (`MintView`, `MintBox`, `TxStatus`, `WalletContext`, `adena.ts`, `useTx`, `actions.ts`) and in mock
mode. "Fixed" = changed in this round.

| # | Where | Friction or failure state | Status |
|---|---|---|---|
| A1 | Collection page | "Go to the mint" button with no sale status: no "live", no countdown, no minted count | Fixed: `MintCta` (live dot + count, or "Opens in about hh:mm:ss") |
| A2 | Mint box, no Adena | Button "Connect & mint"; clicking it raised `not-installed` whose text appeared only in the header popover. No install link, no explanation of what Adena is | Fixed: `WalletGuide` "no-extension" state, Chrome Web Store + adena.app links, button "Install Adena to mint" (disabled) |
| A3 | Wallet detection | `isAdenaInstalled()` was never surfaced; the page could not tell "not installed" from "not connected" before a click | Fixed: `WalletContext.installed` (null while waiting for injection, then true/false) |
| A4 | Locked Adena | `connectInner` polls ~25 s, then the "locked" message went to the header popover only | Fixed: "Adena is locked" guide with what to click and "Try again" (`errorCode` now exposed) |
| A5 | Wrong network | Only the header pill; the mint box did not say it; manual network values were nowhere | Fixed: guide with "Switch Adena to …" (existing `ensureNetwork`: Switch → Add+Switch), manual chain id + RPC with copy buttons; the mint button turns into the switch action |
| A6 | Wrong account | "✗ Not eligible — address is not in this phase's allowlist" with no hint | Fixed: "Wrong account? Select the allowlisted account in Adena; this page follows it" (allowlist refusals only). The review-step account-switch guard (`useTx`) is unchanged |
| A7 | Phone visitors | Nothing said that Adena is desktop-only | Fixed: note in the install guide |
| A8 | Before the phase opens | Static "Phase 1 opens at block N, ≈ x from now"; nothing to do meanwhile | Fixed: live countdown, "This page switches to the mint form by itself", "Get ready before it opens" wallet box |
| A9 | Phase list | Showed only the lifetime cap; `walletCap 0` rendered as "0 per wallet" although 0 means **no cap** in mint/v1 | Fixed: "You can mint N of M" per open/later phase for a connected wallet; "no cap" for 0 |
| A10 | Cost | Deposit always the upper estimate with the first-mint part unexplained; no network-fee line ("Total, plus network fee"); the balance was checked only after clicking (prepare), with no faucet link | Fixed: `CostBox` (split, deposit with the one-time first-mint part, fee estimate, total, balance, shortfall, faucet on Onyx, "What am I paying for?") |
| A11 | Signing / waiting | One status line; success = "Confirmed in block X · hash"; no token ids | Fixed: `MintProgress` stepper and `MintSuccess` panel |
| A12 | Error texts | Core's `only N tokens left`, `collection is not minting (state …)`, `waiting for the beacon commitment`, mint/v1 `wallet cap reached` fell through to the raw panic text | Fixed: mapped in `CHAIN_ERRORS`; plus `failureCode()` → specific next step and "is a retry safe?" |
| A13 | Pre-wallet refusals | A pre-flight refusal (balance, sold out) looked the same as an Adena refusal | Fixed: the stepper is shown only once Adena was involved |
| A14 | After mint | No ids, no token link, no reveal timing, no share link | Fixed: `MintSuccess` |
| A15 | Coming back | The reveal view had no "your tokens" link and only a static fallback block | Fixed: "Your tokens in this collection", countdown to the fallback block |
| A16 | Sold out but state not yet refreshed | The form showed a disabled "Sold out" button | Fixed: "Sold out" panel when `minted ≥ maxSupply` |
| A17 | Mint day | No sign of other collectors | Fixed: "Recent mints" strip (last 8 tokens: id + owner) |
| A18 | Polling | Height every 4 s and collection every 8 s, also while the nodes fail | Fixed: exponential backoff on failures (≤ 60 s); hidden tabs already did not poll (TanStack default) |
| A19 | Unknown outcome | Guard correct (no re-sign for 10 min unless rechecked/acknowledged) but not reproducible in mock | Kept as is; shown in the stepper; mock `?tx=unknown` + "Check again" resolves it |
| A20 | Mock mode | No way to see wallet/tx failure states | Fixed: URL scenarios (§7) |
| A21 | Adena NFT tab | Tokens listed without images (see §5) | Research only; needs Onbloc |

## 2. What changed (files, all under `frontend/src/`)

New:
- `chain/mintFlow.ts` — pure logic: `walletStage`, `mintCost` (+ `newBuckets`), `mintSteps`, `retryAdvice`,
  `mintedRange`/`rangeIds` (only `Sale` of the profile's mint realm or `MintBatch` of core, same cid; other packages
  ignored), `msUntil`/`formatCountdown`, `saleClock`, `phaseRows`, `revealOutlook`, `pollDelay`.
- `chain/mintFlow.test.ts` — 51 tests (error mapping, cost breakdown, stepper, events, countdown/phase math, reveal
  outlook, wallet stage, backoff).
- `chain/mock/scenario.ts` — mock-only URL switches (`?wallet=`, `?tx=`).
- `config/onboarding.ts` — Adena install/site URLs, faucet per chain (`onyx-1` → `https://faucet.gno.land`, the hub
  that lists the Onyx faucet in `gnolang/faucet-hub` `src/data/faucets.json`), `isTestnet`.
- `components/mint/WalletGuide.tsx`, `CostBox.tsx`, `MintProgress.tsx`, `MintSuccess.tsx`, `MintDay.tsx`
  (`Countdown`, `MintDayBar`, `RecentMints`, `MintCta`), `components/CopyField.tsx`, `components/useNow.ts`.

Changed:
- `chain/errors.ts` — five more mint-path texts; `FailureCode` + `failureCode(err)`.
- `chain/txMachine.ts` — `confirmed` carries the tx `events`; `failed` carries `code` (both optional; old states and
  tests unchanged).
- `data/useTx.ts` — passes events and failure code; `recheck` goes through `realms.confirm` (so the mock can resolve
  its own hashes; live = the same `tx.confirm` as before).
- `chain/realms.ts`, `realms.live.ts` — `balance(addr)` (`auth/accounts`, null on a failed read) and `confirm(hash)`.
- `chain/msgs.ts` — `mintGas(count)` exported (same numbers; the Mint spec uses it).
- `chain/mock/realms.mock.ts` — simulated collectors on #2 and #8 (one mint per 2 blocks), sell-out closes the
  collection, Mint emits `Sale` (+ `CollectionState closed` on sell-out) and records the demo as owner, tx scenarios,
  demo balance, `confirm`.
- `chain/mock/fixtures.ts` — collections #8 "Lanterna" (opens ~25 blocks after load; on sinopia4 an **open** and
  **non-transferable** edition) and #9 "Ossidiana" (sold out, waiting for the reveal, never auto-reveals).
- `wallet/WalletContext.tsx` — `installed`, `errorCode`; mock wallet scenarios; mock network switch.
- `data/hooks.ts`, `data/keys.ts` — `useBalance`, `useRecentMints`; backoff on `useHeight`/`useCollection`.
- `components/mint/MintBox.tsx` (form), `MintView.tsx` (mint-day layout, prepare-wallet, fallback countdown, soulbound
  badge, your-tokens link), `PhaseList.tsx` (allowance, "no cap"), `collection/CollectionView.tsx` (`MintCta`),
  `collection/Gallery.tsx` ("Only my tokens", `?mine=1`).

Profiles: everything sinopia4-specific reads optional fields (`mode`, `soulbound`) or `hasCore4Reads()` (deposit
extras). On `onyx-1` (sinopia3) the same screens run with `mode`/`soulbound` undefined (= reveal, transferable);
reads used are ones sinopia3 has (`mint.Phases/Price/Eligible`, `core.MintedBy`, `reader.Cards`, `auth/accounts`).
No new origin: Adena/faucet are plain links (navigation, not `connect-src`); `scripts/csp.mjs` produced 40 inline
hashes and 9 connect-src origins in both builds.

## 3. Cost numbers used

From `chain/price.ts` / `chain/msgs.ts` (measured on Onyx, the internal storage-cost analysis, §8): per token
206,000 ugnot, once per wallet per collection 205,000 (grc721 balance entry) → a wallet's first mint of 1 ≈ 0.41 GNOT,
a repeat ≈ 0.21 GNOT (the "~0.7 GNOT" figure was the old layout). sinopia4 adds 4,100 for a new first-owner run (always
counted, upper bound) and 107,000 when a mint opens a new 128-token bucket (computed from `minted`). "First mint" =
`MintedBy == 0`; unknown (no wallet) counts as first. Fee = `mintGas(n)` × profile gas price (Adena sets the exact
fee from its simulation, usually lower). The signing summary and the `max_deposit` cap are unchanged.

## 4. Deferred

- **Open-mode art preview before Finalize.** The salt is public from Launch, so the art is determined, but core shows
  the placeholder until Final. A local preview would need the engine twin plus every `engine.Input` field
  (`Salt`, `FirstOwner`, heights) to match core byte for byte; not worth the risk now.
- **Reminders** (calendar file, notifications): no backend; the page says "come back, it updates by itself".
- **"Your tokens"** is a client filter over the gallery pages already loaded; large collections need an owner read (§6).
- **Recent mints with time** (height/age): needs the indexer (`Sale` events by mint pkg + cid); the strip shows id +
  owner only.
- **Popup-less minting** (protocol session keys): Adena opens a popup anyway (the internal wallet-hardening notes §9).
- **`networkInfo` in DoContract** (Adena switches network inside the sign popup): still a user decision
  (the internal wallet-hardening notes §7).
- **Balance semantics on mainnet:** we compare against `BaseAccount.coins`; whether vesting-locked GNOT can pay the
  storage deposit is unverified (hypothesis).
- **First-mint detection for creators** who hold reserved tokens but never minted: shown as a first mint (upper bound).
- `out/` now holds the last mock build (sinopia4). Rebuild before using `npm run serve` for a live check.

## 5. Adena NFT tab (research, read-only)

Source: `onbloc/adena-wallet` main @789c70a (v1.22.5, 2026-11-07), `packages/adena-extension`. Live check against
our Onyx RPC and Onbloc's Onyx API (reads only).

- **Discovery** is not on chain: the NFT tab calls Onbloc's closed API
  `{apiUrl}/v1/accounts/{addr}/grc721-tokens` and `/grc721-tokens/{collectionId}/items`
  (`apiUrl` = `https://onyx.api.onbloc.xyz` for onyx-1, `https://api.onbloc.xyz` for gnoland-1;
  `src/resources/chains/chains.json`, `src/repositories/common/token.ts` L718-801, L1073-1170; PR #938, 2026-10-07).
  A network without `apiUrl` shows no NFTs. The `gno-token-resource` registry is not used for the NFT list.
- **It already indexes Sinopia:** for a test holder the API returns `packagePath "…/sinopia3/core#c/4"`,
  `tokenId "…/sinopia3/core#c/4.KILIM-S.0000004"`, items with `nftId "9"`, name, counts. So each collection is listed
  separately, keyed by the grc721 sub-path.
- **Images/metadata:** Adena first runs `vm/qdoc(packagePath)` and needs a `TokenURI` or `TokenMetadata` function
  returning `string` first; then `vm/qeval <packagePath>.TokenURI("<nftId>")` (one argument; `(string, error)` OK) and
  `TokenMetadata("<nftId>")` (JSON; attributes read as camelCase `traitType`, which Sinopia already emits next to
  `trait_type`). Images are a plain `<img src>`; the extension CSP allows `data:` and `https:`, **not `ipfs://`**.
  Transfer is a MsgCall to `packagePath`, `TransferFrom(from, to, tokenId)`.
- **Verdict for Sinopia's multi-collection core:** collections and counts show; **images and metadata do not**.
  `vm/qdoc …/core#c/4` and `vm/qeval …/core#c/4.Name()` answer "package not found" (measured on our Onyx RPC), so the
  capability check fails and cards show the empty placeholder (from code reading; not seen in a running wallet). Even on
  the bare path, `core.TokenURI("1")` has the wrong arity. A transfer from Adena would target the `#c/4` path with 3
  args (refusal at simulate = hypothesis; nothing was sent).
- **What would fix it:** on Adena's side, when `packagePath` contains `#`, split it (gno `SplitPkgSubPath`) and call the
  host realm with the sub-path as the first argument: `TokenURI("c/<cid>", tid)`, `TokenMetadata("c/<cid>", tid)`,
  `TransferFrom("c/<cid>", from, to, tid)` — exactly the K-1 shape core v4 already accepts. **No core-only change can
  help**, because a `#…` path can never be queried. Sinopia-side alternative = one real realm per collection with
  single-argument `TokenURI(tid)`; that is an architecture change, not on the table. A thin per-collection wrapper
  realm only helps if the API indexed the wrapper's id, which it will not while the token lives in core (hypothesis).
  → Add this to the Onbloc/K-1 question (the internal mainnet plan): "multi-collection realm via grc721 sub-path:
  will Adena call the host realm with the sub-path as first argument?". Also prefer `data:`/`https:` image URIs over
  `ipfs://` (uploaded IPFS art shows the core card in Adena at best).
- **Registry:** `onbloc/gno-token-resource` `grc721/{chainId}.json` (PR per `CONTRIBUTING.md`, schema-checked);
  today a single collection on onyx-1. Listing does not affect images. Whether Onbloc's API or Gnoscan reads it: hypothesis.
- No open Adena issue/PR about sub-paths; recent NFT PRs #916, #917, #919, #925, #938; no NFT notes in v1.22.4/5.

## 6. Proposed reads (no realm code written; core v4 is final)

1. **Owner's tokens of a collection** (for "Your tokens"): grc721 has no enumeration and core v4 has no owner index.
   Preferred: the indexer (core `Minted`/`MintBatch` + grc721 `Transfer` events per cid). A redeployable reader realm
   could offer `OwnedCards(cid, owner, offset, limit)` only by scanning (O(minted) gas) — acceptable for small
   collections only. Adding an index in core would cost ~2 KB deposit per token; not proposed.
2. **Recent mints with heights:** `reader.RecentMints(cid, n)` → `[{tid, owner, mintHeight}]` from `core.TokenState`
   (exists in v4) — cheap, reader-only; or the indexer (`Sale` events, which also carry the unit price).
3. **Adena:** none on our side (§5); it is an Adena change.

## 7. How to look at each state (mock)

Orchestrator preview: `NEXT_PUBLIC_MOCK=1 NEXT_PUBLIC_PROFILE=onyx-1.sinopia4`, `http://localhost:3417`. A full
reload resets the mock chain (and #8 opens again ~25 blocks ≈ 1.5 min after load); in-app links keep state.

| URL | What to see |
|---|---|
| `/mint/?c=8` | Mint day: "Up next" + countdown, "Get ready before it opens" box, phases with "You can mint"; after ~1.5 min the form appears by itself (allowlist phase, 1 GNOT). sinopia4: non-transferable badge, after mint "Open edition: no reveal step". Recent mints grow (simulated collectors) |
| `/mint/?c=2` | Live Dutch public phase, recent mints, cost box; mint → review → stepper → success (the next free id), "Hidden until the reveal", sale-end and latest-reveal blocks |
| `/mint/?c=6` | Live uploaded collection (fixed 12 GNOT) |
| `/mint/?c=10` | Live IPFS drop "Smalti" (fixed 3 GNOT, 5 left); sell it out and it reveals ~6 blocks later (§9) |
| `/mint/?c=4` | Not open yet (~20 min countdown) |
| `/mint/?c=9` | Sold out, waiting for the reveal, fallback countdown, unrevealed grid |
| `/mint/?c=3` | Sold out; reveal flips after ~6 blocks |
| `/collection/?c=8`, `?c=4`, `?c=2` | `MintCta`: countdown / "Live · n / max minted" |
| `/collection/?c=2&mine=1` | "Only my tokens" (after minting on #2 in the same session) |
| `?wallet=none` (e.g. `/mint/?c=2&wallet=none`) | Install guide, "Install Adena to mint" |
| `?wallet=locked` | Press "Connect Adena" → locked guide (remove the parameter to "unlock") |
| `?wallet=wrong-network` | Connect → wrong-network guide, manual chain id/RPC; "Switch" fixes it |
| `?wallet=poor` | Connect → balance 1.5 GNOT, "Not enough GNOT", faucet link, button disabled |
| `?tx=reject` | Adena refusal: stepper stops at step 1, "Start again" |
| `?tx=soldout` / `notopen` / `limit` | On-chain refusal with the mapped sentence and next step |
| `?tx=slow` | ~4× slower stepper |
| `?tx=unknown` | "Outcome not known yet"; Mint stays blocked; "Check again" → success with ids |

Same URLs work with `NEXT_PUBLIC_PROFILE=onyx-1` (sinopia3): #8 is then a normal reveal-mode, transferable collection.

## 8. Tests and checks

- `npx vitest run`: **55 files, 1142 tests passed** (before: 54 files, 1091; new `mintFlow.test.ts` 51).
- `npm run lint`: clean. `npm run typecheck`: clean.
- `NEXT_PUBLIC_PROFILE=onyx-1 npm run build:mock` and `NEXT_PUBLIC_PROFILE=onyx-1.sinopia4 npm run build:mock`: both
  passed; no `* 2.*` duplicates under `.next`/`out`/`src`.
- Browser (mock, sinopia4, dev server on 3417): #8 countdown → live → connect → mint → success; `wallet=none`,
  `wrong-network` (+ switch), `poor`; `tx=soldout`; `tx=unknown` → Check again → success; #4 CTA countdown; #9 sold
  out; 375 px width without horizontal scroll; no console errors.
- **Not done here:** real Adena on Onyx. Manual QA to add to the internal wallet-hardening notes §6: (1) no extension → install
  guide; (2) locked Adena → locked guide, unlock, Try again; (3) Adena on another network → Switch (and with the network
  removed: Add + Switch); (4) underfunded account → shortfall + faucet; (5) mint 1 then 2 → first-mint deposit line
  disappears on the second, compare with the chain's `StorageDepositEvent`; (6) success panel ids = the `Sale` event;
  (7) reject in Adena → stepper step 1 error, Start again works; (8) close the popup for > 3 min → unknown → Check again.

## 9. Follow-up: live IPFS drop, uploaded-collection copy, fixed prices (2026-11-13)

Frontend only (no realm, `deploy/**`, `scripts/**` or engine change; no commit, no transaction).

- **Live IPFS collection in mock: `http://localhost:3417/mint/?c=10`** — #10 "Smalti", store 5 (six kiln-enamel
  artworks, PNG + SVG, **every file on IPFS**: five raw CIDs and one UnixFS root, real bytes built like stores 3/4 in
  `chain/mock/uploads.ts`; badge "IPFS"). Minting, one public phase at a fixed **3 GNOT**, wallet cap 5, **19 / 24**
  minted. The mock gateways serve its files, so the pre-sale probe and the token page run the real sha256 check.
  Listed before #6, so explore shows it first among the live drops and the home "Live drop" moves #2 → #10 → #6 as
  each sells out. #6 and #7 are unchanged.
- **Reveal in mock:** #10 reveals in the session once it sells out: closed at the sell-out block, "revealing" 2 blocks
  later, Final 6 blocks (≈ 21 s) after (`REVEAL_ON_SELLOUT` in `realms.mock.ts`). Walk: connect, quantity 5, mint →
  the page switches to "Waiting for the reveal" → tiles flip → "Your tokens in this collection" → token page shows
  "IPFS · availability verified now via gw-a.mock.invalid · sha256 … matches the chain". Checked in the browser on
  sinopia4. Use in-app links: a full reload resets the mock chain (and #10 is live again).
- **Copy for uploaded collections** (`isUploadEngine`; Katman stays generative): `revealOutlook` takes `engineID` and
  says, before the reveal, that the token gets one of the artist's uploaded artworks, assigned by the reveal, which
  nobody can choose; after it, that on-chain files are read from the chain and IPFS files are fetched from public
  gateways and checked against the sha256 on chain (shared strings `UPLOAD_ART_BEFORE/AFTER` in `mintFlow.ts`, also
  used by the mint page's reveal section). Generative collections keep "the chain's own rendering".
- **Fixed-price phases** (`!isDutch(phase)`: start == floor or no step): the panel is titled "Price" and shows the
  price plainly (`FixedPrice`: price, "fixed for the whole phase", window and time left) instead of a flat chart;
  Dutch phases keep "Live price curve". The MintBox refund sentence appears only for Dutch phases.
- **Tests:** vitest 56 files / **1145** tests green (new `chain/mockIpfsDrop.test.ts`: live state, all-IPFS store,
  sell-out → Final, every file verifies; `mintFlow.test.ts`: uploaded-collection outlook). `lint`, `typecheck` clean;
  `build:mock` passed for `onyx-1` and `onyx-1.sinopia4` (40 inline hashes, 9 connect-src origins each); no `* 2.*`
  duplicates. `out/` holds the sinopia4 mock build.
- **Seen but not changed:** (1) when a mint sells a collection out, the mint page switches to the reveal view at once,
  so the success panel (ids, share link) disappears; the tokens are still reachable through "Your tokens".
  (2) Mock history of a token minted in the session shows a simulated mint by another address and a resale, with a
  mint block after "now" (`tokenState`/`history` mock); cosmetic, mock only.
