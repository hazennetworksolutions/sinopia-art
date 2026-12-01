package pafta

import (
	"encoding/base64"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// The fingerprint core stores: sha256 of Render(SampleInput()). It must equal
// the art package's golden vectors, the TS twin (frontend/src/engines) and
// core's reserved table (r/core config.gno) and docs/engines/README.md.
const fingerprint = "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"

const pinned = `{"palette":"Antique","landform":"Archipelago"}`

func TestAdapterConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 4))
	m := impl{}.Manifest()
	uassert.Equal(t, "Pafta", m.Name)
	uassert.Equal(t, "1.0.0", m.Version)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.Equal(t, int64(0), m.MaxMediaBytes)
	uassert.Equal(t, int64(100), m.FeeBps)
	uassert.Equal(t, author, m.Author)
	uassert.False(t, m.Living)
	uassert.Equal(t, selfID, SelfPath())
}

func TestCheckLaunchSupply(t *testing.T) {
	e := impl{}
	uassert.NoError(t, e.CheckLaunch("1", "", 256))
	for _, n := range []int64{1, 10, 255, 257, 10000} {
		uassert.ErrorContains(t, e.CheckLaunch("1", "", n), "exactly 256", strconv.FormatInt(n, 10))
	}
	in := engine.SampleInput()
	uassert.True(t, e.Media(in).IsZero())
	uassert.Equal(t, 8, len(e.TraitTypes(pinned)))
}

func TestFingerprint(t *testing.T) {
	svg := impl{}.Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, safe.Sha256Hex(svg))
	t.Logf("pafta adapter fingerprint %s (%d B)", safe.Sha256Hex(svg), len(svg))
	// in core's in-source reserved table (r/core config.gno, I-14)
	uassert.Equal(t, author, core.ReservedAuthor(fingerprint))
}

func TestRegisterClaimRender(cur realm, t *testing.T) {
	// I-14: the fingerprint is reserved for the engine-author key in core's source table
	testing.SetOriginCaller(testutils.TestAddress("squatter"))
	uassert.AbortsContains(t, cur, "is reserved for", func() { Register(cross(cur)) })

	setup(cur)
	uassert.True(t, core.VerifyEngine(selfID))
	rec := core.Engine(selfID)
	uassert.True(t, strings.Contains(rec, `"fingerprint":"`+fingerprint+`"`), rec)
	uassert.True(t, strings.Contains(rec, `"reservation":"source"`), rec)
	uassert.True(t, strings.Contains(rec, `"kind":"svg"`), rec)
	uassert.True(t, strings.Contains(rec, `"name":"Pafta"`), rec)
	uassert.Equal(t, "unverified", core.EngineStatus(selfID))
	testing.SetOriginCaller(Author())
	uassert.AbortsContains(t, cur, "already registered", func() { Register(cross(cur)) })
	// I-19: a signature engine stays closed
	uassert.Equal(t, core.PolicyClosed, core.EnginePolicy(selfID))

	// Studio / RenderWith: always a standalone sheet of the seed
	seed := engine.SampleSeed(3)
	for _, params := range []string{"", pinned} {
		in := engine.SampleInput()
		in.Seed, in.Params = seed, params
		want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
		uassert.Equal(t, want, core.RenderWith(selfID, params, seed), params)
	}
	uassert.Equal(t, "Antique", core.EngineTraits(selfID, pinned, seed)[5].Value)
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(selfID, "{}", seed) })
}

func TestLaunchNeeds256(cur realm, t *testing.T) {
	cid := create(cur, "", 100)
	uassert.AbortsContains(t, cur, "exactly 256", func() { launch(cur, cid, "x", 40) })
	uassert.Equal(t, "draft", core.Info(cid).State.String())
}

