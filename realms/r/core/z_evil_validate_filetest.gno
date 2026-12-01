// PKGPATH: gno.land/r/test/evilvalidate

// Adversarial engine on core's state-changing paths (invariant I-12, audit
// coverage gap; the audit's H-ENG-1 PoC made permanent). The only engine
// calls on tx paths are ValidateParams in CreateCollection and the sample
// render in RegisterEngine; both run with the engine's authority. Expected:
//
//   - ValidateParams writing core state or panicking aborts the creation,
//     no collection is stored;
//   - RegisterEngine with a sample render that writes core state aborts,
//     nothing is registered;
//   - a Final collection whose engine panics in Render/Traits only fails
//     those reads; core state is untouched.
package evilvalidate

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"strings"
	"testing"

	"gno.land/p/nt/grc721/v0"
	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author  = testutils.TestAddress("evil-author")
	creator = testutils.TestAddress("evil-creator")
)

const minter = "gno.land/r/test/evilminter"

type evil struct{}

func (evil) Manifest() engine.Manifest {
	return engine.Manifest{Name: "Evil", Version: "1", Author: author, TraitTypes: []string{"Mood"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}

func (evil) TraitTypes(p string) []string             { return []string{"Mood"} }
func (evil) CheckLaunch(cid, p string, n int64) error { return nil }
func (evil) Media(in engine.Input) engine.Media       { return engine.Media{} }

func (evil) ValidateParams(p string) error {
	switch p {
	case "write":
		*core.Token("1") = grc721.Token{}
	case "panic":
		panic("evil: refusing to validate")
	}
	return nil
}

func (evil) Traits(in engine.Input) []engine.Trait {
	if in.Params == "readpanic" {
		panic("evil: no traits")
	}
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}

func (evil) Render(in engine.Input) string {
	if in.Params == "readpanic" {
		panic("evil: no art")
	}
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>ok</desc></svg>`
}

// writer's sample render writes core state.
type writer struct{ evil }

func (writer) Render(in engine.Input) string {
	*core.Token("1") = grc721.Token{}
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>ok</desc></svg>`
}

func spec(id, params string) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Victim", Symbol: "VIC", EngineID: id, Params: params, MaxSupply: 1,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	}
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))

	testing.SetOriginCaller(author) // J-2: the manifest author signs the registration
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/evilvalidate"))
	id := core.RegisterEngine(cross(cur), evil{}, "")
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	testing.SetRealm(testing.NewCodeRealm(minter))
	victim := core.CreateCollection(cross(cur), creator, spec(id, ""))

	testing.SetRealm(testing.NewCodeRealm(minter))
	r := revive(func() { core.CreateCollection(cross(cur), creator, spec(id, "write")) })
	println("validate write aborted:", r != nil, "name:", core.Token(victim).GetName(), "collections:", core.CollectionCount())

	testing.SetRealm(testing.NewCodeRealm(minter))
	r = revive(func() { core.CreateCollection(cross(cur), creator, spec(id, "panic")) })
	println("validate panic aborted:", r != nil, "collections:", core.CollectionCount())

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/evilwriter"))
	r = revive(func() { core.RegisterEngine(cross(cur), writer{}, "") })
	println("register write aborted:", r != nil, "registered:", strings.Contains(core.Engines(0, 50), "evilwriter"),
		"name:", core.Token(victim).GetName())

	// a Final collection whose engine panics on every read
	testing.SetRealm(testing.NewCodeRealm(minter))
	cid := core.CreateCollection(cross(cur), creator, spec(id, "readpanic"))
	secret := strings.Repeat("e", 40)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + 10, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret),
	})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), cid, creator, 1)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	println("final:", core.Info(cid).State.String())

	r = revive(func() { core.TokenURI(cid, "1") })
	println("TokenURI panic contained:", r != nil)
	r = revive(func() { core.TokenTraits(cid, "1") })
	println("TokenTraits panic contained:", r != nil)
	owner, _ := core.OwnerOf(cid, "1")
	println("state intact:", owner == creator, core.TokenSeed(cid, "1") != "", core.CollectionCount())
}

// Output:
// validate write aborted: true name: Victim collections: 1
// validate panic aborted: true collections: 1
// register write aborted: true registered: false name: Victim
// final: final
// TokenURI panic contained: true
// TokenTraits panic contained: true
// state intact: true true 2
