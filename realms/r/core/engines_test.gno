package core

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

// scriptEngine renders active content for every non-sample seed.
type scriptEngine struct{ testEngine }

func (scriptEngine) Render(in engine.Input) string {
	if in.Seed == engine.SampleInput().Seed {
		return testEngine{}.Render(in)
	}
	return `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
}

// badManifest claims a trait type twice.
type badManifest struct{ testEngine }

func (badManifest) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.TraitTypes = []string{"Head", "Head"}
	return m
}

func TestRegisterEngineRules(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "from its own realm", func() { RegisterEngine(cross(cur), testEngine{}, "") })

	testing.SetRealm(testing.NewCodeRealm(tEngine))
	uassert.AbortsContains(t, cur, "already registered", func() { RegisterEngine(cross(cur), testEngine{}, "") })

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/badmanifest"))
	uassert.AbortsContains(t, cur, "duplicate trait type", func() { RegisterEngine(cross(cur), badManifest{}, "") })

	uassert.Equal(t, "unverified", EngineStatus(tEngine))
	uassert.True(t, VerifyEngine(tEngine))
	uassert.True(t, strings.Contains(Engine(tEngine), `"fingerprint":"`+mustEngine(tEngine).fingerprint+`"`))
}

func TestClaimAndDeprecate(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/test/engine2"
	testing.SetOriginCaller(tAuthor) // a new version of tEngine by its author (CV-L3)
	testing.SetRealm(testing.NewCodeRealm(id))
	RegisterEngine(cross(cur), testEngine{}, "")
	uassert.Equal(t, "unclaimed", EngineStatus(id))

	// an unclaimed engine cannot back a collection
	s := spec(1, 0)
	s.EngineID = id
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "not claimed", func() { CreateCollection(cross(cur), tCreator, s) })

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "only the manifest author", func() { ClaimEngine(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	ClaimEngine(cross(cur), id)
	DeprecateEngine(cross(cur), id)
	uassert.Equal(t, "deprecated", EngineStatus(id))

	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "deprecated", func() { CreateCollection(cross(cur), tCreator, s) })
}

func TestRenderWithRejectsActiveSVG(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/test/scripty"
	testing.SetOriginCaller(tAuthor) // same sample as tEngine (CV-L3)
	testing.SetRealm(testing.NewCodeRealm(id))
	RegisterEngine(cross(cur), scriptEngine{}, "")

	seed := engine.SampleSeed(1)
	uassert.Equal(t, dataURI(placeholderSVG("Test", "Engine output rejected")), RenderWith(id, "", seed))
	uassert.PanicsContains(t, cur, "params rejected", func() { RenderWith(id, "bad", seed) })

	honest := RenderWith(tEngine, "ok", seed)
	uassert.Equal(t, dataURI(testEngine{}.Render(studioInput("ok", seed))), honest)
	uassert.Equal(t, `[{"trait_type":"Head","value":"`+seed[:8]+`"}]`, TraitsWith(tEngine, "", seed))
}

func TestEnginesListing(cur realm, t *testing.T) {
	setup(cur)
	list := Engines(0, 100)
	uassert.True(t, strings.HasPrefix(list, `[{"id":"`))
	uassert.True(t, strings.Contains(list, safe.JSONString(tEngine)))
}

// artEngine renders its own sample (another fingerprint than testEngine).
type artEngine struct{ testEngine }

func (artEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>art|` + in.Seed + `</desc></svg>`
}

// aliceArt is artEngine re-wrapped under tAlice's name.
type aliceArt struct{ artEngine }

func (aliceArt) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.Author = tAlice
	return m
}

// CV-L3 — re-wrapping someone else's public art in an own adapter (to drop
// the engine-author fee) is refused: same sample fingerprint as a live
// engine of another author. Its author may publish new versions; once every
// version is deprecated the art is free to re-register.
func TestRegress_CVL3_RewrapRefused(cur realm, t *testing.T) {
	setup(cur)
	const orig, v2, rewrap = "gno.land/r/test/art", "gno.land/r/test/art2", "gno.land/r/test/myart"
	testing.SetOriginCaller(tAuthor)
	testing.SetRealm(testing.NewCodeRealm(orig))
	RegisterEngine(cross(cur), artEngine{}, "")
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	ClaimEngine(cross(cur), orig)
	fp := mustEngine(orig).fingerprint

	testing.SetOriginCaller(tAlice)
	testing.SetRealm(testing.NewCodeRealm(rewrap))
	uassert.AbortsContains(t, cur, "same art as "+orig, func() { RegisterEngine(cross(cur), aliceArt{}, "") })
	// J-2: nobody registers in another author's name either
	uassert.AbortsContains(t, cur, "signed by the manifest author", func() { RegisterEngine(cross(cur), artEngine{}, "") })
	uassert.False(t, engines.Has(rewrap))

	testing.SetOriginCaller(tAuthor)
	testing.SetRealm(testing.NewCodeRealm(v2))
	RegisterEngine(cross(cur), artEngine{}, "")
	uassert.Equal(t, fp, mustEngine(v2).fingerprint)
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	ClaimEngine(cross(cur), v2)

	// one live version still blocks
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	DeprecateEngine(cross(cur), orig)
	testing.SetOriginCaller(tAlice)
	testing.SetRealm(testing.NewCodeRealm(rewrap))
	uassert.AbortsContains(t, cur, "same art as "+v2, func() { RegisterEngine(cross(cur), aliceArt{}, "") })

	testing.SetRealm(testing.NewUserRealm(tAuthor))
	DeprecateEngine(cross(cur), v2)
	testing.SetOriginCaller(tAlice)
	testing.SetRealm(testing.NewCodeRealm(rewrap))
	RegisterEngine(cross(cur), aliceArt{}, "")
	uassert.True(t, engines.Has(rewrap))
}
