package cinar

import (
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cinar"

// A non-default params value that pins both seed traits.
const pinned = `{"species":"Judas Tree","setting":"Shore"}`

func TestAdapterConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 10))
	m := impl{}.Manifest()
	uassert.Equal(t, "Cinar", m.Name)
	uassert.Equal(t, "1.0.0", m.Version)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.Equal(t, int64(0), m.MaxMediaBytes)
	uassert.Equal(t, int64(100), m.FeeBps)
	uassert.Equal(t, author, m.Author)
	uassert.True(t, m.Living)
}

func TestStaticTraitTypes(t *testing.T) {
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
	fp := safe.Sha256Hex(impl{}.Render(engine.SampleInput()))
	println("cinar adapter fingerprint", fp)
	uassert.Equal(t, art.Fingerprint, fp)
	// in core's in-source reserved table (r/core config.gno, I-14)
	uassert.Equal(t, author, core.ReservedAuthor(fp))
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
	uassert.True(t, strings.Contains(rec, `"fingerprint":"`+art.Fingerprint+`"`), rec)
	uassert.True(t, strings.Contains(rec, `"reservation":"source"`), rec)
	uassert.True(t, strings.Contains(rec, `"living":true`), rec)
	uassert.True(t, strings.Contains(rec, `"kind":"svg"`), rec)
	uassert.True(t, strings.Contains(rec, `"license":"CC-BY-NC-4.0"`), rec)
	uassert.True(t, strings.Contains(rec, `"feeBps":100`), rec)
	uassert.AbortsContains(t, cur, "already registered", func() { Register(cross(cur)) })

	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), id)
	uassert.Equal(t, "unverified", core.EngineStatus(id))
	// a signature engine stays closed
	uassert.Equal(t, core.PolicyClosed, core.EnginePolicy(id))

	// RenderWithInput (M-24) = the art package for the same full input; the
	// site's twin is verified against exactly this read
	seed := engine.SampleSeed(3)
	for _, params := range []string{"", pinned} {
		for _, st := range [][4]int64{{1, 1, 0, 1}, {100, 100, 0, 5000000}, {1000000, 9000000, 7, 30000000}} {
			in := engine.SampleInput()
			in.Seed, in.Params = seed, params
			in.MintHeight, in.LastMoveHeight, in.Moves, in.Height = st[0], st[1], st[2], st[3]
			want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
			uassert.Equal(t, want, core.RenderWithInput(id, params, seed, st[0], st[1], st[2], st[3], ""), params)
		}
	}
	uassert.Equal(t, "Judas Tree", core.EngineTraits(id, pinned, seed)[0].Value)
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(id, "{}", seed) })
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWithInput(id, "{}", seed, 1, 1, 0, 1, "") })
}
