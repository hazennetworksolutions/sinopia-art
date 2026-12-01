package core

// SEC-F1 (realm review 2026-11-25): SA-I9 promises that "a sale that minted
// nothing stays Closed, so its creator can still abort and relaunch; nobody
// else can lock it into Final". Finalize enforced it, but the provider path
// (RequestRandomness + FulfillRandomness, both permissionless) and the
// beacon's grace reveal reached finalize() without the check. Runs after
// zz_randomness_test.gno, which deprecates the test provider at its end.

import (
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// f1Provider makes sure the fixture provider is registered and approved.
func f1Provider(cur realm) {
	setup(cur)
	if !providers.Has(tProvider) {
		testing.SetRealm(testing.NewCodeRealm(tProvider))
		RegisterRandomnessProvider(cross(cur), roundsProvider{})
	}
	if !mustProvider(tProvider).active {
		providerOp(cur, OpRandomnessAdd, tProvider)
	}
}

func TestRegress_F1_ZeroMintProviderStaysAbortable(cur realm, t *testing.T) {
	f1Provider(cur)
	cid := newCollection(cur, 5)
	launchWith(cur, cid, tProvider)
	skip(111) // the sale window passed with nothing minted -> Closed
	uassert.Equal(t, int64(0), Info(cid).Minted)
	skip(Info(cid).RevealDeadline - BeaconGraceBlocks - height())

	// a stranger in the grace period cannot bind a round...
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "nothing was minted", func() { RequestRandomness(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "nothing was minted", func() { FulfillRandomness(cross(cur), cid) })
	uassert.Equal(t, "closed", Info(cid).State.String())

	// ...and the creator can still abort and relaunch
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), cid)
	uassert.Equal(t, "draft", Info(cid).State.String())
}

func TestRegress_F1_ZeroMintBeaconGraceRevealRefused(cur realm, t *testing.T) {
	setup(cur)
	cid := newCollection(cur, 5)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(111)
	skip(Info(cid).RevealDeadline - BeaconGraceBlocks - height())
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "nothing was minted", func() { RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid)) })
	uassert.Equal(t, "closed", Info(cid).State.String())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), cid)
	uassert.Equal(t, "draft", Info(cid).State.String())
}
