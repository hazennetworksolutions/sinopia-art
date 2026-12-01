package mint

// Engine-author fee on primary sales and the P2 wallet-cap guard. Runs after
// zz_audit_*: core is past bootstrap, so admin ops wait the timelock.

import (
	"chain"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// setEngineCap changes the platform's engine-fee cap through the timelock.
func setEngineCap(cur realm, bps string) {
	testing.SetRealm(testing.NewUserRealm(admin))
	id := core.ProposeOp(cross(cur), core.OpFeeEngine, bps)
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), id)
}

// A collection by someone else than the engine's author pays the author
// genFeeBps of every primary sale; I-4 holds to the unit and
// Quote predicts the split exactly.
func TestEngineFeeOnPrimarySale(cur realm, t *testing.T) {
	cid := fixedSale(cur, 10, 10_001, 0)
	author, bps := core.EngineFee(cid)
	uassert.Equal(t, admin, author)
	uassert.Equal(t, int64(genFeeBps), bps)
	uassert.True(t, strings.Contains(core.Collection(cid), `"engineAuthor":"`+author.String()+`","engineFeeBps":100`))

	cost := int64(2 * 10_001)
	protocol := safe.BpsOf(cost, core.PrimaryFeeBps(cid))
	engineFee := safe.BpsOf(cost, bps)
	uassert.Equal(t, int64(200), engineFee) // floor(20002 * 100 / 10000)
	q := Quote(cid, 2, runtime.ChainHeight())
	uassert.True(t, strings.Contains(q, `"cost":20002,"protocolFee":`+itoa(protocol)+`,"protocolBps":250,"engineFee":200,"engineBps":100`), q)
	uassert.True(t, strings.Contains(q, `"payees":[{"address":"`+creator.String()+`","amount":`+itoa(cost-protocol-engineFee)+`}]`), q)

	tB, aB, cB, bB := balance(treasury), balance(author), balance(creator), balance(bob)
	buy(cur, t, bob, cid, 2, 10_001, cost+7, "")
	uassert.Equal(t, tB+protocol, balance(treasury))
	uassert.Equal(t, aB+engineFee, balance(author))
	uassert.Equal(t, cB+cost-protocol-engineFee, balance(creator))
	uassert.Equal(t, bB+7, balance(bob)) // refund
	// I-4: every attached unit accounted for
	uassert.Equal(t, cost+7, (balance(treasury)-tB)+(balance(author)-aB)+(balance(creator)-cB)+(balance(bob)-bB))
}

// No double charge: the engine's author launching its own collection pays
// no engine fee (its payees already get the sale).
func TestEngineFeeWaivedForTheAuthor(cur realm, t *testing.T) {
	setup(cur)
	author := admin
	attachCoins(createFee)
	testing.SetRealm(testing.NewUserRealm(author))
	cid := Create(cross(cur), "Own Engine", "OWN", "", genesisPath, "", 5, 0, "", "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(author))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+50, 10_000, 10_000, 0, 0, 0)
	testing.SetRealm(testing.NewUserRealm(author))
	Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)), core.RevealWindowMin, false, "", "")
	skip(5)

	_, bps := core.EngineFee(cid)
	uassert.Equal(t, int64(0), bps)
	tB, aB := balance(treasury), balance(author)
	buy(cur, t, alice, cid, 1, 10_000, 10_000, "")
	uassert.Equal(t, tB+250, balance(treasury))
	uassert.Equal(t, aB+9_750, balance(author)) // creator share only, no engine fee on top
}

// The engine fee is snapshotted at Launch: lowering the platform cap lowers
// it for running sales, raising the cap never raises a snapshot; a
// collection launched under a low cap keeps it.
func TestEngineFeeSnapshotAndCap(cur realm, t *testing.T) {
	early := create(cur, 10)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), early, "public", "", h+5, h+4*core.TimelockBlocks, 10_000, 10_000, 0, 0, 0)
	launch(cur, early)

	setEngineCap(cur, "50")
	_, bps := core.EngineFee(early)
	uassert.Equal(t, int64(50), bps, "a lower cap applies at once")
	aB := balance(admin)
	buy(cur, t, alice, early, 1, 10_000, 10_000, "")
	uassert.Equal(t, aB+50, balance(admin))

	late := create(cur, 10)
	testing.SetRealm(testing.NewUserRealm(creator))
	h = runtime.ChainHeight()
	AddPhase(cross(cur), late, "public", "", h+5, h+3*core.TimelockBlocks, 10_000, 10_000, 0, 0, 0)
	launch(cur, late) // snapshots 50

	setEngineCap(cur, "500")
	_, bps = core.EngineFee(early)
	uassert.Equal(t, int64(100), bps, "back to the Launch snapshot, never above it")
	_, bps = core.EngineFee(late)
	uassert.Equal(t, int64(50), bps, "the cap at Launch stays the ceiling")

	testing.SetRealm(testing.NewUserRealm(admin))
	uassert.AbortsContains(t, cur, "bps", func() { core.ProposeOp(cross(cur), core.OpFeeEngine, "501") })
}

// P2 guard (I-9 with a derived counter): MintedBy is the grc721 balance
// minus reserves, which is only a lifetime count while no token can leave
// the wallet. Here the wallet cap would be evaded by moving tokens away
// mid-sale; the pre-Final lock refuses the move, so the cap holds. If the
// lock is ever relaxed, the transfer below stops aborting and this test
// fails — MintedBy must then be stored again.
func TestRegress_P2_WalletCapNeedsThePreFinalLock(cur realm, t *testing.T) {
	cid := fixedSale(cur, 20, 0, 2)
	buy(cur, t, alice, cid, 2, 0, 0, "")
	uassert.Equal(t, int64(2), core.MintedBy(cid, alice))
	expectMintAbort(cur, t, "wallet cap", alice, cid, 1, 0, 0, "")
	// the evasion attempts (last: a vetoed move leaves test-mode memory
	// half-written, fixture caveat)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "locked until", func() { core.TransferFrom(cross(cur), cid, alice, bob, "1") })
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "locked until", func() { core.Burn(cross(cur), cid, "2") })
}
