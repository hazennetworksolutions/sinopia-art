package core

// Security audit regressions (2026-10-31, internal security audit).
//
// Each test keeps the audit's attack scenario (formerly TestAuditPoC_*,
// which asserted that the exploit succeeds) and now asserts the safe
// behaviour. Also covers the audit's coverage gaps I-10 (creator after
// beacon), I-11 (deadline boundaries) and SA-I9.

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// SA-M1 — the beacon reveals first in its grace window (creator silent). The
// creator then knows sc, sb and acc and could compute both maps; the reveal
// must be refused and the map fixed as beacon-only, so the creator never
// holds the last-mover bit (design §4.3).
func TestRegress_M1_CreatorCannotRevealAfterBeaconInGrace(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	sb := strings.Repeat("q", 40) + cid
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, sb))
	skip(10)
	mintTo(cur, cid, tAlice, 1) // sold out -> Closed

	skip(RevealWindowMin - BeaconGraceBlocks + 1)
	// the mempool race: inside the grace period the creator may not reveal
	// even before the beacon (it could have read sb from the beacon's
	// pending tx)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "only the beacon may reveal now", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, sb)

	// the creator's two candidate maps, computed from public data
	sc := secretFor(cid)
	acc := mustCollection(cid).prov.acc
	uassert.True(t, strings.Contains(Provenance(cid), `"entropy":"`+acc+`"`), "acc is public")
	seedIfReveal := safe.Seed(cid, "1", safe.Salt(cid, sc, sb, acc))
	seedIfSilent := safe.Seed(cid, "1", safe.Salt(cid, "", sb, acc))
	uassert.True(t, seedIfReveal != seedIfSilent)

	// SAFE: the map was fixed when the beacon revealed; no choice is left
	uassert.Equal(t, types.StateFinal.String(), Info(cid).State.String())
	uassert.Equal(t, BadgeBeaconOnly, Info(cid).Badge)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "secrets are accepted only after the sale closed", func() {
		RevealCreatorSecret(cross(cur), cid, sc)
	})
	uassert.Equal(t, seedIfSilent, TokenSeed(cid, "1"))
	uassert.True(t, VerifyProvenance(cid))
	uassert.True(t, FairLaunch(cid))
}

// I-10 gap: the creator's window ends exactly where the beacon's grace
// begins; after Final no reveal or Finalize is accepted.
func TestRegress_I10_CreatorWindowBoundary(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 1) // Closed at this height; deadline = h + RevealWindowMin
	deadline := Info(cid).RevealDeadline
	uassert.Equal(t, runtime.ChainHeight()+RevealWindowMin, deadline)

	skip(deadline - BeaconGraceBlocks - 1 - runtime.ChainHeight()) // last creator block
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())

	skip(BeaconGraceBlocks + 1) // == deadline: the beacon may still follow
	uassert.Equal(t, deadline, runtime.ChainHeight())
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	uassert.Equal(t, BadgeBoth, Info(cid).Badge)
	uassert.True(t, FairLaunch(cid))

	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "only a closed collection", func() { Finalize(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "only after the sale closed", func() {
		RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	})

	// one block into the grace period the creator is refused
	c2 := newCollection(cur, 1)
	launch(cur, c2, true)
	beaconCommit(cur, c2)
	skip(10)
	mintTo(cur, c2, tAlice, 1)
	skip(Info(c2).RevealDeadline - BeaconGraceBlocks - runtime.ChainHeight())
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "reveal window ended", func() {
		RevealCreatorSecret(cross(cur), c2, secretFor(c2))
	})
}

// I-11 gap: Finalize is refused at revealDeadline and accepted one block
// later; the deadline follows a sell-out (early close) and is bounded by
// endHeight + RevealWindowMax.
func TestRegress_I11_DeadlineBoundary(cur realm, t *testing.T) {
	cid := newCollection(cur, 3)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 10 + MaxSaleBlocks, RevealWindow: RevealWindowMax,
		CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: true,
	})
	uassert.Equal(t, h+10+MaxSaleBlocks+RevealWindowMax, Info(cid).RevealDeadline) // the bound, before any sale
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 3) // sell-out long before endHeight
	closed := runtime.ChainHeight()
	uassert.Equal(t, closed+RevealWindowMax, Info(cid).RevealDeadline)
	uassert.True(t, Info(cid).RevealDeadline <= h+10+MaxSaleBlocks+RevealWindowMax)

	skip(RevealWindowMax) // == deadline
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "reveal window is open", func() { Finalize(cross(cur), cid) })
	skip(1)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeFallback, Info(cid).Badge)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tBob, "1") // the lock ended
}

// SA-I9: a sale that minted nothing cannot be locked into Final by anyone;
// the creator can still abort and relaunch.
func TestRegress_I9_ZeroMintStaysAbortable(cur realm, t *testing.T) {
	cid := newCollection(cur, 2)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(111 + RevealWindowMin + 1) // past endHeight and the reveal deadline
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "nothing was minted", func() { Finalize(cross(cur), cid) })
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), cid)
	uassert.Equal(t, types.StateDraft.String(), Info(cid).State.String())
}

