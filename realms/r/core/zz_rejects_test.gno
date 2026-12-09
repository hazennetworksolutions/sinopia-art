package core

// What the chain rejects: one place that lists, as tests, the calls core
// refuses and the exact message it gives. Each case runs the real core code
// in the GnoVM (`gno test`), in CI on every change to realms/ and daily.
// Engine attacks on core state are in z_evil_engine_filetest.gno and
// z_evil_validate_filetest.gno; SVG attacks in p/safe/v2 (zz_audit_svg_*).

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var tStranger = testutils.TestAddress("stranger")

func TestRejects_MintFromAnotherRealm(cur realm, t *testing.T) {
	cid := newCollection(cur, 3)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	// a realm that is not the collection's bound minter cannot create tokens
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsContains(t, cur, "only the collection's bound minter", func() {
		MintTo(cross(cur), cid, tStranger, 1)
	})
	// a wallet cannot either
	testing.SetRealm(testing.NewUserRealm(tStranger))
	uassert.AbortsContains(t, cur, "only the collection's bound minter", func() {
		MintTo(cross(cur), cid, tStranger, 1)
	})
	uassert.Equal(t, int64(0), Info(cid).Minted)
}

func TestRejects_BeaconImpersonation(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	testing.SetRealm(testing.NewUserRealm(tStranger))
	uassert.AbortsContains(t, cur, "only the configured beacon can commit", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, strings.Repeat("x", 40)))
	})
}

func TestRejects_WrongOrEarlySecret(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	// while the sale is open no secret is accepted
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "secrets are accepted only after the sale closed", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	mintTo(cur, cid, tAlice, 1) // sold out: Closed
	// a secret that does not match the commitment
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "secret does not match the creator commitment", func() {
		RevealCreatorSecret(cross(cur), cid, strings.Repeat("z", 40))
	})
	// someone else revealing the creator's secret
	testing.SetRealm(testing.NewUserRealm(tStranger))
	uassert.AbortsContains(t, cur, "creator", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	// the beacon cannot go first outside its grace window
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "the beacon reveals after the creator", func() {
		RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	})
}

func TestRejects_TransferBeforeReveal(cur realm, t *testing.T) {
	cid := newCollection(cur, 2)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 2)
	// tokens stay with their minter until the map is final
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "tokens are locked until the collection is final", func() {
		TransferFrom(cross(cur), cid, tAlice, tBob, "2")
	})
}

func TestRejects_AdminPowers(cur realm, t *testing.T) {
	setup(cur)
	newCollection(cur, 1) // past bootstrap: every op waits for the timelock
	testing.SetRealm(testing.NewUserRealm(tStranger))
	uassert.AbortsContains(t, cur, "admin only", func() { ProposeOp(cross(cur), OpFeePrimary, "100") })
	uassert.AbortsContains(t, cur, "admin only", func() { Pause(cross(cur), "mint") })
	// the admin itself waits out the timelock
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	id := ProposeOp(cross(cur), OpFeePrimary, "100")
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "timelocked until height", func() { ExecuteOp(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	CancelOp(cross(cur), id)
	// fees have hard caps no op can pass
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "bps", func() { ProposeOp(cross(cur), OpFeePrimary, "501") })
}

func TestRejects_BeaconSecretFromAnotherAddress(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	// even with the right secret, only the configured beacon reveals it
	testing.SetRealm(testing.NewUserRealm(tStranger))
	uassert.AbortsContains(t, cur, "only the configured beacon can reveal", func() {
		RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	})
}

// Defense in depth: no public call path reaches these states (Mint and
// Reserve wait for the beacon's commitment; the beacon's reveal finalizes at
// once). The guards stay, and these white-box tests set the state directly
// to prove they hold if a later change ever made it reachable.

func TestDefense_BeaconCannotCommitAfterMints(cur realm, t *testing.T) {
	cid := newCollection(cur, 2)
	launch(cur, cid, true)
	mintBatchTo(mustCollection(cid), tAlice, 1, runtime.ChainHeight())
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "too late: tokens were minted before the beacon committed", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecretFor(cid)))
	})
}

func TestDefense_CreatorCannotRevealAfterBeacon(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	mustCollection(cid).prov.beaconRevealed = true
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "the beacon revealed first; the outcome is fixed", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
}