// The fairness proof on the real core: before Final no read, no forged
// input and no core path tells anything about a token's sheet or the map;
// two collections that differ only in the creator's secret are
// indistinguishable until the reveal, and different afterwards.
func TestNothingIsKnownBeforeTheReveal(cur realm, t *testing.T) {
	a := create(cur, "", 256)
	b := create(cur, "", 256)
	launch(cur, a, "a", 40)
	launch(cur, b, "b", 40)
	skip(1)
	mintN(cur, a, 12)
	mintN(cur, b, 12)
	guesses := []string{engine.SampleSeed(0), safe.Sha256Hex("guess"), safe.Seed(a, "1", ""), ""}
	for _, cid := range []string{a, b} {
		uassert.Equal(t, "", core.Salt(cid))
		uassert.Equal(t, "", core.TokenSeed(cid, "1"))
		uassert.Equal(t, "null", Sheet(cid, "1"))
		uassert.Equal(t, "null", Sheets(cid))
		uassert.Equal(t, `[{"trait_type":"Status","value":"Unrevealed"}]`, core.TokenTraits(cid, "1"))
		uri, err := core.TokenURI(cid, "1")
		uassert.NoError(t, err)
		uassert.False(t, strings.Contains(decodeURI(uri), "1:25.000"), "placeholder only")
		// whatever input anyone builds, the engine answers with the seed's own
		// standalone sheet: the collection adds nothing
		for _, g := range guesses {
			in := engine.Input{Seed: g, CollectionID: cid, TokenID: "1"}
			std := engine.Input{Seed: g, CollectionID: "0", TokenID: "0"}
			uassert.Equal(t, art.Render(std), impl{}.Render(in))
			uassert.Equal(t, traitStr(art.Traits(std)), traitStr(impl{}.Traits(in)))
		}
	}
	ua, _ := core.TokenURI(a, "1")
	ub, _ := core.TokenURI(b, "1")
	uassert.Equal(t, ua, ub) // same placeholder: the secrets leave no trace
	uassert.Equal(t, core.TokenTraits(a, "1"), core.TokenTraits(b, "1"))

	// the sale ends (12 of 256 sold), the creator reveals: Final
	skip(41)
	reveal(cur, a, "a")
	reveal(cur, b, "b")
	uassert.Equal(t, "final", core.Info(a).State.String())
	sa, sb := core.Salt(a), core.Salt(b)
	uassert.True(t, safe.IsHex32(sa) && safe.IsHex32(sb))
	uassert.True(t, art.MapSeed(a, sa) != art.MapSeed(b, sb))

	same := 0
	for n := 1; n <= 12; n++ {
		tid := strconv.Itoa(n)
		pa := art.Placement(a, int64(n), sa)
		pb := art.Placement(b, int64(n), sb)
		if pa.Tile == pb.Tile {
			same++
		}
		uassert.True(t, strings.Contains(Sheet(a, tid), `"tile":`+strconv.Itoa(pa.Tile)+`,`), Sheet(a, tid))
	}
	uassert.True(t, same < 12, "the reveal moved the sheets")

	// core's TokenURI and TokenTraits are the placed sheet
	seed := core.TokenSeed(a, "1")
	uassert.Equal(t, safe.Seed(a, "1", sa), seed)
	p := art.Placement(a, 1, sa)
	uri, _ := core.TokenURI(a, "1")
	svg := decodeURI(uri)
	uassert.Equal(t, art.SheetSVG(seed, art.Defaults(), p), svg)
	uassert.True(t, strings.Contains(core.TokenTraits(a, "1"), `"value":"`+art.SheetCode(p.Tile)+`"`))
	// a forged input (right collection, wrong seed) is not placed
	forged := engine.Input{Seed: safe.Sha256Hex("forged"), CollectionID: a, TokenID: "1"}
	uassert.Equal(t, art.Render(engine.Input{Seed: forged.Seed}), impl{}.Render(forged))
	// an unminted token has no sheet yet; the layout lists the 12 minted
	uassert.Equal(t, "null", Sheet(a, "13"))
	uassert.Equal(t, "null", Sheet(a, "0"))
	layout := Sheets(a)
	uassert.True(t, strings.Contains(layout, `"mapSeed":"`+art.MapSeed(a, sa)+`"`))
	uassert.Equal(t, 256-12, strings.Count(layout, `""`))
	uassert.True(t, strings.Contains(layout, `"1"`))
}

// Open mode publishes the salt at Launch, so a shared map would be
// targetable: the engine's launch gate (engine.LaunchGate, which sees the
// mode) refuses an open launch; the collection stays a Draft and can still
// launch in reveal mode.
func TestOpenModeIsRefused(cur realm, t *testing.T) {
	cid := create(cur, "", 256)
	uassert.AbortsContains(t, cur, "launch refused by engine: pafta: a Pafta map stays hidden",
		func() { launchOpen(cur, cid, 20) })
	uassert.Equal(t, "draft", core.Info(cid).State.String())
	uassert.ErrorContains(t, impl{}.GateLaunch(engine.Collection{ID: cid, MaxSupply: 256, Mode: engine.ModeOpen}),
		"reveal mode")
	uassert.NoError(t, impl{}.GateLaunch(engine.Collection{ID: cid, MaxSupply: 256, Mode: engine.ModeReveal}))
	launch(cur, cid, "o", 20)
	uassert.True(t, strings.Contains(core.Collection(cid), `"mode":"reveal"`), core.Collection(cid))
}

// The engine input carries core's salt on token reads only: a token read
// of a Final collection equals the placed sheet computed from Input.Salt,
// and the same input without the salt (or with another one) is standalone.
func TestPlacedFromInputSalt(cur realm, t *testing.T) {
	a := create(cur, "", 256)
	launch(cur, a, "s", 20)
	skip(1)
	mintN(cur, a, 2)
	skip(21)
	reveal(cur, a, "s")
	sa := core.Salt(a)
	seed := core.TokenSeed(a, "2")
	in := engine.Input{Seed: seed, CollectionID: a, TokenID: "2", Salt: sa}
	p := art.Placement(a, 2, sa)
	uassert.Equal(t, art.SheetSVG(seed, art.Defaults(), p), impl{}.Render(in))
	uri, _ := core.TokenURI(a, "2")
	uassert.Equal(t, impl{}.Render(in), decodeURI(uri))
	in.Salt = ""
	uassert.Equal(t, art.Render(engine.Input{Seed: seed}), impl{}.Render(in))
	in.Salt = safe.Sha256Hex("other")
	uassert.Equal(t, art.Render(engine.Input{Seed: seed}), impl{}.Render(in))
}

func traitStr(ts []engine.Trait) string {
	out := ""
	for _, t := range ts {
		out += t.Type + "=" + t.Value + ";"
	}
	return out
}
