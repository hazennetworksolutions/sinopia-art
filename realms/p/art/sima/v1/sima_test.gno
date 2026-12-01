package sima

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

// Golden vectors: name | seed | params | traits | len(SVG) | sha256(SVG).
// Produced by the TypeScript twin (frontend/src/engines/sima.ts, which
// asserts the same table in sima.test.ts) and checked against a native Go
// build of this file on 3,003 inputs before the Gno run. Rows: the sample
// input, SampleSeed(0..7), the first seeds that bring a new trait value
// (every value of every table is covered), the largest of 10,000 seeds,
// empty and non-hex seeds, and ink-set params.
var golden = []struct {
	name, seed, params, traits string
	size                       int
	sha                        string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Inks=Tangerine & Teal;Backdrop=Plain;Head=Bean;Hair=Buzz;Expression=Sly;Outfit=Jacket;Accessory=None;Print=Clean", 3835, "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", `{"inks":"Seeded"}`, "Inks=Tangerine & Teal;Backdrop=Plain;Head=Bean;Hair=Buzz;Expression=Sly;Outfit=Jacket;Accessory=None;Print=Clean", 3835, "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Inks=Kraft Press;Backdrop=Plain;Head=Long;Hair=Bangs;Expression=Cheeky;Outfit=Shirt Collar;Accessory=Flower Crown;Print=Clean", 4164, "36827604af12c60642068f0cfda607d2c5e53b3c97c416f6adf6fe5aa02cbbf3"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Inks=Pink & Blue;Backdrop=Sun;Head=Egg;Hair=Bun;Expression=Dreamy;Outfit=Shirt Collar;Accessory=Hoop Earring;Print=Ink Blot", 4187, "311b0d7939cbae7347a15420774eadf3ce8d9627328b7ca675b51830d4226a09"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Inks=Blue on Blush;Backdrop=Halftone;Head=Round;Hair=Long Wave;Expression=Pensive;Outfit=Shirt Collar;Accessory=None;Print=Clean", 4139, "c7b2d11e7dc51b4f26a3854ec1c14bbc5ce131bcda0b49aa5facae0f20cdede4"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Inks=Tangerine & Teal;Backdrop=Twin Circles;Head=Egg;Hair=Bangs;Expression=Bright;Outfit=Shirt Collar;Accessory=Headphones;Print=Clean", 4391, "d8fc8329d6915cf7b36878a960e759df00dd3af7f22a6b0d305a2fa0d8da8388"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Inks=Orange & Violet;Backdrop=Stripes;Head=Egg;Hair=Quiff;Expression=Bright;Outfit=Jacket;Accessory=Cap;Print=Double Key", 4221, "91057f76da9d98226fe9477cbe5f8b5c18dee52386d6d9a7f908947240ec249e"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Inks=Green & Violet;Backdrop=Plain;Head=Bean;Hair=Quiff;Expression=Drowsy;Outfit=Kaftan;Accessory=Ear Flower;Print=Double Key", 4362, "46db2d09ea80be533c8a5a95dd755e87c21766ea9a785ee286d813e39205c7b4"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Inks=Green & Violet;Backdrop=Sun;Head=Egg;Hair=Cloud;Expression=Calm;Outfit=Kaftan;Accessory=Shoulder Bird;Print=Starved Ink", 4991, "867e2076ab5f07f6c035a37ac108ef32415ab859fccfb33fc194b473860c14e4"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Inks=Tangerine & Teal;Backdrop=Twin Circles;Head=Bean;Hair=Bangs;Expression=Drowsy;Outfit=Shirt Collar;Accessory=Evil-Eye Pin;Print=Clean", 4413, "993933f0d509a004af95d71d0443771af2e79c24231123f64dbc17c34a04a7a8"},
	{"SampleSeed(8) cover", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Inks=Tangerine & Teal;Backdrop=Plain;Head=Block;Hair=Braid;Expression=Calm;Outfit=Overalls;Accessory=Pencil;Print=Ink Blot", 4144, "ce95e12dc20caea4145d22be553432fd51ffbcdf707ed7bcfd225d6d62de263b"},
	{"SampleSeed(9) cover", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Inks=Green & Violet;Backdrop=Stripes;Head=Round;Hair=Buzz;Expression=Bright;Outfit=Overalls;Accessory=Star Pin;Print=Clean", 4251, "e71389c09764c2b31c24919f2d3a84993adb084b05ba913f066b7f7ad99b8773"},
	{"SampleSeed(10) cover", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "Inks=Tangerine & Teal;Backdrop=Sun;Head=Block;Hair=Cloud;Expression=Whistling;Outfit=Kaftan;Accessory=Pencil;Print=Clean", 4611, "f3e831b5ec4c5c0e0fa4c4aa56265c6cab880205b7ace54b4c274499b71537ad"},
	{"SampleSeed(11) cover", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Inks=Red & Federal Blue;Backdrop=Twin Circles;Head=Bean;Hair=Bangs;Expression=Drowsy;Outfit=Scarf;Accessory=Ear Flower;Print=Clean", 4594, "87912d0a90428e611ef4e8cd5a80352ef44d60d817d7e19625c6fec619c268a9"},
	{"SampleSeed(12) cover", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "Inks=Pink & Green;Backdrop=Halftone;Head=Egg;Hair=Bob;Expression=Pensive;Outfit=Turtleneck;Accessory=Cap;Print=Clean", 3790, "ba01b830816d64bcedd6b7b5a724bbdf1df2b40cba7036a16a3511c71b055d6f"},
	{"SampleSeed(13) cover", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "Inks=Pink & Blue;Backdrop=Stripes;Head=Long;Hair=Bob;Expression=Serene;Outfit=Shirt Collar;Accessory=Cap;Print=Clean", 4162, "485633f781a946779405b3a274e85f1f08c74675dd04f8274a5becb3c913085d"},
	{"SampleSeed(14) cover", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "Inks=Pink & Blue;Backdrop=Twin Circles;Head=Bean;Hair=Braid;Expression=Content;Outfit=Turtleneck;Accessory=None;Print=Clean", 3938, "47266b01d2a1f437279602f3ebbb7833b58e0fcb010c4d024cb9cdb5384858b7"},
	{"SampleSeed(15) cover", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "Inks=Green & Violet;Backdrop=Arch;Head=Round;Hair=Bangs;Expression=Dreamy;Outfit=Turtleneck;Accessory=None;Print=Clean", 4056, "298464f25a1ba102775588c56c9476e965640de35cca7d15ad821e0866de4206"},
	{"SampleSeed(16) cover", "c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", "Inks=Blueprint;Backdrop=Plain;Head=Bean;Hair=Bob;Expression=Content;Outfit=Jacket;Accessory=None;Print=Clean", 3746, "3686737ec69c0c16eb6fa5e6e4d878384676fcd70e287166911a88dce7bfb819"},
	{"SampleSeed(17) cover", "33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879", "", "Inks=Orange & Violet;Backdrop=Stripes;Head=Round;Hair=Long Wave;Expression=Content;Outfit=Turtleneck;Accessory=Bandana;Print=Clean", 4231, "792ca972c4fa49323e174758b9c9b3f0842db20a36dc647b6d10706f1a206ea2"},
	{"SampleSeed(20) cover", "424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", "", "Inks=Pink & Blue;Backdrop=Stripes;Head=Egg;Hair=Bangs;Expression=Bright;Outfit=Overalls;Accessory=Evil-Eye Pin;Print=Shifted Plate", 4362, "a0e4edf75f0e4526cd42349522c06fd8ab79296aa4939e63306c3b5d98c49187"},
	{"SampleSeed(22) cover", "43d57e604735d028148790893dcdc76ab13fc06ea24dd1f4a043af1704f79515", "", "Inks=Sunflower & Blue;Backdrop=Halftone;Head=Long;Hair=Braid;Expression=Calm;Outfit=Scarf;Accessory=Beret;Print=Clean", 4385, "196a33357bb4dad04cbb629ee009d442d265a3a506ec145e0e3e874935e384ba"},
	{"SampleSeed(25) cover", "caf22330a6a9d3773b883c3b7d4945d05b33757ec58a5fcc95b89de114d7ff0b", "", "Inks=Tangerine & Teal;Backdrop=Sun;Head=Block;Hair=Bangs;Expression=Surprised;Outfit=Turtleneck;Accessory=Ear Flower;Print=Clean", 4332, "e3ed6d1eea5b893155d33520c4f75704f3b25d218ac0eb0f143a1c2e60c54b84"},
	{"SampleSeed(42) cover", "9df358ae607358d208ab0eb7ad5deb9a847fa7e719013c02d10891b3ae1eef93", "", "Inks=Aqua & Burgundy;Backdrop=Sun;Head=Egg;Hair=Buzz;Expression=Calm;Outfit=Scarf;Accessory=Bandana;Print=Clean", 4096, "d9f9066cf22fc65fa2e8cfa5a81415c981715472e72e53b6348eaa7fcb59db03"},
	{"SampleSeed(46) cover", "733f17c11dde7d08b647aa232b9a2e61f8b8250acd956a9bb61c91ed05024236", "", "Inks=Sinopia Earth;Backdrop=Halftone;Head=Bean;Hair=Bob;Expression=Dreamy;Outfit=Overalls;Accessory=Pencil;Print=Ghost", 4286, "dffdcb61391145d5e6b9b1e2d1be7948bfc8680e41f8136bf65be8366858c160"},
	{"SampleSeed(54) cover", "41a511dc4eb827526895aa1e0e50592c0dc481545eb0124543f8a6a8310f82f2", "", "Inks=Pink & Blue;Backdrop=Sun;Head=Egg;Hair=Long Wave;Expression=Sly;Outfit=Shirt Collar;Accessory=Evil-Eye Pin;Print=Clean", 4225, "ee52da6a9f33cd02e8a6e01f88a16fa7b6a8661934cab01d8fdb607018745b2e"},
	{"SampleSeed(5539) largest", "9d1c09bad8be1216d9f2e4ed840dc5c248f4d58e2801aad6ce9e5a45114c3d11", "", "Inks=Aqua & Burgundy;Backdrop=Twin Circles;Head=Egg;Hair=Cloud;Expression=Serene;Outfit=Kaftan;Accessory=Flower Crown;Print=Double Key", 5243, "f1305f7ba4fdeb130ee9b3aacced6cc26c99fd4bc8b969d160a1dfbf805b8d6e"},
	{"empty seed", "", "", "Inks=Green & Violet;Backdrop=Halftone;Head=Bean;Hair=Bangs;Expression=Pensive;Outfit=Kaftan;Accessory=None;Print=Clean", 4358, "ce06400042d4a845d8dfbd0b03afabee226416f54e2f9cc5b6ebf25180b13f17"},
	{"non-hex seed", "çü|sima", "", "Inks=Orange & Violet;Backdrop=Plain;Head=Bean;Hair=Cloud;Expression=Bright;Outfit=Kaftan;Accessory=Cap;Print=Clean", 4407, "49938cfeb030adcb7189d9f8969a370ffe2c9d3b2a8bc0cb8cf2d34c447862f8"},
	{"inks Sinopia Earth", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"inks":"Sinopia Earth"}`, "Inks=Sinopia Earth;Backdrop=Twin Circles;Head=Egg;Hair=Bangs;Expression=Bright;Outfit=Shirt Collar;Accessory=Headphones;Print=Clean", 4391, "0b766ee4ab003dd2069b97d203597467ad3284fa7466fdb5a4e61c2919038c31"},
	{"inks Kraft Press", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", `{"inks":"Kraft Press"}`, "Inks=Kraft Press;Backdrop=Plain;Head=Bean;Hair=Quiff;Expression=Drowsy;Outfit=Kaftan;Accessory=Ear Flower;Print=Double Key", 4362, "1a226db5a9444be1263da147fd6a49fcd3f42376beefa58396ce4aa4e2f8ff0b"},
	{"inks Blueprint", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", `{"inks":"Blueprint"}`, "Inks=Blueprint;Backdrop=Twin Circles;Head=Bean;Hair=Bangs;Expression=Drowsy;Outfit=Scarf;Accessory=Ear Flower;Print=Clean", 4594, "1e1686a181fc43e915b6ebd404e8803a83d47dcd9e95ada5610bccc7be148c53"},
	{"inks Pink & Blue", "424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", `{"inks":"Pink & Blue"}`, "Inks=Pink & Blue;Backdrop=Stripes;Head=Egg;Hair=Bangs;Expression=Bright;Outfit=Overalls;Accessory=Evil-Eye Pin;Print=Shifted Plate", 4362, "a0e4edf75f0e4526cd42349522c06fd8ab79296aa4939e63306c3b5d98c49187"},
}

// The engine fingerprint: sha256 of Render(SampleInput()).
const fingerprint = "bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc"

func traitString(ts []engine.Trait) string {
	parts := make([]string, len(ts))
	for i, tr := range ts {
		parts[i] = tr.Type + "=" + tr.Value
	}
	return strings.Join(parts, ";")
}

func sha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func TestGoldenVectors(t *testing.T) {
	uassert.Equal(t, engine.SampleInput().Seed, golden[0].seed)
	for i := 0; i <= 7; i++ {
		uassert.Equal(t, engine.SampleSeed(i), golden[2+i].seed, "SampleSeed "+strconv.Itoa(i))
	}
	for _, g := range golden {
		uassert.NoError(t, ValidateParams(g.params), g.name)
		in := engine.SampleInput()
		in.Seed, in.Params = g.seed, g.params
		uassert.Equal(t, g.traits, traitString(Traits(in)), g.name)
		svg := Render(in)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
	}
}

func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, sha(svg))
	t.Logf("sima fingerprint %s (%d B)", sha(svg), len(svg))
}

// authored registers the engine the way the adapter realm does.
type authored struct{}

func (authored) Manifest() engine.Manifest {
	m := Manifest()
	m.Author = testutils.TestAddress("author")
	return m
}
func (authored) ValidateParams(p string) error            { return ValidateParams(p) }
func (authored) Traits(in engine.Input) []engine.Trait    { return Traits(in) }
func (authored) Render(in engine.Input) string            { return Render(in) }
func (authored) TraitTypes(p string) []string             { return Manifest().TraitTypes }
func (authored) CheckLaunch(cid, p string, n int64) error { return nil }
func (authored) Media(in engine.Input) engine.Media       { return engine.Media{} }

func TestConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(authored{}, 20))
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, 8, len(m.TraitTypes))
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.True(t, len(m.ParamsSchema) <= engine.MaxParamsSchema)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{"", DefaultParams}
	for _, s := range inkSets {
		ok = append(ok, `{"inks":"`+s.name+`"}`)
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"inks":""}`, `{"inks":"seeded"}`, `{"inks":"Pink"}`,
		DefaultParams + " ", " " + DefaultParams, `{"inks": "Seeded"}`, `{ "inks":"Seeded"}`,
		`{"inks":"Seeded","x":1}`, `{"inks":"Seeded"}}`, `{"inks":Seeded}`, `{"ink":"Seeded"}`,
		`{"inks":"Pink \u0026 Blue"}`, // escaped JSON is not canonical
		`{"inks":"Pink & Blue"","x":"y"}`, `{"inks":"a"b"}`, `{"inks":"`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "sima: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "sima: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
}

func TestDefaultParamsRenderLikeEmpty(t *testing.T) {
	for i := 0; i < 5; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		empty := Render(in)
		in.Params = DefaultParams
		uassert.Equal(t, empty, Render(in))
	}
}

// A pinned ink set changes only the Inks trait; every other trait of the seed
// stays as under "".
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"inks":"Sinopia Earth"}`)
	uassert.NoError(t, err)
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Sinopia Earth", got.Inks)
		got.Inks, base.Inks = "", ""
		uassert.True(t, got == base, seed)
	}
}

// The art follows the traits: the ink set's paper, the misprint marks and the
// emulated overprint (never a blend mode).
func TestVisibleLayersMatchTraits(t *testing.T) {
	for i := 0; i < 60; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed, Defaults())
		art := SVG(seed, Defaults())
		d := derive(seed, Defaults())
		uassert.True(t, strings.Contains(art, `<rect width="600" height="600" fill="`+inkSets[d.inks].p+`"/>`), seed)
		uassert.Equal(t, tr.Print == "Double Key", strings.Contains(art, `<use href="#K"`), "double "+seed)
		uassert.Equal(t, tr.Print == "Starved Ink", strings.Contains(art, `id="is"`), "starved "+seed)
		uassert.Equal(t, tr.Print == "Ghost", strings.Contains(art, `opacity=".22"`), "ghost "+seed)
		uassert.Equal(t, tr.Outfit == "Kaftan", strings.Contains(art, `id="kf"`), "kaftan "+seed)
		uassert.Equal(t, tr.Backdrop == "Plain", !strings.Contains(art, `<use href="#C"/>`), "knock-out "+seed)
		uassert.False(t, strings.Contains(art, "blend"), "no blend mode "+seed)
		uassert.True(t, strings.Contains(art, `viewBox="0 0 600 600"`))
	}
}

// Overprint colours are the rounded channel products.
func TestMul(t *testing.T) {
	uassert.Equal(t, "#ff48b0", mul("#ff48b0", "#ffffff"))
	uassert.Equal(t, "#000000", mul("#ff48b0", "#000000"))
	uassert.Equal(t, "#ff0000", mul("#ff00ff", "#ffff00"))
	uassert.Equal(t, "#404040", mul("#808080", "#808080"))
	uassert.Equal(t, 1024, sn(64))
	uassert.Equal(t, -1024, sn(192))
	uassert.Equal(t, 0, sn(256))
	uassert.Equal(t, sn(10), cs(202))
}

// The platform allowlist (engine.CheckSVG -> safe.AssertSVG) over 300
// default seeds plus every ink set with 3 seeds each.
func TestAllowlistAndSizes(t *testing.T) {
	m := authored{}.Manifest()
	var sizes []int
	check := func(seed, params string) {
		in := engine.SampleInput()
		in.Seed, in.Params = seed, params
		svg := Render(in)
		uassert.NoError(t, engine.CheckSVG(m, svg), seed+" "+params)
		sizes = append(sizes, len(svg))
	}
	for i := 0; i < 300; i++ {
		check(engine.SampleSeed(i), "")
	}
	for _, s := range inkSets {
		for i := 0; i < 3; i++ {
			check(engine.SampleSeed(2000+i), `{"inks":"`+s.name+`"}`)
		}
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d p99 %d max %d", n, sizes[0], sizes[n/2], sizes[n*99/100], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 6000, "max "+strconv.Itoa(sizes[n-1]))
	uassert.True(t, sizes[n/2] <= 4800, "median "+strconv.Itoa(sizes[n/2]))
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Over 1000 sample seeds every table entry is drawn and the commonest values
// land near their weights (10,000-seed simulation in docs/engines/sima.md).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{"i:" + tr.Inks, "b:" + tr.Backdrop, "h:" + tr.Head, "r:" + tr.Hair,
			"e:" + tr.Expression, "o:" + tr.Outfit, "a:" + tr.Accessory, "p:" + tr.Print} {
			counts[v]++
		}
	}
	tables := map[string][]option{"i:": inkOpts, "b:": backdropOpts, "h:": headOpts, "r:": hairOpts,
		"e:": expressionOpts, "o:": outfitOpts, "a:": accessoryOpts, "p:": printOpts}
	for pre, table := range tables {
		for _, o := range table {
			uassert.True(t, counts[pre+o.name] > 0, "never drawn: "+o.name)
		}
	}
	uassert.True(t, counts["p:Clean"] >= 650 && counts["p:Clean"] <= 760, "clean "+strconv.Itoa(counts["p:Clean"]))
	uassert.True(t, counts["a:None"] >= 240 && counts["a:None"] <= 360, "none "+strconv.Itoa(counts["a:None"]))
	uassert.True(t, counts["h:Egg"] >= 250 && counts["h:Egg"] <= 360, "egg "+strconv.Itoa(counts["h:Egg"]))
}

// Uniqueness at a 512-token drop: shared full trait sets.
func TestCollisions(t *testing.T) {
	seen := map[string]int{}
	for i := 0; i < 512; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		seen[tr.Inks+"|"+tr.Backdrop+"|"+tr.Head+"|"+tr.Hair+"|"+tr.Expression+"|"+tr.Outfit+"|"+tr.Accessory+"|"+tr.Print]++
	}
	dupes := 0
	for _, n := range seen {
		if n > 1 {
			dupes += n - 1
		}
	}
	t.Logf("shared trait sets in 512: %d", dupes)
	uassert.True(t, dupes <= 3, "shared trait sets: "+strconv.Itoa(dupes))
}
