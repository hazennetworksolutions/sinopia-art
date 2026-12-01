package starter

import (
	"encoding/base64"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/starter/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/starter"

// The same self-test core runs at Register: manifest, default params,
// determinism, size, SVG allowlist, traits, independence from living fields.
func TestConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 50))
}

// Register, claim, choose who may create collections, then read a render
// through core exactly as the site and gnoweb do.
func TestRegisterClaimRender(cur realm, t *testing.T) {
	testing.SetOriginCaller(testutils.TestAddress("someone-else"))
	uassert.AbortsContains(t, cur, "signed by the manifest author", func() { Register(cross(cur), "") })

	testing.SetOriginCaller(author)
	id := Register(cross(cur), "")
	uassert.Equal(t, selfPath, id)
	uassert.True(t, core.VerifyEngine(id))
	uassert.Equal(t, "unclaimed", core.EngineStatus(id))

	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), id)
	uassert.Equal(t, core.PolicyClosed, core.EnginePolicy(id)) // every engine starts closed
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)       // anyone may now create collections

	seed := engine.SampleSeed(7)
	in := engine.SampleInput()
	in.Seed, in.Params = seed, `{"palette":"Tide"}`
	want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
	uassert.Equal(t, want, core.RenderWith(id, in.Params, seed))
}