// SA-M2 — useBeacon=false ("creator-only") leaves RA H-3 open: the creator
// knows sc and the accumulator is public, so it can compute the final map
// for every candidate last mint and pick the one that makes its own token
// "rarest" (stand-in rarity: smallest seed). Now (a) nobody may opt out of
// a configured beacon, (b) a creator-only collection has no reserve and is
// never a fair launch, (c) with the beacon the same grinding predicts
// nothing.
func TestRegress_M2_CreatorCannotGrindTheMap(cur realm, t *testing.T) {
	// (a) launch without the configured beacon is refused
	cid := newCollection(cur, 10)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	h := runtime.ChainHeight()
	uassert.AbortsContains(t, cur, "launch with useBeacon", func() {
		Launch(cross(cur), cid, types.LaunchSpec{
			StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
			CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)),
		})
	})

	// (c) the attack on a beacon launch: the creator reserves tid 1 and
	// grinds the last mint over 32 sybil addresses, but cannot know sb
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	ReserveTo(cross(cur), cid, tCreator, 1) // tid 1
	skip(10)
	mintTo(cur, cid, tAlice, 8) // tids 2..9
	sc := secretFor(cid)
	acc := mustCollection(cid).prov.acc
	hh := runtime.ChainHeight()
	best, bestSybil := "", address("")
	for i := 0; i < 32; i++ {
		sybil := testutils.TestAddress("sybil" + itoa(int64(i)))
		next := safe.MixEntropy(acc, sybil, hh, 10, 10)
		seed := safe.Seed(cid, "1", safe.Salt(cid, sc, "", next))
		if best == "" || seed < best {
			best, bestSybil = seed, sybil
		}
	}
	mintTo(cur, cid, bestSybil, 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, sc)
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	uassert.Equal(t, BadgeBoth, Info(cid).Badge)
	uassert.True(t, FairLaunch(cid))
	uassert.True(t, best != TokenSeed(cid, "1"), "SAFE: the ground map is not the final map")

	// (b) no beacon configured: creator-only is possible, without a reserve,
	// and is reported as consistent but not fair
	setBeacon(cur, "")
	defer setBeacon(cur, tBeacon)
	c2 := newCollection(cur, 2)
	launch(cur, c2, false)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "needs a beacon launch", func() { ReserveTo(cross(cur), c2, tCreator, 1) })
	skip(10)
	mintTo(cur, c2, tAlice, 2)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), c2, secretFor(c2))
	uassert.Equal(t, BadgeCreatorOnly, Info(c2).Badge)
	uassert.True(t, VerifyProvenance(c2), "the record is consistent")
	uassert.False(t, FairLaunch(c2), "but never a fair launch")
	uassert.True(t, strings.Contains(Provenance(c2), `"verified":true,"fair":false`))
	uassert.True(t, strings.Contains(Collection(c2), `"fair":false`))
}

// SA-L1 — usedCommits was global across roles and collections, so anyone
// could burn someone else's commitment: (a) front-run a BeaconCommit by
// launching an own draft with that value as "creator commit"; (b) an abort
// after the beacon committed made the (deterministic, design §4.4) beacon
// commitment unusable for the relaunch. Now reuse rules are per collection
// and only a revealed secret is burned.
func TestRegress_L1_NoCommitmentSquatting(cur realm, t *testing.T) {
	victim := newCollection(cur, 2)
	launch(cur, victim, true)
	hb := commitFor(victim, roleBeacon, beaconSecretFor(victim))

	// (a) the attacker launches with the victim's beacon commitment
	attacker := newCollection(cur, 1)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), attacker, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMin, CreatorCommit: hb, UseBeacon: true,
	})
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), victim, hb) // SAFE: accepted
	skip(10)
	mintTo(cur, victim, tAlice, 1) // the victim's sale works

	// (b) abort after the beacon committed, relaunch with the beacon
	v2 := newCollection(cur, 2)
	launch(cur, v2, true)
	beaconCommit(cur, v2)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), v2)
	h = runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), v2, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(v2, roleCreator, secretFor(v2)+"-relaunch"), UseBeacon: true,
	})
	beaconCommit(cur, v2) // SAFE: the same deterministic commitment is accepted again
	skip(10)
	mintTo(cur, v2, tAlice, 1)

	// a commitment whose secret went public is burned for its collection
	v3 := newCollection(cur, 2)
	launch(cur, v3, true)
	beaconCommit(cur, v3)
	skip(111) // past endHeight, nothing minted: Closed
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), v3, secretFor(v3))
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), v3)
	uassert.AbortsContains(t, cur, "already revealed", func() { launch(cur, v3, true) })
}

// SA-L2 — Pause used to be renewable at once, without limit. Now a running
// pause cannot be renewed and each scope has MaxPauseBlocks of budget per
// PauseWindowBlocks; unpausing early refunds the unused part.
func TestRegress_L2_PauseHasAHardBudget(cur realm, t *testing.T) {
	setup(cur)
	skip(2 * PauseWindowBlocks) // a fresh window whatever earlier tests did
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Pause(cross(cur), "trade")
	skip(MaxPauseBlocks - 1)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "cannot be renewed", func() { Pause(cross(cur), "trade") })
	skip(1)
	uassert.False(t, Paused("trade"), "the pause ended by itself")
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "budget", func() { Pause(cross(cur), "trade") })

	// next window: a new budget; an early unpause refunds the rest
	skip(PauseWindowBlocks)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Pause(cross(cur), "trade")
	skip(100)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Unpause(cross(cur), "trade")
	uassert.True(t, strings.Contains(PauseBudget("trade"), `"used":100,`))
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Pause(cross(cur), "trade")
	uassert.True(t, strings.Contains(PauseBudget("trade"), `"until":`+itoa(runtime.ChainHeight()+MaxPauseBlocks-100)+`,`))
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Unpause(cross(cur), "trade")
	uassert.False(t, Paused("trade"))
}
