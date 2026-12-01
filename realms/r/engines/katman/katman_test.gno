package katman

import (
	"encoding/base64"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// The fingerprint core stores: sha256 of Render(SampleInput()) (the demo
// kit in Terracotta). It must equal the art package's golden vectors, the TS
// twin and core's reserved table (r/core config.gno).
const fingerprint = "f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef"

func TestAdapterConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 10))
	m := impl{}.Manifest()
	uassert.Equal(t, "Katman", m.Name)
	uassert.Equal(t, "1.0.0", m.Version)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.Equal(t, int64(0), m.MaxMediaBytes)
	uassert.Equal(t, int64(100), m.FeeBps)
	uassert.Equal(t, int64(28672), m.MaxSVGBytes)
	uassert.Equal(t, author, m.Author)
	uassert.False(t, m.Living)
}

func TestFingerprint(t *testing.T) {
	svg := impl{}.Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, safe.Sha256Hex(svg))
	t.Logf("katman adapter fingerprint %s (%d B)", safe.Sha256Hex(svg), len(svg))
	// in core's in-source reserved table (r/core config.gno, I-14)
	uassert.Equal(t, author, core.ReservedAuthor(fingerprint))
}

func TestDemoKit(t *testing.T) {
	e := impl{}
	for _, p := range []string{"", art.DefaultParams, params("0", "Dusk")} {
		uassert.NoError(t, e.ValidateParams(p))
		got := e.TraitTypes(p)
		uassert.Equal(t, strings.Join(art.DemoLayerNames(), "|"), strings.Join(got, "|"))
		in := engine.SampleInput()
		in.Params = p
		uassert.True(t, e.Media(in).IsZero())
		uassert.Equal(t, art.Render(in), e.Render(in))
		// the demo kit is a preview: no launch
		uassert.ErrorContains(t, e.CheckLaunch("7", p, 100), "uses the demo kit")
	}
	uassert.Error(t, e.ValidateParams(`{"store":0}`))
}

func TestRegisterClaimRender(cur realm, t *testing.T) {
	// I-14: the fingerprint is reserved for the engine-author key in core's source table
	testing.SetOriginCaller(testutils.TestAddress("squatter"))
	uassert.AbortsContains(t, cur, "is reserved for", func() { Register(cross(cur)) })
	setup(cur)
	uassert.Equal(t, "unverified", core.EngineStatus(selfID))
	uassert.True(t, core.VerifyEngine(selfID))
	rec := core.Engine(selfID)
	uassert.True(t, strings.Contains(rec, `"fingerprint":"`+fingerprint+`"`), rec)
	uassert.True(t, strings.Contains(rec, `"reservation":"source"`), rec)
	uassert.True(t, strings.Contains(rec, `"kind":"svg"`), rec)
	uassert.True(t, strings.Contains(rec, `"name":"Katman"`), rec)
	uassert.Equal(t, core.PolicyOpen, core.EnginePolicy(selfID))
	seed := engine.SampleSeed(3)
	for _, p := range []string{"", params("0", "Riso")} {
		in := engine.SampleInput()
		in.Seed, in.Params = seed, p
		want := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(art.Render(in)))
		uassert.Equal(t, want, core.RenderWith(selfID, p, seed), p)
	}
	uassert.Equal(t, "Ground", core.EngineTraits(selfID, "", seed)[0].Type)
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(selfID, "{}", seed) })
}

var goldStore string

