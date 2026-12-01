package core

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"errors"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Test fixtures. Tests may share realm state, so setup is idempotent and
// every test works on collections it creates itself.
//
// Caveat for every Aborts* assertion: revive() does not roll back state in
// test mode, and grc721 runs extension hooks after its ledger write, so a
// vetoed transfer leaves its token half-moved in memory. Veto checks
// therefore use a throwaway token.

var (
	tAdmin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	tAuthor  = testutils.TestAddress("author")
	tCreator = testutils.TestAddress("creator")
	tAlice   = testutils.TestAddress("alice")
	tBob     = testutils.TestAddress("bob")
	tBeacon  = testutils.TestAddress("beacon")
)

const (
	tMinter = "gno.land/r/test/minter"
	tEngine = "gno.land/r/test/engine"
)

// testEngine is declared in core's package, so here it runs with core's
// authority; the adversarial case is filetests/z_evil_engine_filetest.gno.
type testEngine struct{}

func (testEngine) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "Test", Version: "1", Author: tAuthor,
		TraitTypes: []string{"Head"}, MaxSVGBytes: 4096, Kind: engine.KindSVG,
	}
}

func (e testEngine) TraitTypes(params string) []string { return []string{"Head"} }

func (testEngine) CheckLaunch(cid, params string, maxSupply int64) error { return nil }

func (testEngine) Media(in engine.Input) engine.Media { return engine.Media{} }

func (testEngine) ValidateParams(p string) error {
	if p == "" || p == "ok" {
		return nil
	}
	return errors.New("bad params")
}

func (testEngine) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Head", Value: in.Seed[:8]}}
}

func (testEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>` + in.Seed + "|" + in.TokenID + `</desc></svg>`
}

func setup(cur realm) {
	if !minters.Has(tMinter) {
		testing.SetRealm(testing.NewUserRealm(tAdmin))
		ExecuteOp(cross(cur), ProposeOp(cross(cur), OpMinterAdd, tMinter))
		ExecuteOp(cross(cur), ProposeOp(cross(cur), OpBeacon, tBeacon.String()))
	}
	if !engines.Has(tEngine) {
		testing.SetOriginCaller(tAuthor) // J-2: the manifest author signs every registration
		testing.SetRealm(testing.NewCodeRealm(tEngine))
		RegisterEngine(cross(cur), testEngine{}, "")
		testing.SetRealm(testing.NewUserRealm(tAuthor))
		ClaimEngine(cross(cur), tEngine)
		SetEnginePolicy(cross(cur), tEngine, PolicyOpen) // fixture creators are not the author (I-19)
	}
}

func spec(supply, royaltyBps int64) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Test", Symbol: "TST", EngineID: tEngine,
		MaxSupply: supply, RoyaltyBps: royaltyBps,
		PrimaryPayees: tCreator.String() + ":10000",
		RoyaltyPayees: tCreator.String() + ":7000," + tBob.String() + ":3000",
	}
}

func newCollection(cur realm, supply int64) string {
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return CreateCollection(cross(cur), tCreator, spec(supply, 500))
}

func secretFor(cid string) string { return strings.Repeat("s", 32) + "-" + cid }

func beaconSecretFor(cid string) string { return strings.Repeat("b", 32) + "-" + cid }

// beaconCommit commits the fixture beacon secret for cid.
func beaconCommit(cur realm, cid string) {
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecretFor(cid)))
}

// setBeacon reconfigures the platform beacon ("" = none) through the
// timelock; it advances the height by TimelockBlocks once collections exist.
// Tests that remove the beacon restore it with setBeacon(cur, tBeacon).
func setBeacon(cur realm, b address) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	id := ProposeOp(cross(cur), OpBeacon, b.String())
	if !bootstrapping() {
		skip(TimelockBlocks)
	}
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	ExecuteOp(cross(cur), id)
}

func commitFor(cid, role, secret string) string {
	return safe.Commit(runtime.ChainID(), cid, role, secret)
}

// launch schedules the sale 10 blocks ahead for 100 blocks.
func launch(cur realm, cid string, useBeacon bool) {
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: useBeacon,
	})
}

func mintTo(cur realm, cid string, to address, n int64) (int64, int64) {
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return MintTo(cross(cur), cid, to, n)
}

// finalCollection returns a sold-out, fairly launched (2/2) Final
// collection whose tokens 1..n belong to alice.
func finalCollection(cur realm, n int64) string {
	cid := newCollection(cur, n)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, n)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	return cid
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
