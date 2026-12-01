package mint

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Integration fixtures: real core, this minter, and a test SVG engine (author
// = the deployer, 100 bps author fee so the engine-fee path stays covered;
// the real genesis adapter charges 0 % and has its own tests). Core treats
// every engine through the same interface, so mint's behaviour does not
// depend on which one.
//
// Coins: in tests SetOriginSend only describes the envelope; the coins are
// put on this realm's address with IssueCoins, as the chain would before the
// call. I-3 is then checked as "this realm's balance after == before".
//
// Caveat: revive() does not roll back state in test mode, so an aborting
// call is never given coins (it would leave them on this realm).

const (
	mintPath    = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
	genesisPath = "gno.land/r/test/genesis" // the test engine's adapter realm
	createFee   = 1000
)

var (
	admin    = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06") // core's initial admin, genesis engine author
	treasury = testutils.TestAddress("treasury")                   // set at bootstrap, apart from the engine author
	creator  = testutils.TestAddress("creator")
	alice    = testutils.TestAddress("alice")
	bob      = testutils.TestAddress("bob")
	carol    = testutils.TestAddress("carol")
	ready    bool
	mintAddr = chain.PackageAddress(mintPath)
)

// setup runs while core has no collection yet, so admin ops apply at once.
func setup(cur realm) {
	if ready {
		return
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpFeeCreate, "1000"))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpTreasury, treasury.String()))
	testing.SetOriginCaller(admin)
	testing.SetRealm(testing.NewCodeRealm(genesisPath))
	core.RegisterEngine(cross(cur), genEngine{}, "")
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ClaimEngine(cross(cur), genesisPath)
	core.SetEnginePolicy(cross(cur), genesisPath, core.PolicyOpen)
	ready = true
}

// --- test engine -----------------------------------------------------------------

const genFeeBps = 100 // the test engine author's fee (exercises the engine-fee path)

// genEngine is an SVG engine with genesis' trait names (Palette, Rarity).
type genEngine struct{}

func (genEngine) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "Genesis", Version: "test", Author: admin, FeeBps: genFeeBps,
		TraitTypes: []string{"Palette", "Rarity"}, MaxSVGBytes: 4096, Kind: engine.KindSVG,
	}
}

// params: "" or "gate" (CheckLaunch refuses: an unbound upload, T14).
func (genEngine) ValidateParams(p string) error {
	if p == "" || p == "gate" {
		return nil
	}
	return errBadParams
}

func (genEngine) TraitTypes(p string) []string { return []string{"Palette", "Rarity"} }

func (genEngine) CheckLaunch(cid, p string, maxSupply int64) error {
	if p == "gate" {
		return errGate
	}
	return nil
}

func (genEngine) Traits(in engine.Input) []engine.Trait {
	rarity := "Common"
	if in.Seed[0] >= 'c' {
		rarity = "Rare"
	}
	return []engine.Trait{{Type: "Palette", Value: in.Seed[:2]}, {Type: "Rarity", Value: rarity}}
}

func (genEngine) Render(in engine.Input) string { return genSVG(in.Seed) }

func (genEngine) Media(in engine.Input) engine.Media { return engine.Media{} }

func genSVG(seed string) string {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><desc>` + seed + `</desc></svg>`
}

type paramErr struct{}

func (paramErr) Error() string { return "bad params" }

var errBadParams = paramErr{}

type gateErr struct{}

func (gateErr) Error() string { return "store not bound" }

var errGate = gateErr{}

func balance(addr address) int64 {
	return banker.NewReadonlyBanker().GetCoin(addr, "ugnot")
}

// send makes `who` the caller with `amount` ugnot attached and on our address.
// attachCoins attaches amount to the next call and puts the coins on this
// realm's address, as the chain does before a MsgCall runs.
//
// Callers then set the caller with testing.SetRealm in the SAME function as
// the cross call: a SetRealm made inside a helper that returns before the
// call does not reach it (observed on gno v1.7.0).
func attachCoins(amount int64) {
	coins := chain.Coins{{"ugnot", amount}}
	if amount > 0 {
		testing.IssueCoins(mintAddr, coins)
	}
	testing.SetOriginSend(coins)
}

func create(cur realm, supply int64) string {
	setup(cur)
	attachCoins(createFee)
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := Create(cross(cur), "Genesis Test", "GEN", "test drop", genesisPath, "", supply, 500, "", "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	return cid
}

func secretFor(cid string) string { return strings.Repeat("k", 40) + cid }

func launch(cur realm, cid string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)), core.RevealWindowMin, false, "", "")
}

// fixedSale creates a collection with one public fixed-price phase that
// opens in 5 blocks, launches it and moves to the opening block.
func fixedSale(cur realm, supply, price, walletCap int64) string {
	cid := create(cur, supply)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+500, price, price, 0, 0, walletCap)
	launch(cur, cid)
	skip(5)
	return cid
}

// buy mints with exactly `amount` attached and asserts I-3 for this realm.
func buy(cur realm, t *testing.T, who address, cid string, count, maxUnit, amount int64, proof string) string {
	before := balance(mintAddr)
	attachCoins(amount)
	testing.SetRealm(testing.NewUserRealm(who))
	got := Mint(cross(cur), cid, count, maxUnit, proof)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
	uassert.Equal(t, before, balance(mintAddr), "I-3: minter balance must not change")
	return got
}

func expectMintAbort(cur realm, t *testing.T, msg string, who address, cid string, count, maxUnit, amount int64, proof string) {
	testing.SetOriginSend(chain.Coins{{"ugnot", amount}}) // no coins issued: the call aborts
	testing.SetRealm(testing.NewUserRealm(who))
	uassert.AbortsContains(t, cur, msg, func() { Mint(cross(cur), cid, count, maxUnit, proof) })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
}

// skip advances n blocks and keeps the rest of the test context.
// testing.SkipHeights replaces the whole context, which blanks the chain id
// every commitment is bound to (safe.Commit) and the current caller.
func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}