// The store kit through core.RenderWith / EngineTraits equals the TS twin's
// golden vectors (katman.test.ts "kit" rows) byte for byte: assets.TierSlots +
// SlotArtwork pick the same parts as art.Pick's walk.
func TestStoreKitGolden(cur realm, t *testing.T) {
	setup(cur)
	goldStore = kitStore(cur, artist, testKit)
	uassert.Equal(t, "", CheckKit(params(goldStore, "Terracotta")))
	testing.SetOriginCaller(artist) // the owner: the full check runs and passes
	for _, g := range kitGolden {
		p := params(goldStore, g.params)
		svg := decodeURI(core.RenderWith(selfID, p, g.seed))
		uassert.Equal(t, g.sha, safe.Sha256Hex(svg), g.name)
		uassert.Equal(t, g.size, len(svg), g.name)
		var ts []string
		for _, tr := range core.EngineTraits(selfID, p, g.seed) {
			ts = append(ts, tr.Type+"="+tr.Value)
		}
		uassert.Equal(t, g.traits, strings.Join(ts, ";"), g.name)
	}
	uassert.Equal(t, "Back|Head|Hat", strings.Join(impl{}.TraitTypes(params(goldStore, "Riso")), "|"))
	uassert.NoError(t, impl{}.CheckLaunch("9", params(goldStore, "Riso"), 10000))
	// a creator who does not own the store is refused (art theft); the gate
	// judges core's creator, never the signer: OriginCaller plays no part
	p := params(goldStore, "Riso")
	for _, signer := range []address{thief, artist, address("")} {
		testing.SetOriginCaller(signer)
		uassert.ErrorContains(t, impl{}.GateCreate(engine.Collection{ID: "9", Creator: thief, Params: p, MaxSupply: 10}),
			"the creator does not own store "+goldStore)
		uassert.NoError(t, impl{}.GateCreate(engine.Collection{ID: "9", Creator: artist, Params: p, MaxSupply: 10}))
		// ValidateParams is the same in every context: previews are open
		uassert.NoError(t, impl{}.ValidateParams(p))
	}
	uassert.ErrorContains(t, impl{}.GateCreate(engine.Collection{ID: "9", Params: p}), "invalid creator")
	uassert.NoError(t, impl{}.GateCreate(engine.Collection{ID: "9", Creator: thief, Params: params("0", "Riso")}))
}

