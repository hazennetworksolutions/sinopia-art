# Engine access policy (sinopia4 core, I-19)

Status: implemented in `realms/r/core/access.gno` (2026-11-11), before the first sinopia4 deploy; part of the frozen
core API from the Onyx deploy on. Contract: `wp-c-api.md` §3a. Tests: `realms/r/core/zz_access_test.gno`,
the access phase of `zz_v4_invariants_test.gno`, `z_core_contract_filetest.gno`, gas `zz_v4_gas_test.gno` 13–15.

## Problem

Until now any creator could open a collection with any registered engine. If five creators use the same engine,
their collections look alike and the engine's art loses its value (dilution). Decision (user, 2026-11-11): the
**engine author chooses who may use the engine**, and a byte-identical configuration of another creator is refused.

## Design

| Policy | Who may `CreateCollection` | Use |
|---|---|---|
| `closed` ("signature engine") | the engine's manifest author only | Kilim, Strata, Rubrica, Cantiere, Giornate; **default of every registration** |
| `licensed` | the author + creators holding a licence with room | an author who shares the art with chosen creators |
| `open` ("tool engine") | anyone | Genesis (free basic tool), the upload engine |

Rules (all in core, judged in `CreateCollection` before any engine code runs):

1. **Judged at creation only.** `createAccess` runs in `CreateCollection`; `Launch`, `MintTo`, sales and renders never
   look at the policy or a licence again. A policy change, a revoked licence or a used-up licence never touches an
   existing collection: a Draft made under the old policy still launches (J-1's engine gate — claimed, not
   deprecated, not superseded — still applies at Launch, unchanged).
2. **Who changes what.** `SetEnginePolicy`, `GrantLicence`, `RevokeLicence`: only the manifest author
   (`caller(cur) == Manifest.Author`, a wallet or a realm, like `ClaimEngine`) and only after `ClaimEngine`. Policy and
   grants are refused on a deprecated or superseded engine (it backs nothing new); a revoke is always allowed.
3. **Squatters / unclaimed records.** A record starts `closed` and unclaimed; an unclaimed engine backs nothing
   (`"engine is not claimed by its author yet"`, unchanged) and cannot change its policy. A squat copy therefore
   cannot be opened to others unless its (self-named) author claims it **and** opens it — and then the existing
   remedies apply (reservation-backed supersede, `engine.deprecate`). A record that wins a supersede starts closed;
   the loser keeps its policy value but backs nothing.
4. **Admin.** No admin op reads or writes a policy or a licence (`ProposeOp("engine.policy", …)` = `unknown op`; the
   admin is not the author). The admin's only lever stays `engine.deprecate` (stops new collections for everyone,
   the author included). `pause create` also gates creation (unchanged).
5. **The author** never needs a licence (`GrantLicence` to the author is refused) and is allowed under every policy;
   the author's own collections pay no engine fee (unchanged).
