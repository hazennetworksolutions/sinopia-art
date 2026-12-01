package cantierev2

import (
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cantierev2"

// The fingerprint core stores: sha256 of Render(SampleInput()). It must equal
// the art package's golden vector, docs/engines/cantiere-v2.md and the TS twin
// goldens (frontend/src/engines/cantierev2.test.ts).
const fingerprint = "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"

// A non-default params value that pins all three choices.
const pinned = `{"plan":"Citadel","material":"Basalt","light":"Night"}`

func TestAdapterConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 10))
	m := impl{}.Manifest()
	uassert.Equal(t, "Cantiere · Kasaba Dili", m.Name)
	uassert.Equal(t, "2.0.0", m.Version)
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
	fp := safe.Sha256Hex(impl{}.Render(engine.SampleInput()))
	t.Logf("cantierev2 fingerprint %s, reserved author in this core: %q", fp, core.ReservedAuthor(fp).String())
	uassert.Equal(t, fingerprint, fp)
	// in-source reserved table (r/core config.gno, I-14)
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
	uassert.True(t, strings.Contains(rec, `"fingerprint":"`+fingerprint+`"`), rec)
	uassert.True(t, strings.Contains(rec, `"reservation":"source"`), rec)
	uassert.True(t, strings.Contains(rec, `"kind":"svg"`), rec)
	uassert.True(t, strings.Contains(rec, `"license":"CC-BY-NC-4.0"`), rec)
	uassert.True(t, strings.Contains(rec, `"feeBps":100`), rec)
	uassert.AbortsContains(t, cur, "already registered", func() { Register(cross(cur)) })

	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), id)
	uassert.Equal(t, "unverified", core.EngineStatus(id))
	// I-19: a signature engine starts and stays closed
	uassert.Equal(t, core.PolicyClosed, core.EnginePolicy(id))

	// Studio reads render with TokenID "0" (the title block says PROVA)
	seed := engine.SampleSeed(3)
	for _, params := range []string{"", pinned} {
		in := engine.SampleInput()
		in.Seed, in.Params = seed, params
		want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
		uassert.Equal(t, want, core.RenderWith(id, params, seed), params)
		uassert.Equal(t, want, core.RenderWithInput(id, params, seed, 1, 1, 0, 5, ""), params)
	}
	ts := core.EngineTraits(id, pinned, seed)
	uassert.Equal(t, "Citadel", ts[0].Value)
	uassert.Equal(t, "Basalt", ts[1].Value)
	uassert.Equal(t, "Night", ts[2].Value)
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(id, "{}", seed) })
}