// Bad kits are refused by CheckKit and by the owner's own Create.
func TestKitChecks(cur realm, t *testing.T) {
	setup(cur)
	n := layerNames(testKit)
	good := kitPieces(testKit, 64, 64)
	reject := func(name, store, want string) {
		uassert.True(t, strings.Contains(CheckKit(params(store, "Terracotta")), want), name+": "+CheckKit(params(store, "Terracotta")))
		uassert.AbortsContains(t, cur, want, func() { create(cur, artist, params(store, "Terracotta"), 10) })
	}
	// not sealed
	reject("draft", makeStore(cur, artist, n, n, good, false), "is not sealed")
	// tiers are not the layers
	reject("tiers", makeStore(cur, artist, n, "Back|Head|Top", retier(good, "Hat", "Top"), true), "tier 3 must be the layer Hat")
	reject("no tiers", makeStore(cur, artist, n, "", retier(retier(retier(good, "Back", ""), "Head", ""), "Hat", ""), true),
		"tiers must be its trait types")
	// unsorted parts
	swapped := append([]piece{}, good...)
	swapped[0], swapped[3] = swapped[3], swapped[0]
	reject("unsorted", makeStore(cur, artist, n, n, swapped, true), "sorted by layer")
	// a part that names two layers
	two := append([]piece{}, good...)
	two[1] = piece{two[1].kind, two[1].mime, two[1].file, two[1].weight, two[1].tier, []string{"Glow", "Glowing", ""}}
	reject("two values", makeStore(cur, artist, n, n, two, true), "in its own layer Back only")
	// two parts of a layer with one name
	dup := append([]piece{}, good...)
	dup[1] = piece{dup[1].kind, dup[1].mime, dup[1].file, dup[1].weight, dup[1].tier, []string{"Sky", "", ""}}
	reject("dup name", makeStore(cur, artist, n, n, dup, true), "are named Sky")
	// another canvas
	other := append([]piece{}, good...)
	other[4] = piece{"chain", "svg", art.Root(65, 64) + "<g/></svg>", 1, "Head", []string{"", "Odd", ""}}
	reject("canvas", makeStore(cur, artist, n, n, other, true), "must start with the kit's root")
	// a non-canonical first root
	loose := append([]piece{}, good...)
	loose[0] = piece{"chain", "svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64"><g/></svg>`, 5, "Back", []string{"Sky", "", ""}}
	reject("root", makeStore(cur, artist, n, n, loose, true), `must start with <svg xmlns=`)
	// a raster part on chain, an IPFS part
	png := pngFile(8, 8, 200)
	raster := append([]piece{}, good...)
	raster[2] = piece{"chain", "png", png, 1, "Back", []string{"Blank", "", ""}}
	reject("raster", makeStore(cur, artist, n, n, raster, true), "must be an SVG")
	ipfs := append([]piece{}, good...)
	ipfs[2] = piece{"ipfs", "png", "far away", 1, "Back", []string{"Blank", "", ""}}
	reject("ipfs", makeStore(cur, artist, n, n, ipfs, true), "every part must be an on-chain SVG")
	// a layer without parts
	empty := []piece{good[0], good[1]}
	reject("empty layer", makeStore(cur, artist, n, n, empty, true), "layer Head has no part")
	// the worst token is too large: two layers of ~15 KB parts
	big := []layer{
		{"A", []part{{"a", 1, bigInner(15000, "#a1b2c3")}}},
		{"B", []part{{"b", 1, bigInner(15000, "#c3b2a1")}}},
	}
	reject("too large", kitStore(cur, artist, big), "the largest token would be")
	// unknown store
	uassert.True(t, strings.Contains(CheckKit(params("999", "Riso")), "unknown store"))
}

// The owner's collection from Create to Final: core.TokenURI is the
// composed kit token of the token's final seed; the thief cannot create
// with the kit; the demo kit never launches.
func TestCollectionFlow(cur realm, t *testing.T) {
	setup(cur)
	store := kitStore(cur, artist, testKit)
	p := params(store, "Sea Glass")
	uassert.AbortsContains(t, cur, "create refused by engine: katman: the creator does not own store", func() { create(cur, thief, p, 12) })
	cid := create(cur, artist, p, 12)
	// paramsTaken (core): the same params belong to the artist's collection
	uassert.AbortsContains(t, cur, "already backs collection", func() { create(cur, thief, p, 12) })
	demo := create(cur, artist, "", 12)
	uassert.AbortsContains(t, cur, "uses the demo kit", func() { launch(cur, artist, demo, 40) })
	launch(cur, artist, cid, 40)
	skip(1)
	mintN(cur, alice, cid, 12)
	reveal(cur, artist, cid)
	uassert.Equal(t, types.StateFinal.String(), core.Info(cid).State.String())
	testing.SetOriginCaller(address(""))
	for i := 1; i <= 12; i++ {
		tid := strconv.Itoa(i)
		uri, err := core.TokenURI(cid, tid)
		uassert.NoError(t, err)
		seed := core.TokenSeed(cid, tid)
		uassert.Equal(t, core.RenderWith(selfID, p, seed), uri, tid)
		uassert.NoError(t, safe.AssertSVG(decodeURI(uri), art.MaxSVGBytes))
		var want []string
		for _, tr := range core.EngineTraits(selfID, p, seed) {
			want = append(want, `{"trait_type":"`+tr.Type+`","value":"`+tr.Value+`"}`)
		}
		uassert.Equal(t, "["+strings.Join(want, ",")+"]", core.TokenTraits(cid, tid), tid)
	}
}

// retier moves every piece of tier from to tier to.
func retier(ps []piece, from, to string) []piece {
	out := append([]piece{}, ps...)
	for i := range out {
		if out[i].tier == from {
			out[i].tier = to
		}
	}
	return out
}

// bigInner is an allowlisted inner run of about n bytes.
func bigInner(n int, fill string) string {
	el := `<rect x="12" y="34" width="5" height="7" fill="` + fill + `"/>`
	return strings.Repeat(el, n/len(el))
}

// pngFile is a header-valid PNG of exactly size bytes.
func pngFile(w, h, size int) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("p", size-len(head)-len(tail)) + tail
}