6. **Duplicate params (every policy).** A non-empty `(engine, params)` pair belongs to the **current creator of the
   first collection that used it**: anyone else's `CreateCollection` with byte-identical params on the same engine is
   refused. Index: `paramsTaken[sha256("art|params|v1|" + engineID + "|" + params)] = first cid` (64-hex key, one
   avl entry per distinct pair, nothing per reuse).
   - **Empty params are exempt.** `""` is the engine's default look; Genesis has no params at all, so without the
     exemption a tool engine would back one collection ever.
   - **The same creator may reuse its pair** (a corrected Draft — Drafts can never be deleted — or a second edition).
     The hold follows `TransferCreator`/`AcceptCreator` of the first collection.
   - **Byte-identical only.** Core does not canonicalise params (it cannot know an engine's grammar). The platform
     engines accept exactly one spelling per configuration (fixed key order, no spaces — e.g. Kilim
     `{"dyes":…,"field":…,"loom":…,"abrash":…}`), so bytes = configuration for them, except that a spelled-out default
     configuration differs from `""`. Third-party engines should keep one canonical spelling (documented for authors).
7. **Licences.** `GrantLicence(id, holder, maxCollections, feeBps)`: `maxCollections` 1..`MaxLicenceCollections`
   (1,000); `feeBps` `-1` (= the manifest fee) or 0..`EngineFeeCapBps` (500). Granting again updates max/fee and keeps
   the used count (max may not drop below it; revoke instead). At most `MaxLicencesPerEngine` (1,000) live licences
   per engine. A licence is consulted only while the policy is `licensed` (under `open` everyone pays the manifest
   fee; under `closed` licences are dormant). The licence fee is **snapshotted into the collection at creation**
   (`licenceFee`); `Launch` snapshots `min(that, platform cap)` as before. A creator sees the fee before creating
   (`Licence` read, the Create wizard) — creating is the licensee's consent.
8. **Payee deny set.** No interplay: a licence names a creator, never a payee; the fee recipient is still the manifest
   author. The deny set (I-18) and `assertPayees` are unchanged.
9. **Reserved fingerprints.** Unchanged; reservation decides *who owns the art*, the policy decides *who may use it*.
   In-source reserved platform engines register closed like every engine; the bootstrap opens genesis and upload.
10. **Inert package / cross-realm.** The new mutators are crossing functions (`cur realm`) called by a wallet (MsgCall)
    or a realm with `cross(cur)`; reads are plain functions. No engine code runs in any of them. Nothing is done in
    `init`.

### Default policy at registration: `closed` (alternatives rejected)

- *Manifest declares the initial policy* (a `Manifest.Access` field): changes `p/engine/v2`, every adapter and every
  test engine, and puts a mutable value next to immutable manifest data (the manifest would say "open" after the author
  closed it). Rejected.
- *`open` by default*: an author who never thought about it gives the art away; a claimed squat is usable at once.
  Rejected.
- *`closed` by default*: least privilege; nothing an author did not choose is shared. Cost: one author tx
  (`SetEnginePolicy … open`) for a tool engine — the bootstrap does it for genesis and upload (§Deploy).

## API (core, sinopia4)

Constants: `PolicyClosed "closed"`, `PolicyLicensed "licensed"`, `PolicyOpen "open"`; `AccessAuthor "author"`,
`AccessLicence "licence"`, `AccessOpen "open"`; `MaxLicencesPerEngine 1000`, `MaxLicenceCollections 1000`,
`LicenceFeeDefault -1`.

| Function | Auth | Behaviour | Event |
|---|---|---|---|
| `SetEnginePolicy(cur, id, policy string)` | claimed manifest author | policy ∈ {closed, licensed, open}; refused when deprecated/superseded | `EnginePolicySet{id, policy}` |
| `GrantLicence(cur, id string, holder address, maxCollections, feeBps int64)` | claimed manifest author | rules §7; refused when deprecated/superseded | `LicenceGranted{id, holder, maxCollections, feeBps}` |
| `RevokeLicence(cur, id string, holder address)` | claimed manifest author | licence must exist | `LicenceRevoked{id, holder, used}` |

`CreateCollection` (bound minter, unchanged signature) additionally refuses, in this order, with these texts:
`engine is not claimed by its author yet` · `engine is deprecated` · `engine is superseded by <id>` ·
`engine <id> is closed: only its author <addr> creates collections with it` ·
`engine <id> is licensed: <creator> holds no licence from its author <addr>` ·
`the licence of <creator> on <id> is used up (<used>/<max> collections)` ·
`engine <id> with these params already backs collection <cid> of another creator; choose other params`.
`CollectionCreated` gains `access`.

Reads:
- `EnginePolicy(id) string`; `Licensed(id, holder) bool` (a licence with room, whatever the policy).
- `Licence(id, holder) string` → `{"engine","holder","maxCollections","used","feeBps","grantedHeight"}` or `null`.
- `Licences(id, offset, limit) string` → `[licence…]` in holder-address order (page ≤ 50).
- `ParamsTaken(id, params) string` → cid of the first collection with that exact pair, or `""` (always `""` for `""`).
- `CreateRefusal(id string, creator address, params string) string` → the text `CreateCollection` would panic with for
  the engine gates (unknown engine, `paused: create`, claim/deprecate/supersede, policy, licence, params), or `""`.
  The spec's other fields and the engine's `ValidateParams` are not judged.
- Engine JSON: `…,"collections",★"policy",★"licences"` (live licence count).
- Collection JSON: `…,"traitTypes",★"access"` (`"author"|"licence"|"open"`), then the Launch keys.

Order inside `CreateCollection` (core-final round, 2026-11-12): the I-19 gates (policy, licence, params) run first,
before any engine code; then `ValidateParams`, `TraitTypes`, and — for an engine implementing `engine.CreateGate` —
`GateCreate(engine.Collection{ID, Creator, Params, MaxSupply, Soulbound})`, where an engine adds its own per-creator
rule (Katman: the creator must own the kit store). `CreateRefusal` reports core's gates only, never the engine's.

## Invariant I-19

A collection is created on an engine only by the engine's manifest author, by anyone while the policy is open, or by a
holder of a licence with room while it is licensed — judged at creation only, so a later policy or licence change never
touches an existing collection; a licence's used count never exceeds its maximum; a non-empty (engine, params) pair is
refused to anyone but the current creator of the first collection with it; no admin op changes a policy or a licence.

## Deploy (WP-H)

`deploy/realms/<chain>.json` `engines.<name>.policy`: `closed` for kilim, strata, rubrica, cantiere, giornate; `open`
for genesis and upload. the private deploy tool (`register <engine>`) runs `SetEnginePolicy` with the author key right
after `ClaimEngine` when the chain's policy differs from the profile (idempotent); `check` reports a mismatch; `selftest`
refuses a profile whose policy value is unknown or whose showcase engines are not closed. `e2e-onyx.sh` (v4)
probes the policies and a refused stranger create (`CreateRefusal`) read-only.

## Gas (test VM, gno v1.7.0, core part; baseline run `pol-base` = HEAD `d36a72c`)

Runs `pol-base`/`pol-base2` (before) and `pol-gas` (after), `gno test -v` "--- GAS" per test. The empty test grew
(0.65M → 0.81M core, 0.80M → 0.98M mint) because the core package is larger; "marginal" = test − empty.

| Call | before (raw · marginal) | after (raw · marginal) | change |
|---|---|---|---|
| core `CreateCollection`, params `""` (open engine) | 7.355M · 6.706M | 7.528M · 6.723M | raw +2.4 %, marginal +0.3 % |
| core `CreateCollection`, media params "png" (first use → new `paramsTaken` entry) | 7.316M · 6.666M | 7.630M · 6.824M | raw +4.3 %, marginal +2.4 % |
| core `CreateCollection` under a licence with params (worst path: licence lookup + count + params index) | — | 7.793M · 6.988M | vs plain create before: raw +6.0 %, marginal +4.2 % |
| mint/v1 `Create` (whole call, params `""`) | 6.301M · 5.500M | 6.491M · 5.509M | raw +3.0 %, marginal +0.2 % |
| core `GrantLicence` (new holder) | — | 1.065M · 0.26M | — |
| core `SetEnginePolicy` | — | 1.007M · 0.20M | — |
| engine `Register` (kilim z1 filetest) | 301.51M | 301.55M | +0.01 % |

All within the +10 % budget for `CreateCollection`. On chain add the ≈ 20M cold-load offset per tx (hypothesis, WP0).
Storage: one more `CreateCollection` without params costs ≈ +105 B more than before (market bytes filetests,
`z_bytes_mcreate1` − `z_bytes_mbase`: 22,168 → 22,273 B: the `access`/`licenceFee` fields); the empty core grows
+212 B (two new avl roots). A create with new non-empty params adds one `paramsTaken` node and a new licence one
`licences` node (hypothesis ≈ 300 B each, not measured separately).

## Tests

Full regression **`pol-4`** (every `realms/` gnomod dir, gno v1.7.0, `gno-wpz`): lint clean, 35 `ok` +
4 spike dirs without tests, rc 0; `pol-5` = core again after a comment-only edit, rc 0. Goldens refreshed with
`-update-golden-tests` (`pol-3`): 13 market + 2 upload bytes filetests (`// Storage:` core line), upload contract
(engine/collection JSON keys), the 12 engine `z0`/`z1` gas filetests (core package load ≈ +20k gas). Frontend: lint,
typecheck, 573 tests green. `deploy-chain.sh selftest` 43/43 (4 new I-19 profile mutations), `dryrun` rc 0, gate 0
errors.

- `TestAccessPolicyMatrix` — closed/licensed/open × author/licensee/stranger; access kind and fee per collection;
  `CreateRefusal` agrees with `CreateCollection` on every cell.
- `TestLicenceGrantRevokeLimits` — auth, bounds, used-up, re-grant (max/fee, not below used), fee snapshot per
  collection, revoke (refused afterwards, existing Draft launches with its licence fee), paging, per-engine cap,
  deprecated engine.
- `TestPolicyChangeKeepsExistingCollections` — open → closed: the old Draft launches, the running sale mints; bad
  policy values; strangers and the admin have no policy power; no admin op.
- `TestDuplicateParamsRefused` — other creators (the author too) refused, same creator reuses, other spelling free,
  `""` exempt, other engine free, hold follows `TransferCreator`, closed engine.
- `TestPolicyClaimSupersedeDeprecate` — unclaimed (closed, nothing settable), unknown engine, an open squat superseded
  (no longer configurable, backs nothing; the winner starts closed), deprecated (everyone refused), paused create.
- Invariant driver, access phase (2 seeds × 160 steps): random policy changes, grants (incl. max below used),
  revokes, create attempts of author/licensees/strangers with colliding params, launches of Drafts made under an
  earlier policy; after every step policy, every licence, the licence count, every collection's access/creator/fee and
  the one-creator-per-pair rule are checked against the model.
- Showcase adapter tests assert `closed` after registration; the genesis test opens it as the bootstrap does.
- Contract: `z_core_contract_filetest` prints `EnginePolicy.default`, `Collection.licensed`, `Engine.licensed`,
  `Licence.*`, `Licences`, `Licensed.creator`, `ParamsTaken.*`, `CreateRefusal.*`; `frontend/src/chain/core4.test.ts`
  parses them.

## Open points / hypothesis

- Front-running on an open engine: a stranger who sees a pending `Create` with params X in the mempool can create
  with X first and hold it (cost: the create fee). Licensed/closed engines are not exposed. Accepted (hypothesis: rare).
- A spelled-out default configuration (e.g. Kilim's all-`Seeded` JSON) is a different byte string from `""` and can
  be held once per creator; acceptable (the visual is the default look anyway).
- `MaxLicenceCollections`/`MaxLicencesPerEngine` = 1,000 are generous bounds, not product limits.
