package market

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

// Integration fixtures: real core, real mint/v1, a test SVG engine (genEngine).
// Coins are simulated as in mint/v1's tests: the envelope via SetOriginSend
// and the deposit via IssueCoins on this realm's address. Aborting calls are
// never given coins (revive() keeps state in test mode).

const (
	marketPath  = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/market/v1"
	mintPath    = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
	genesisPath = "gno.land/r/test/genesis" // the test engine's adapter realm
)

var (
	admin      = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06") // core admin, genesis engine author
	treasury   = testutils.TestAddress("treasury")                   // set at bootstrap, apart from the author
	creator    = testutils.TestAddress("creator")
	alice      = testutils.TestAddress("alice")
	bob        = testutils.TestAddress("bob")
	carol      = testutils.TestAddress("carol")
	marketAddr = chain.PackageAddress(marketPath)
	ready      bool
)

func setup(cur realm) {
	if ready {
		return
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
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

// genEngine is an SVG test engine with the platform author (the deployer)
// and a 100 bps author fee, so the engine-fee path of every sale stays
// covered (the real genesis adapter charges 0 %).
const genFeeBps = 100

type genEngine struct{}

func (genEngine) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "Genesis", Version: "test", Author: admin, FeeBps: genFeeBps,
		TraitTypes: []string{"Palette", "Rarity"}, MaxSVGBytes: 4096, Kind: engine.KindSVG,
	}
}

func (genEngine) ValidateParams(p string) error {
	if p == "" {
		return nil
	}
	return errBadParams
}

func (genEngine) TraitTypes(p string) []string { return []string{"Palette", "Rarity"} }

func (genEngine) CheckLaunch(cid, p string, maxSupply int64) error { return nil }

func (genEngine) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Palette", Value: in.Seed[:2]}, {Type: "Rarity", Value: "Common"}}
}

func (genEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><desc>` + in.Seed + `</desc></svg>`
}

func (genEngine) Media(in engine.Input) engine.Media { return engine.Media{} }

type paramErr struct{}

func (paramErr) Error() string { return "bad params" }

var errBadParams = paramErr{}

// scheduledDrop is a launched free drop of n tokens whose sale opens in 2
// blocks; royalty 500 bps to the creator.
func scheduledDrop(cur realm, n int64) string {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.Create(cross(cur), "Drop", "DRP", "", genesisPath, "", n, 500, "", "", "")
	h := runtime.ChainHeight()
	mint.AddPhase(cross(cur), cid, "public", "", h+2, h+100, 0, 0, 0, 0, 0)
	secret := strings.Repeat("m", 40) + cid
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secret), core.RevealWindowMin, false, "", "")
	return cid
}

// finalDrop is scheduledDrop sold out to alice and revealed: Final, tokens
// 1..n owned by alice.
func finalDrop(cur realm, n int64) string {
	cid := scheduledDrop(cur, n)
	skip(2)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, n, 0, "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, strings.Repeat("m", 40)+cid)
	return cid
}

// listed approves the market for tid and lists it as alice; returns the
// listing's sequence id.
func listed(cur realm, cid, tid string, price int64) string {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), cid, marketAddr, tid)
	return List(cross(cur), cid, tid, price)
}

// tokenDeposit is a listing's deposit return (the same for both approval
// paths: the per-token approval's own deposit is not compensated): core's
// default listing.deposit, pinned into each listing at List (CV-L2).
const tokenDeposit = int64(407_700)

func balance(addr address) int64 {
	return banker.NewReadonlyBanker().GetCoin(addr, "ugnot")
}

// attachCoins attaches amount to the next call and puts the coins on this
// realm's address. Callers set the caller with testing.SetRealm in the SAME
// function as the cross call (a SetRealm inside a returned helper does not
// reach it, observed on gno v1.7.0).
func attachCoins(amount int64) {
	coins := chain.Coins{{"ugnot", amount}}
	testing.IssueCoins(marketAddr, coins)
	testing.SetOriginSend(coins)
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
