package core

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// Leaves bootstrap (a collection exists) so ops are timelocked.
func TestAdminTimelockAndCaps(cur realm, t *testing.T) {
	newCollection(cur, 1)
	before := FeeConfig()

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "admin only", func() { ProposeOp(cross(cur), OpFeePrimary, "100") })

	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "bps", func() { ProposeOp(cross(cur), OpFeePrimary, "501") })
	uassert.AbortsContains(t, cur, "above cap", func() { ProposeOp(cross(cur), OpFeeCreate, "1000000001") })
	uassert.AbortsContains(t, cur, "unknown op", func() { ProposeOp(cross(cur), "token.move", "x") })
	uassert.AbortsContains(t, cur, "invalid address", func() { ProposeOp(cross(cur), OpTreasury, "g1nope") })
	// SA-L5: the treasury can never be a platform realm that cannot spend
	uassert.AbortsContains(t, cur, "platform realm", func() { ProposeOp(cross(cur), OpTreasury, SelfAddress().String()) })
	uassert.AbortsContains(t, cur, "minter realm", func() {
		ProposeOp(cross(cur), OpTreasury, chain.PackageAddress(tMinter).String())
	})

	id := ProposeOp(cross(cur), OpFeePrimary, "300")
	uassert.True(t, strings.Contains(PendingOps(0, 50), `"op":"fee.primary"`))
	uassert.AbortsContains(t, cur, "timelocked", func() { ExecuteOp(cross(cur), id) })
	uassert.Equal(t, before.PrimaryBps, FeeConfig().PrimaryBps)

	skip(TimelockBlocks)
	ExecuteOp(cross(cur), id)
	uassert.Equal(t, int64(300), FeeConfig().PrimaryBps)
	uassert.AbortsContains(t, cur, "unknown op", func() { ExecuteOp(cross(cur), id) })

	cancelled := ProposeOp(cross(cur), OpFeeSecondary, "0")
	CancelOp(cross(cur), cancelled)
	uassert.AbortsContains(t, cur, "unknown op", func() { ExecuteOp(cross(cur), cancelled) })

	// restore for other tests
	restore := ProposeOp(cross(cur), OpFeePrimary, "250")
	skip(TimelockBlocks)
	ExecuteOp(cross(cur), restore)
}

func TestAdminTransferIsTwoStep(cur realm, t *testing.T) {
	newCollection(cur, 1)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	id := ProposeOp(cross(cur), OpAdminTransfer, tBob.String())
	skip(TimelockBlocks)
	ExecuteOp(cross(cur), id)
	uassert.Equal(t, tAdmin, Admin())

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "no pending admin", func() { AcceptAdmin(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(tBob))
	AcceptAdmin(cross(cur))
	uassert.Equal(t, tBob, Admin())

	// hand it back so other tests keep working
	id = ProposeOp(cross(cur), OpAdminTransfer, tAdmin.String())
	skip(TimelockBlocks)
	ExecuteOp(cross(cur), id)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	AcceptAdmin(cross(cur))
	uassert.Equal(t, tAdmin, Admin())
}

// I-2: pause stops new activity only, and expires by itself (the budget
// and renewal rules are in zz_audit_provenance_regress_test.gno, SA-L2).
func TestPauseNeverBlocksExits(cur realm, t *testing.T) {
	cid := finalCollection(cur, 2)
	draft := newCollection(cur, 1)
	launch(cur, draft, true)
	beaconCommit(cur, draft)

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "admin only", func() { Pause(cross(cur), "mint") })

	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "scope", func() { Pause(cross(cur), "transfer") })
	Pause(cross(cur), "create")
	Pause(cross(cur), "mint")
	uassert.True(t, Paused("mint"))

	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "paused: create", func() { CreateCollection(cross(cur), tCreator, spec(1, 0)) })
	skip(10)
	uassert.AbortsContains(t, cur, "paused: mint", func() { mintTo(cur, draft, tAlice, 1) })

	// exits stay open
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tBob, "1")
	Burn(cross(cur), cid, "2")
	DistributeRoyalties(cross(cur), cid)

	skip(MaxPauseBlocks)
	uassert.False(t, Paused("mint"))
	uassert.False(t, Paused("create"))

	testing.SetRealm(testing.NewUserRealm(tAdmin))
	Pause(cross(cur), "trade")
	Unpause(cross(cur), "trade")
	uassert.False(t, Paused("trade"))

	// Realm state outlives a test but the block height does not (each test
	// starts from the default height), so leave nothing paused behind.
	Unpause(cross(cur), "create")
	Unpause(cross(cur), "mint")
}
