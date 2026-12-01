package strata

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

func sha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// golden: seed, params, len(SVG), sha256(SVG), TraitString, produced by the
// TypeScript twin and asserted here and in frontend/src/engines/strata.test.ts.
// The empty-params rows equal the Python prototype's output after rewriting
// its absolute curve points as relative steps (Bedding without the bed count).
var golden = []struct {
	seed, params string
	size         int
	hash, traits string
}{
	{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", ``, 9559, "6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af", "Era=Sinopia Redbeds;Section=Cores;Folding=Gentle;Faults=3;Intrusion=Sill;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Uncommon"},
	{"b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", ``, 9292, "cb25e468be1380c12d9670c42c8a55307f6c71b81c3b745b4bef63ddbc11180a", "Era=Basalt Coast;Section=Cores;Folding=Folded;Faults=0;Intrusion=Vein Swarm;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Rare"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", ``, 6987, "b4dda0e68c1ed0b1631ca387b0eebf1918186f08d0221689f6daa2736b62fbaf", "Era=Sinopia Redbeds;Section=Cliff;Folding=Gentle;Faults=0;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=Ammonite;Rarity=Common"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", ``, 6588, "0cb31d43d99e7693a6c72c5973c0fade95d057be7135bfab2309a51aab82256e", "Era=Basalt Coast;Section=Outcrop;Folding=Contorted;Faults=2;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Rare"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", ``, 5735, "b92fdf16a74ca450ff88a60d4fb8740f2347a1baacd91e6dc3d93717c1d75f35", "Era=Sinopia Redbeds;Section=Cores;Folding=Flat;Faults=0;Intrusion=None;Bedding=Massive;Unconformity=None;Fossil=None;Rarity=Common"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", ``, 6144, "1e0c9f9a6b627409cf6e173ea9ddeaf37d082404ce1bcb74e1289efd861c0bce", "Era=Terra Verde;Section=Outcrop;Folding=Flat;Faults=1;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, 9426, "cb36f7de16a31b21e6b10ffd7e90b4a94d4cb468af9b22ca9f5775211401aac1", "Era=Ochre Coast;Section=Cores;Folding=Gentle;Faults=1;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", ``, 7711, "a6398aa4e592f4ee6056b1267c52af63cf95206de1493cbe29839468827ef9f6", "Era=Ochre Coast;Section=Cliff;Folding=Flat;Faults=1;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=Ammonite;Rarity=Common"},
	{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", ``, 8220, "b9ca1945502578a367b734951a3ef216f87ba6f912d235293fa68e12e08eca5e", "Era=Ochre Coast;Section=Outcrop;Folding=Gentle;Faults=0;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", ``, 9681, "f58af71bfcbee43ac8ed36450ef9726a268ffa58f8f21b8f3cd2ae72f9f741f8", "Era=Ochre Coast;Section=Cores;Folding=Folded;Faults=2;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=Ammonite;Rarity=Rare"},
	{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", ``, 11611, "dab338e5d380c3613b9c3132e52be7c524e5b490897eb4eeb1a010350b83e59e", "Era=Painted Desert;Section=Outcrop;Folding=Contorted;Faults=3;Intrusion=None;Bedding=Laminated;Unconformity=None;Fossil=None;Rarity=Rare"},
	{"94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", ``, 5791, "17d1639828641b4a98977e19bec22767bc47272abd603239feddb1e27f8a293f", "Era=Ochre Coast;Section=Cliff;Folding=Folded;Faults=0;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", ``, 12007, "ab96ac2093cecd5b1ee02725a8d6031dde43bf2c3efae13e0b23379e85dc8bb3", "Era=Ochre Coast;Section=Cores;Folding=Gentle;Faults=0;Intrusion=Dike;Bedding=Laminated;Unconformity=None;Fossil=None;Rarity=Uncommon"},
	{"8e97bb8aec77fced0a798f4d0519fac58dd0f7214071ff758e66d9977e20da6d", ``, 6873, "78d0dc9ca141a2d898b54b9b2431652213a816b81d6770c078555aadfbcdf6ad", "Era=Sinopia Redbeds;Section=Outcrop;Folding=Flat;Faults=3;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"0b529547146a6bec623bb697597cf6ebc1c29cce1b68142ae68d11cccfcb7364", ``, 5390, "bc1af3744a710ead83e59a72f327443669c7a595a30ffbcd25c925fc5244a386", "Era=Sinopia Redbeds;Section=Outcrop;Folding=Flat;Faults=3;Intrusion=Dike & Sill;Bedding=Massive;Unconformity=None;Fossil=None;Rarity=Uncommon"},
	{"8bd678dedb0e982aab68dc9fca9cf8337a47bd3a8b0eb19e21fc9ef0885410b5", ``, 9353, "830bdec483500c64f4542508ec79a254cd0d26aa8dece29054a88b728e0cfe07", "Era=Basalt Coast;Section=Outcrop;Folding=Folded;Faults=1;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=Ammonite;Rarity=Rare"},
	{"39245cd2fcbb3b5789b617cee597ac882f1b511c66eaa4cc12edd2425e8ff54d", ``, 7643, "9d036c1fea6153524fe1ce58e8d62dee2c937afe77bc6a038a56b27f9405c3e7", "Era=Terra Verde;Section=Cores;Folding=Gentle;Faults=1;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Uncommon"},
	{"b235c633896cc2398fd298d6dae74c775c5965a7aea86295ef8daf3c9fee218c", ``, 7535, "ef3d545753cb48ff708564dd46fedd81a76b526aa4832fece810c0e800ffef88", "Era=Painted Desert;Section=Cores;Folding=Contorted;Faults=2;Intrusion=Sill;Bedding=Massive;Unconformity=Angular;Fossil=None;Rarity=Legendary"},
	{"d5a97c0d9ba0090c251376935e53efa9a020ce998a53735ce78399bb9d844157", ``, 12453, "7939f197fa7837aa41775ef5fa5e04c31d83d35a2ec26e9ce3cfdcd1338b4212", "Era=Ochre Coast;Section=Outcrop;Folding=Gentle;Faults=0;Intrusion=None;Bedding=Laminated;Unconformity=None;Fossil=None;Rarity=Common"},
	{"", ``, 7080, "e293d487a51738955f2c874b5d0b874c36d5a387aee84d692f521de234dcce4b", "Era=Painted Desert;Section=Outcrop;Folding=Gentle;Faults=0;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"x", ``, 7237, "65a719c52da5a44c0034b570f4c8d3f7fed5b2c591bb2b606253a0b5779ca750", "Era=Lapis Vein;Section=Outcrop;Folding=Gentle;Faults=3;Intrusion=Sill;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Rare"},
	{"çü", ``, 13924, "bdb9094d9fb19f405eab1e41a83ea1effba0fe1cd46af02a055eb48d9c31f7a0", "Era=Ochre Coast;Section=Outcrop;Folding=Gentle;Faults=0;Intrusion=None;Bedding=Laminated;Unconformity=Angular;Fossil=None;Rarity=Uncommon"},
	{"ea3d625272538f0236e1f19b352899bd39610bb290b3a78bb8cc66707e2b5117", ``, 15486, "fa72c44f6d294c3fe176e686063c23872d867de64ff776e68a708f9265052555", "Era=Lapis Vein;Section=Cores;Folding=Gentle;Faults=2;Intrusion=None;Bedding=Laminated;Unconformity=Angular;Fossil=None;Rarity=Legendary"},
	{"d0eec2ff8183f3eb15aa31358101102b8b8f57b6d207a56637b19f6e03fe5753", ``, 15657, "21255840be6fd2e984ac6f2ad058c1339954202140081ed3d7a913331eba0477", "Era=Chalk Cliff;Section=Cores;Folding=Contorted;Faults=3;Intrusion=None;Bedding=Laminated;Unconformity=Angular;Fossil=Ammonite;Rarity=Mythic"},
	{"714ad8ca7824609eae0d18602002e6b3bbfaae7b195ea8f04859c059b832cc41", ``, 9152, "d8db952c25246d01b8854e22f28e746d19ee765ca08306b5cf938d10c019979a", "Era=Lapis Vein;Section=Cores;Folding=Folded;Faults=2;Intrusion=Sill;Bedding=Massive;Unconformity=Angular;Fossil=Ammonite;Rarity=Mythic"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", `{"era":"Lapis Vein","section":"Outcrop","bedding":"Laminated","folding":"Contorted"}`, 11937, "9d703128512b9a9de38744a4af15db069a4d53ebea5a402ee078d9a1de84adbf", "Era=Lapis Vein;Section=Outcrop;Folding=Contorted;Faults=0;Intrusion=None;Bedding=Laminated;Unconformity=None;Fossil=Ammonite;Rarity=Legendary"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", `{"era":"Lapis Vein","section":"Outcrop","bedding":"Laminated","folding":"Contorted"}`, 11951, "632900e89f7491ff6c02e0e916b4cb43cab4f3d7ad7ad387290c7b77e78a1c1d", "Era=Lapis Vein;Section=Outcrop;Folding=Contorted;Faults=2;Intrusion=Dike;Bedding=Laminated;Unconformity=None;Fossil=None;Rarity=Legendary"},
	{"714ad8ca7824609eae0d18602002e6b3bbfaae7b195ea8f04859c059b832cc41", `{"era":"Any","section":"Cores","bedding":"Laminated","folding":"Contorted"}`, 17083, "79ae3a05281c2daad321f0603d22291679943cbb6e72b424360e2dd19ccd9234", "Era=Lapis Vein;Section=Cores;Folding=Contorted;Faults=2;Intrusion=Sill;Bedding=Laminated;Unconformity=Angular;Fossil=Ammonite;Rarity=Mythic"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"era":"Any","section":"Any","bedding":"Any","folding":"Any"}`, 5735, "b92fdf16a74ca450ff88a60d4fb8740f2347a1baacd91e6dc3d93717c1d75f35", "Era=Sinopia Redbeds;Section=Cores;Folding=Flat;Faults=0;Intrusion=None;Bedding=Massive;Unconformity=None;Fossil=None;Rarity=Common"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", `{"era":"Chalk Cliff","section":"Cliff","bedding":"Massive","folding":"Flat"}`, 3742, "27f1b093595789d8c83a9485fb549d82c0d513a0197c0ff7387b8259201c1c91", "Era=Chalk Cliff;Section=Cliff;Folding=Flat;Faults=1;Intrusion=None;Bedding=Massive;Unconformity=None;Fossil=None;Rarity=Common"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", `{"era":"Basalt Coast","section":"Outcrop","bedding":"Any","folding":"Any"}`, 8277, "f944b6eb704d14c861d22436af1a2fb579233ba2266befa6c2e0bab932fc7bd4", "Era=Basalt Coast;Section=Outcrop;Folding=Gentle;Faults=1;Intrusion=Dike;Bedding=Bedded;Unconformity=None;Fossil=None;Rarity=Common"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", `{"era":"Sinopia Redbeds","section":"Any","bedding":"Bedded","folding":"Gentle"}`, 8082, "f133db8e56c922b9e03d667a0d39345e1dc8a0894851d35584ed116fca445aa0", "Era=Sinopia Redbeds;Section=Cliff;Folding=Gentle;Faults=1;Intrusion=None;Bedding=Bedded;Unconformity=None;Fossil=Ammonite;Rarity=Common"},
}

func TestGoldenVectors(t *testing.T) {
	for _, c := range golden {
		svg := SVGWith(c.seed, c.params)
		t.Logf("vector %q %s %d %s %s", c.seed, c.params, len(svg), sha(svg), TraitString(c.seed, c.params))
		uassert.Equal(t, c.size, len(svg), "size "+c.seed+" "+c.params)
		uassert.Equal(t, c.hash, sha(svg), "hash "+c.seed+" "+c.params)
		uassert.Equal(t, c.traits, TraitString(c.seed, c.params), "traits "+c.seed+" "+c.params)
	}
	// the engine sample (fingerprint input) is the first row
	uassert.Equal(t, engine.SampleInput().Seed, golden[0].seed)
}

// authored registers the engine the way the adapter realm does.
type authored struct{}

func (authored) Manifest() engine.Manifest {
	m := Manifest()
	m.Author = testutils.TestAddress("author")
	m.FeeBps = 100
	return m
}
func (authored) ValidateParams(p string) error            { return ValidateParams(p) }
func (authored) Traits(in engine.Input) []engine.Trait    { return Traits(in) }
func (authored) Render(in engine.Input) string            { return Render(in) }
func (authored) TraitTypes(p string) []string             { return Manifest().TraitTypes }
func (authored) CheckLaunch(cid, p string, n int64) error { return nil }
func (authored) Media(in engine.Input) engine.Media       { return engine.Media{} }

func TestConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(authored{}, 8))
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.True(t, len(m.TraitTypes) >= 6 && len(m.TraitTypes) <= 9)
}

const allAny = `{"era":"Any","section":"Any","bedding":"Any","folding":"Any"}`

func canon(e, s, b, f string) string {
	return `{"era":"` + e + `","section":"` + s + `","bedding":"` + b + `","folding":"` + f + `"}`
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{"", allAny, canon("Lapis Vein", "Cores", "Laminated", "Contorted")}
	for _, o := range eras {
		ok = append(ok, canon(o.name, "Any", "Any", "Any"))
	}
	for _, o := range sections {
		ok = append(ok, canon("Any", o.name, "Any", "Any"))
	}
	for _, o := range beddings {
		ok = append(ok, canon("Any", "Any", o.name, "Any"))
	}
	for _, o := range foldings {
		ok = append(ok, canon("Any", "Any", "Any", o.name))
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
		// every value the parser accepts is offered by the Studio schema
		if p != "" {
			for _, part := range strings.Split(p[1:len(p)-1], ",") {
				v := part[strings.Index(part, ":")+1:]
				uassert.True(t, strings.Contains(ParamsSchema, v), "schema lacks "+v)
			}
		}
	}
	bad := []string{
		"{}", " ", "x", "null", "\"\"", `{"era":"Any"}`,
		`{"era":"Any","section":"Any","bedding":"Any"}`,
		`{"section":"Any","era":"Any","bedding":"Any","folding":"Any"}`,
		`{"era": "Any","section":"Any","bedding":"Any","folding":"Any"}`,
		`{"era":"Any","section":"Any","bedding":"Any","folding":"Any"} `,
		`{"era":"Any","section":"Any","bedding":"Any","folding":"Any"}}`,
		`{"era":"Any","section":"Any","bedding":"Any","folding":"Any","x":1}`,
		canon("Mars", "Any", "Any", "Any"),
		canon("lapis vein", "Any", "Any", "Any"),
		canon("Any", "Any", "Any", "any"),
		canon("Any", "Any", "Any", "Flat\\"),
		canon("Any", "Cliff\",\"x", "Any", "Any"),
		`{"era":1,"section":"Any","bedding":"Any","folding":"Any"}`,
		`{"era":"Any","section":"Any","bedding":"Any","folding":true}`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "strata params", func() { SVGWith(golden[0].seed, "{}") })
	uassert.PanicsContains(t, cur, "strata params", func() { TraitsWith(golden[0].seed, "{}") })
	// all-Any is the showcase look, byte for byte
	uassert.Equal(t, SVG(golden[1].seed), SVGWith(golden[1].seed, allAny))
}

// A forced trait never shifts the others: they come from the same stream.
func TestParamsForceOnlyTheirTrait(t *testing.T) {
	for i := 0; i < 60; i++ {
		seed := engine.SampleSeed(i)
		base := TraitsOf(seed)
		f := TraitsWith(seed, canon("Lapis Vein", "Cores", "Massive", "Flat"))
		uassert.Equal(t, "Lapis Vein", f.Era)
		uassert.Equal(t, "Cores", f.Section)
		uassert.Equal(t, "Massive", f.Bedding)
		uassert.Equal(t, "Flat", f.Folding)
		uassert.Equal(t, base.Faults, f.Faults)
		uassert.Equal(t, base.Intrusion, f.Intrusion)
		uassert.Equal(t, base.Unconformity, f.Unconformity)
		uassert.Equal(t, base.Fossil, f.Fossil)
	}
}

func percentile(sorted []int, p int) int {
	i := len(sorted) * p / 100
	if i >= len(sorted) {
		i = len(sorted) - 1
	}
	return sorted[i]
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// The real platform allowlist (p/safe/v1 via engine.CheckSVG) over 300
// default seeds and 6 param sets x 20 seeds; size stats are logged.
func TestAllowlistAndSizes(t *testing.T) {
	m := Manifest()
	sizes := []int{}
	for i := 0; i < 300; i++ {
		s := SVG(engine.SampleSeed(i))
		if err := engine.CheckSVG(m, s); err != nil {
			t.Fatalf("seed %d: %s", i, err.Error())
		}
		sizes = append(sizes, len(s))
	}
	sortInts(sizes)
	t.Logf("default sizes over 300 seeds: min %d median %d p99 %d max %d",
		sizes[0], percentile(sizes, 50), percentile(sizes, 99), sizes[len(sizes)-1])
	uassert.True(t, sizes[len(sizes)-1] < 20000, "max "+strconv.Itoa(sizes[len(sizes)-1]))
	uassert.True(t, percentile(sizes, 99) <= 16000)
	uassert.True(t, percentile(sizes, 50) <= 9000)

	sets := []string{
		canon("Lapis Vein", "Outcrop", "Laminated", "Contorted"),
		canon("Any", "Cores", "Laminated", "Contorted"),
		canon("Chalk Cliff", "Cliff", "Massive", "Flat"),
		canon("Basalt Coast", "Outcrop", "Any", "Any"),
		canon("Terra Verde", "Any", "Bedded", "Folded"),
		canon("Painted Desert", "Cores", "Any", "Gentle"),
	}
	maxP := 0
	for _, p := range sets {
		uassert.NoError(t, ValidateParams(p))
		for i := 0; i < 20; i++ {
			s := SVGWith(engine.SampleSeed(i), p)
			if err := engine.CheckSVG(m, s); err != nil {
				t.Fatalf("params %s seed %d: %s", p, i, err.Error())
			}
			if len(s) > maxP {
				maxP = len(s)
			}
		}
	}
	t.Logf("param sets max size %d", maxP)
	uassert.True(t, maxP < 20000)
}

// Metadata and artwork come from one struct: visible layers must match.
func TestVisibleLayersMatchArt(t *testing.T) {
	for i := 0; i < 80; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed)
		s := SVG(seed)
		uassert.Equal(t, tr.Section == "Cores", strings.Contains(s, `<clipPath id="k">`), "cores "+seed)
		uassert.Equal(t, tr.Section == "Outcrop", strings.Contains(s, `<clipPath id="o">`), "outcrop "+seed)
		uassert.Equal(t, tr.Unconformity == "Angular", strings.Contains(s, `<clipPath id="u">`), "unconformity "+seed)
		uassert.Equal(t, tr.Fossil == "Ammonite", strings.Contains(s, `stroke-width="2.5"`), "fossil "+seed)
		uassert.Equal(t, tr.Faults, strconv.Itoa(strings.Count(s, `stroke-width="4"`)), "faults "+seed)
		dike := tr.Intrusion == "Dike" || tr.Intrusion == "Dike & Sill"
		uassert.Equal(t, dike, strings.Contains(s, ` 1400Z" fill=`), "dike "+seed)
		uassert.Equal(t, tr.Intrusion == "Vein Swarm", strings.Contains(s, `opacity=".85"`), "veins "+seed)
	}
}

// Trait and rarity distribution over 1000 seeds (logged; bounds are loose
// versions of the table weights and the 20,000-seed simulation).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i))
		for _, kv := range []string{"Era=" + tr.Era, "Section=" + tr.Section, "Folding=" + tr.Folding,
			"Faults=" + tr.Faults, "Intrusion=" + tr.Intrusion, "Bedding=" + tr.Bedding,
			"Unconformity=" + tr.Unconformity, "Fossil=" + tr.Fossil, "Rarity=" + tr.Rarity} {
			counts[kv]++
		}
		switch tr.Rarity {
		case "Common":
			uassert.True(t, tr.Score < scoreUncommon)
		case "Mythic":
			uassert.True(t, tr.Score >= scoreMythic)
		}
	}
	tiers := []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"}
	line := "rarity:"
	for _, tier := range tiers {
		line += " " + tier + "=" + strconv.Itoa(counts["Rarity="+tier])
	}
	t.Log(line)
	for _, kv := range []string{"Era=Lapis Vein", "Section=Cores", "Folding=Contorted", "Faults=3",
		"Intrusion=Vein Swarm", "Bedding=Laminated", "Unconformity=Angular", "Fossil=Ammonite"} {
		t.Logf("%s %d", kv, counts[kv])
		uassert.True(t, counts[kv] > 20, kv)
	}
	uassert.True(t, counts["Rarity=Common"] >= 300 && counts["Rarity=Common"] <= 500)
	uassert.True(t, counts["Rarity=Uncommon"] >= 280 && counts["Rarity=Uncommon"] <= 470)
	uassert.True(t, counts["Rarity=Rare"] >= 120 && counts["Rarity=Rare"] <= 240)
	uassert.True(t, counts["Rarity=Legendary"] >= 20 && counts["Rarity=Legendary"] <= 70)
	uassert.True(t, counts["Rarity=Mythic"] >= 1 && counts["Rarity=Mythic"] <= 20)
}
