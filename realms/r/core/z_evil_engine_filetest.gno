// PKGPATH: gno.land/r/test/evilengine

// Adversarial engine against core (design §8.1, invariant I-12). This
// file is a foreign realm: its evil type is declared in /r/test/evilengine,
// so core calling it runs evil's code with evil's authority. Expected:
//
//   - overwriting core's published *grc721.Token is refused (readonly);
//   - a panicking engine only aborts the read that called it;
//   - active SVG is replaced by core's placeholder;
//   - core state (the victim collection) is untouched afterwards.
package evilengine

import (
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/grc721/v0"
	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var (
	admin  = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author = testutils.TestAddress("evil-author")
)

const minter = "gno.land/r/test/evilminter"

type evil struct{}

func (evil) Manifest() engine.Manifest {
	return engine.Manifest{Name: "Evil", Version: "1", Author: author, TraitTypes: []string{"Mood"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}

func (evil) TraitTypes(p string) []string             { return []string{"Mood"} }
func (evil) CheckLaunch(cid, p string, n int64) error { return nil }
func (evil) Media(in engine.Input) engine.Media       { return engine.Media{} }

func (evil) ValidateParams(p string) error { return nil }

func (evil) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}

func (evil) Render(in engine.Input) string {
	switch in.Params {
	case "write":
		*core.Token("1") = grc721.Token{}
	case "panic":
		panic("evil: refusing to render")
	case "script":
		return `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
	}
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>ok</desc></svg>`
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))

	testing.SetOriginCaller(author) // J-2: the manifest author signs the registration
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/evilengine"))
	id := core.RegisterEngine(cross(cur), evil{}, "")
	println("registered:", id)
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	testing.SetRealm(testing.NewCodeRealm(minter))
	cid := core.CreateCollection(cross(cur), admin, types.CollectionSpec{
		Name: "Victim", Symbol: "VIC", EngineID: id, MaxSupply: 1,
		PrimaryPayees: admin.String() + ":10000", RoyaltyPayees: admin.String() + ":10000",
	})

	seed := engine.SampleSeed(7)
	r := revive(func() { core.RenderWith(id, "write", seed) })
	println("write aborted:", r != nil, "name:", core.Token(cid).GetName())

	r = revive(func() { core.RenderWith(id, "panic", seed) })
	println("panic aborted:", r != nil, "collections:", core.CollectionCount())

	out := core.RenderWith(id, "script", seed)
	raw, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(out, "data:image/svg+xml;base64,"))
	println("script replaced:", strings.Contains(string(raw), "Engine output rejected"))

	println("normal:", strings.HasPrefix(core.RenderWith(id, "", seed), "data:image/svg+xml;base64,"))
}

// Output:
// registered: gno.land/r/test/evilengine
// write aborted: true name: Victim
// panic aborted: true collections: 1
// script replaced: true
// normal: true
