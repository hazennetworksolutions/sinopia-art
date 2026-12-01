package mint

// Security audit regressions (2026-10-31, internal security audit).
// The former TestAuditPoC_* scenarios, now asserting the safe behaviour.

import (
	"chain"
	"chain/runtime"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// SA-L4 — a merkle allowlist with one address (root == leaf, empty proof)
// must let that address mint.
func TestRegress_L4_SingleLeafMerkleMints(cur realm, t *testing.T) {
	cid := create(cur, 5)
	root := safe.AllowlistLeaf(cid, alice)
	uassert.True(t, safe.MerkleVerify(root, root, ""))
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "allow", "merkle:"+root, h+5, h+50, 0, 0, 0, 0, 0)
	launch(cur, cid)
	skip(5)
	expectMintAbort(cur, t, "allowlist", bob, cid, 1, 0, 0, "")
	uassert.Equal(t, "1-1", buy(cur, t, alice, cid, 1, 0, 0, ""))
}

// SA-L5 — a payee that is the minter (or market, core) realm would strand
// its share forever (pay() to self). Such payees are refused at Create, and
// pay() refuses to pay its own realm.
func TestRegress_L5_PlatformRealmPayeeRefused(cur realm, t *testing.T) {
	setup(cur)
	marketAddr := chain.PackageAddress("gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/market/v1")
	// sinopia4: core's deny set also holds every other platform realm (M-17)
	assetsAddr := chain.PackageAddress("gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1")
	for _, bad := range []string{
		mintAddr.String() + ":10000",
		marketAddr.String() + ":10000",
		assetsAddr.String() + ":10000",
		core.SelfAddress().String() + ":10000",
		creator.String() + ":5000," + mintAddr.String() + ":5000",
	} {
		// no coins issued: the call aborts before paying anything
		testing.SetOriginSend(chain.Coins{{"ugnot", createFee}})
		testing.SetRealm(testing.NewUserRealm(creator))
		uassert.AbortsContains(t, cur, "platform realm", func() {
			Create(cross(cur), "Stuck", "STK", "", genesisPath, "", 5, 0, bad, "", "")
		})
		testing.SetOriginSend(chain.Coins{{"ugnot", createFee}})
		testing.SetRealm(testing.NewUserRealm(creator))
		uassert.AbortsContains(t, cur, "platform realm", func() {
			Create(cross(cur), "Stuck", "STK", "", genesisPath, "", 5, 0, "", bad, "")
		})
	}
	testing.SetOriginSend(chain.Coins{})
}

// SA-I5 — the primary protocol fee is frozen at Launch: a later fee rise
// does not apply to a running sale (a decrease does). Runs after the
// collections above; core is past bootstrap, so the op waits the timelock.
func TestRegress_I5_PrimaryFeeFrozenAtLaunch(cur realm, t *testing.T) {
	cid := create(cur, 5)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+core.TimelockBlocks+500, 10_000, 10_000, 0, 0, 0)
	launch(cur, cid)
	testing.SetRealm(testing.NewUserRealm(admin))
	id := core.ProposeOp(cross(cur), core.OpFeePrimary, "500")
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), id)
	uassert.Equal(t, int64(500), core.FeeConfig().PrimaryBps)
	uassert.Equal(t, int64(250), core.PrimaryFeeBps(cid))

	treasuryBefore := balance(treasury)
	creatorBefore := balance(creator)
	authorBefore := balance(admin) // genesis engine author: 100 bps
	buy(cur, t, alice, cid, 1, 10_000, 10_000, "")
	uassert.Equal(t, treasuryBefore+250, balance(treasury))
	uassert.Equal(t, authorBefore+100, balance(admin))
	uassert.Equal(t, creatorBefore+9_650, balance(creator))

	testing.SetRealm(testing.NewUserRealm(admin))
	id = core.ProposeOp(cross(cur), core.OpFeePrimary, "250")
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), id)
}
