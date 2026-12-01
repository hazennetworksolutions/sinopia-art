package sima

import (
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/sima/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/sima"

// The fingerprint core stores: sha256 of Render(SampleInput()). It must equal
// the art package's golden vectors, the TS twin (frontend/src/engines) and
// core's reserved table (r/core config.gno) and docs/engines/README.md.
const fingerprint = "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc"

// A non-default params value that pins the ink set.
const pinned = `{"inks":"Sinopia Earth"}`

func TestAdapterConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 10))
	m := impl{}.Manifest()
	uassert.Equal(t, "Sima", m.Name)
	uassert.Equal(t, "1.0.0", m.Version)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.Equal(t, int64(0), m.MaxMediaBytes)
	uassert.Equal(t, int64(100), m.FeeBps)
	uassert.Equal(t, author, m.Author)
	uassert.False(t, m.Living)
}

func TestStaticEngine(t *testing.T) {
	e := impl{}
	want := e.Manifest().TraitTypes
	for _, params := range []string{"", pinned} {
		uassert.NoError(t, e.ValidateParams(params))
		got := e.TraitTypes(params)
		uassert.Equal(t, len(want), len(got))
		for i := range want {
			uassert.Equal(t, want[i], got[i])
		}
		uassert.NoError(t, e.CheckLaunch("1", params, 10000))
		in := engine.SampleInput()
		in.Params = params
		uassert.True(t, e.Media(in).IsZero())
	}
}

func TestFingerprint(t *testing.T) {
	svg := impl{}.Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, safe.Sha256Hex(svg))
	t.Logf("sima adapter fingerprint %s (%d B)", safe.Sha256Hex(svg), len(svg))
	// in core's in-source reserved table (r/core config.gno, I-14)
	uassert.Equal(t, author, core.ReservedAuthor(fingerprint))
}

func TestRegisterClaimRender(cur realm, t *testing.T) {
	// I-14: the fingerprint is reserved for the engine-author key in core's source table
	testing.SetOriginCaller(testutils.TestAddress("squatter"))
	uassert.AbortsContains(t, cur, "is reserved for", func() { Register(cross(cur)) })

	testing.SetOriginCaller(author)
	id := Register(cross(cur))
	uassert.Equal(t, selfPath, id)
	uassert.Equal(t, "unclaimed", core.EngineStatus(id))
	uassert.True(t, core.VerifyEngine(id))
	rec := core.Engine(id)
	uassert.True(t, strings.Contains(rec, `"fingerprint":"`+fingerprint+`"`), rec)
	uassert.True(t, strings.Contains(rec, `"reservation":"source"`), rec)
	uassert.True(t, strings.Contains(rec, `"kind":"svg"`), rec)
	uassert.True(t, strings.Contains(rec, `"license":"CC-BY-NC-4.0"`), rec)
	uassert.True(t, strings.Contains(rec, `"name":"Sima"`), rec)
	uassert.AbortsContains(t, cur, "already registered", func() { Register(cross(cur)) })

	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), id)
	uassert.Equal(t, "unverified", core.EngineStatus(id))
	// I-19: a signature engine stays closed
	uassert.Equal(t, core.PolicyClosed, core.EnginePolicy(id))

	seed := engine.SampleSeed(3)
	for _, params := range []string{"", pinned} {
		in := engine.SampleInput()
		in.Seed, in.Params = seed, params
		want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
		uassert.Equal(t, want, core.RenderWith(id, params, seed), params)
	}
	uassert.Equal(t, "Sinopia Earth", core.EngineTraits(id, pinned, seed)[0].Value)
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(id, "{}", seed) })
}
