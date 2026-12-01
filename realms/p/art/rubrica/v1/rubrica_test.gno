package rubrica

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

const canonicalDefault = `{"script":"Any","layout":"Any","vellum":"Any","damage":true}`

func paramsOf(script, layout, vellum string, damage bool) string {
	return `{"script":"` + script + `","layout":"` + layout + `","vellum":"` + vellum + `","damage":` + strconv.FormatBool(damage) + `}`
}

// Golden vectors: seed | params | TraitString | len(SVG) | sha256(SVG).
// frontend/src/engines/rubrica.test.ts asserts the same table against the
// TypeScript twin, so a pass on both sides means byte-identical output.
// The first seed is engine.SampleInput().Seed: its hash is the fingerprint.
var goldens = []struct {
	seed, params, traits string
	size                 int
	hash                 string
}{
		{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Script=Uncial;Layout=Glossed;Hand=Book;Rubrication=Full;Vellum=Rag Paper;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Rare", 17249, "5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04"},
		{"b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Script=Runic;Layout=Glossed;Hand=Display;Rubrication=None;Vellum=Purple;Ink=Chrysography;Damage=None;Alphabet=16;Rarity=Mythic", 14213, "72ecbcb4d235c22be7b8b52e429a790b2aa7184a397f82ded435fc1df8773af7"},
		{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Script=Uncial;Layout=Single Column;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=10;Rarity=Common", 15862, "c1cbe7793cdc158c0473a4d8c976b2eb11cc667978120f8871bbd140beb737d6"},
		{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Script=Hanging;Layout=Scroll;Hand=Display;Rubrication=Full;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=14;Rarity=Legendary", 5558, "c36e81b6aeecb35ac900a9985831acc4706742af47982478dba40ba5103fca9f"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Script=Uncial;Layout=Scroll;Hand=Fine;Rubrication=None;Vellum=Calfskin;Ink=Iron Gall;Damage=None;Alphabet=13;Rarity=Common", 10375, "f19db77b2eb73b70d3d0baed0d429ff81725199ec3c09017ee69770bb29c5bb8"},
		{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Script=Runic;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Uncommon", 16962, "33427697abd4848d6d7989d62a90bdcddc135e8d70003648ea9188fe0f4e837e"},
		{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Script=Lapidary;Layout=Glossed;Hand=Book;Rubrication=Rubrics;Vellum=Goatskin;Ink=Carbon;Damage=None;Alphabet=13;Rarity=Uncommon", 16375, "7480e17d3509731e2971eaf11ccc33353d6ceed940b06dac8396e758b06c1cc2"},
		{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Script=Lapidary;Layout=Single Column;Hand=Fine;Rubrication=Initials;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=14;Rarity=Common", 15707, "2b4c8a387e3e5a41fade6f1b477d1a87fc2cb125ec1cb51537e445cb4f6d43a8"},
		{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Script=Uncial;Layout=Scroll;Hand=Book;Rubrication=None;Vellum=Goatskin;Ink=Iron Gall;Damage=None;Alphabet=12;Rarity=Common", 6529, "0e0cd622d93feb6b0b6ea338064ede2a6240112372b2be7d1508e3b77e1cbe43"},
		{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Script=Uncial;Layout=Glossed;Hand=Book;Rubrication=Rubrics;Vellum=Calfskin;Ink=Sepia;Damage=None;Alphabet=9;Rarity=Uncommon", 15991, "a2ac925993db1b6acb0b4e5caf1a5e880af287c042638448ac7afae8bdf3415f"},
		{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Script=Lapidary;Layout=Two Columns;Hand=Display;Rubrication=Full;Vellum=Calfskin;Ink=Sepia;Damage=None;Alphabet=16;Rarity=Uncommon", 6484, "90c3957de820382315273be1e8b7de0f35d009b02f1a8793f5ad7107bc65768a"},
		{"94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "Script=Uncial;Layout=Single Column;Hand=Book;Rubrication=Initials;Vellum=Goatskin;Ink=Carbon;Damage=Wormholes;Alphabet=12;Rarity=Common", 8801, "55df1c339e0c6eb2dd54349da6b72efd17994d97f627d99195ef619f04aca95d"},
		{"02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Script=Lapidary;Layout=Scroll;Hand=Book;Rubrication=None;Vellum=Goatskin;Ink=Sepia;Damage=None;Alphabet=11;Rarity=Common", 6126, "5fb0675d1b99a972fd96ade8a1f99a8e1e6c929984ec426d23fac2692b4217b5"},
		{"", "", "Script=Lapidary;Layout=Stele;Hand=Book;Rubrication=None;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=11;Rarity=Common", 5152, "8ed8c48785841f36a9b7d6383d50ea59dd06c60a856c31ab64d1870aa24fad46"},
		{"0000000000000000000000000000000000000000000000000000000000000000", "", "Script=Uncial;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Iron Gall;Damage=None;Alphabet=11;Rarity=Common", 16536, "b435f5d50b270bee063a13c79625911196cd66e7636bca9eb6ab0d550f0f882b"},
		{"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", "", "Script=Runic;Layout=Stele;Hand=Book;Rubrication=None;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=9;Rarity=Uncommon", 5434, "172c128933a2ab29876858308ca8bb42a25b5528bb3ae4e7234c9d55e9ec3043"},
		{"çü", "", "Script=Uncial;Layout=Two Columns;Hand=Fine;Rubrication=Initials;Vellum=Calfskin;Ink=Lapis;Damage=Water Stain;Alphabet=9;Rarity=Rare", 16648, "3a83fb8d793569d65dc3a5fa124107ae613477bc867bdc1e5c8e14501b55674a"},
		{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"script\":\"Cursive\",\"layout\":\"Glossed\",\"vellum\":\"Any\",\"damage\":true}", "Script=Cursive;Layout=Glossed;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Iron Gall;Damage=Water Stain;Alphabet=10;Rarity=Rare", 16544, "feec4aeebfcdc9486383eca278be6ca52fadde8c987c4af85891760ad36335ad"},
		{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "{\"script\":\"Runic\",\"layout\":\"Stele\",\"vellum\":\"Purple\",\"damage\":false}", "Script=Runic;Layout=Stele;Hand=Display;Rubrication=Rubrics;Vellum=Stone;Ink=Incised;Damage=None;Alphabet=14;Rarity=Uncommon", 4406, "752031e618218f58147216347f2752c0cfa96a6c3cebbea0ba9e83c7fc1ed55f"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"script\":\"Hanging\",\"layout\":\"Two Columns\",\"vellum\":\"Purple\",\"damage\":true}", "Script=Hanging;Layout=Two Columns;Hand=Fine;Rubrication=None;Vellum=Purple;Ink=Chrysography;Damage=None;Alphabet=13;Rarity=Legendary", 17389, "fad066d27c3d24e107ebe3383e7085469e1eba31923789e80e6022b2a73f4c00"},
		{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "{\"script\":\"Any\",\"layout\":\"Any\",\"vellum\":\"Any\",\"damage\":true}", "Script=Runic;Layout=Two Columns;Hand=Fine;Rubrication=Rubrics;Vellum=Calfskin;Ink=Carbon;Damage=None;Alphabet=16;Rarity=Uncommon", 16962, "33427697abd4848d6d7989d62a90bdcddc135e8d70003648ea9188fe0f4e837e"},
		{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"script\":\"Lapidary\",\"layout\":\"Scroll\",\"vellum\":\"Rag Paper\",\"damage\":false}", "Script=Lapidary;Layout=Scroll;Hand=Book;Rubrication=Rubrics;Vellum=Rag Paper;Ink=Carbon;Damage=None;Alphabet=13;Rarity=Common", 6734, "dffd53b26966b0448543808a4eb8f927a84b772d02e9e689f23789b9b8a6d0b5"},
		{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"script\":\"Uncial\",\"layout\":\"Glossed\",\"vellum\":\"Goatskin\",\"damage\":true}", "Script=Uncial;Layout=Glossed;Hand=Fine;Rubrication=Initials;Vellum=Goatskin;Ink=Carbon;Damage=None;Alphabet=14;Rarity=Uncommon", 15616, "2d6fea5d563f34e245875c71bcb41b7bc10ce31281b437ace7fb3bfd1707fba0"},
}

func TestGoldenVectors(t *testing.T) {
	uassert.Equal(t, engine.SampleInput().Seed, goldens[0].seed)
	for i := 0; i < 12; i++ {
		uassert.Equal(t, engine.SampleSeed(i), goldens[1+i].seed)
	}
	for _, g := range goldens {
		svg := SVG(g.seed, g.params)
		tr := TraitString(g.seed, g.params)
		h := sha(svg)
		println("GOLDEN", len(svg), h, tr)
		uassert.Equal(t, g.traits, tr, "traits "+g.seed+" "+g.params)
		uassert.Equal(t, g.size, len(svg), "size "+g.seed+" "+g.params)
		uassert.Equal(t, g.hash, h, "hash "+g.seed+" "+g.params)
	}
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
	uassert.NoError(t, engine.Conformance(authored{}, 24))
}

func TestDeterministic(t *testing.T) {
	for i := 0; i < 8; i++ {
		s := engine.SampleSeed(i)
		uassert.Equal(t, SVG(s, ""), SVG(s, ""))
		uassert.Equal(t, TraitString(s, ""), TraitString(s, ""))
	}
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.NoError(t, engine.ValidateManifest(authored{}.Manifest()))
	uassert.True(t, len(ParamsSchema) <= engine.MaxParamsSchema)
}

func TestValidateParams(cur realm, t *testing.T) {
	uassert.NoError(t, ValidateParams(""))
	uassert.NoError(t, ValidateParams(canonicalDefault))
	n := 0
	for _, s := range scriptParam {
		for _, l := range layoutParam {
			for _, v := range vellumParam {
				for _, d := range []bool{true, false} {
					uassert.NoError(t, ValidateParams(paramsOf(s, l, v, d)))
					n++
				}
			}
		}
	}
	uassert.Equal(t, 360, n)
	bad := []string{
		"{}", " ", "null", "x", canonicalDefault + " ", " " + canonicalDefault, canonicalDefault + "}",
		`{"script":"Any","layout":"Any","vellum":"Any","damage":true`,
		`{"script": "Any","layout":"Any","vellum":"Any","damage":true}`,
		`{"layout":"Any","script":"Any","vellum":"Any","damage":true}`,
		`{"script":"any","layout":"Any","vellum":"Any","damage":true}`,
		`{"script":"Gothic","layout":"Any","vellum":"Any","damage":true}`,
		`{"script":"Any","layout":"Scrolls","vellum":"Any","damage":true}`,
		`{"script":"Any","layout":"Any","vellum":"Stone","damage":true}`,
		`{"script":"Any","layout":"Any","vellum":"Any","damage":1}`,
		`{"script":"Any","layout":"Any","vellum":"Any","damage":"true"}`,
		`{"script":"Any","layout":"Any","vellum":"Any"}`,
		`{"script":"Any","layout":"Any","vellum":"Any","damage":true,"x":1}`,
		`{"script":"Any","layout":"Any","damage":true}`,
		`{"script":"Any\u0000","layout":"Any","vellum":"Any","damage":true}`,
	}
	for _, b := range bad {
		uassert.Error(t, ValidateParams(b), "accepted "+b)
	}
	uassert.PanicsContains(t, cur, "rubrica", func() { SVG(engine.SampleSeed(1), "{}") })
}

// "" and the canonical JSON of the schema defaults are the same collection.
func TestDefaultsEqualCanonical(t *testing.T) {
	for i := 0; i < 12; i++ {
		s := engine.SampleSeed(i)
		uassert.Equal(t, SVG(s, ""), SVG(s, canonicalDefault))
		uassert.Equal(t, TraitString(s, ""), TraitString(s, canonicalDefault))
	}
}

func TestParamsOverrideTraits(t *testing.T) {
	for i := 0; i < 60; i++ {
		s := engine.SampleSeed(i)
		tr := TraitsOf(s, paramsOf("Hanging", "Glossed", "Purple", false))
		uassert.Equal(t, "Hanging", tr.Script)
		uassert.Equal(t, "Glossed", tr.Layout)
		uassert.Equal(t, "Purple", tr.Vellum)
		uassert.Equal(t, "Chrysography", tr.Ink)
		uassert.Equal(t, "None", tr.Damage)
		st := TraitsOf(s, paramsOf("Any", "Stele", "Any", true))
		uassert.Equal(t, "Stone", st.Vellum)
		uassert.Equal(t, "Incised", st.Ink)
		uassert.True(t, st.Rubrication == "None" || st.Rubrication == "Rubrics", "stele rubrication "+st.Rubrication)
		uassert.True(t, st.Damage != "Torn Corner")
		// hand and alphabet always come from the seed
		d := TraitsOf(s, "")
		uassert.Equal(t, d.Hand, tr.Hand)
		uassert.Equal(t, d.Alphabet, tr.Alphabet)
	}
}

func isort(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Every output passes the platform allowlist (the same check core runs on
// Register, TokenURI and RenderWith) and stays inside the size budget.
func TestAllowlistAndSize(t *testing.T) {
	m := Manifest()
	const n = 300
	sizes := make([]int, 0, n)
	for i := 0; i < n; i++ {
		svg := SVG(engine.SampleSeed(i), "")
		uassert.NoError(t, engine.CheckSVG(m, svg), "seed "+strconv.Itoa(i))
		sizes = append(sizes, len(svg))
	}
	isort(sizes)
	p50, p99, max := sizes[n/2], sizes[n*99/100], sizes[n-1]
	println("SIZE default n=300 min", sizes[0], "p50", p50, "p99", p99, "max", max)
	uassert.True(t, max < 32768, "max "+strconv.Itoa(max))
	uassert.True(t, p99 <= 20480, "p99 "+strconv.Itoa(p99))
	uassert.True(t, p50 <= 12000, "p50 "+strconv.Itoa(p50))

	// the heaviest forced layouts, a few seeds each
	sets := []string{
		paramsOf("Cursive", "Glossed", "Any", true),
		paramsOf("Hanging", "Two Columns", "Purple", true),
		paramsOf("Runic", "Stele", "Any", true),
		paramsOf("Lapidary", "Scroll", "Rag Paper", false),
		paramsOf("Uncial", "Single Column", "Goatskin", true),
	}
	for _, p := range sets {
		worst := 0
		for i := 0; i < 16; i++ {
			svg := SVG(engine.SampleSeed(i), p)
			uassert.NoError(t, engine.CheckSVG(m, svg), p+" seed "+strconv.Itoa(i))
			if len(svg) > worst {
				worst = len(svg)
			}
		}
		println("SIZE", p, "worst of 16:", worst)
		uassert.True(t, worst < 24576, p+" "+strconv.Itoa(worst))
	}
}

// Metadata and artwork come from one struct: what the traits say is drawn.
func TestVisibleTraitsMatchArt(t *testing.T) {
	for i := 0; i < 120; i++ {
		s := engine.SampleSeed(i)
		tr := TraitsOf(s, "")
		art := SVG(s, "")
		red := "#b03a22"
		if tr.Vellum == "Purple" {
			red = "#d8d4cc"
		}
		uassert.Equal(t, tr.Alphabet, strings.Count(art, `<path id="`), "alphabet "+s)
		uassert.Equal(t, tr.Layout == "Stele", strings.Contains(art, `<g id="t">`), "stele "+s)
		uassert.Equal(t, tr.Layout == "Glossed", strings.Contains(art, `scale(.`), "gloss "+s)
		uassert.Equal(t, tr.Layout == "Scroll", strings.Contains(art, `fill="#6a4a2a"`), "scroll "+s)
		uassert.Equal(t, tr.Rubrication == "Initials" || tr.Rubrication == "Full", strings.Contains(art, `scale(1.9)`), "initials "+s)
		uassert.Equal(t, tr.Rubrication == "Full", strings.Contains(art, `fill="#2a3f7a"`), "full "+s)
		uassert.Equal(t, tr.Rubrication == "Rubrics" || tr.Rubrication == "Full", strings.Contains(art, `)" stroke="`+red+`">`), "rubrics "+s)
		uassert.Equal(t, tr.Damage == "Wormholes", strings.Contains(art, `<circle`), "wormholes "+s)
		uassert.Equal(t, tr.Damage == "Water Stain", strings.Contains(art, `opacity=".8"`), "stain "+s)
		plain := strings.Contains(art, `V1060H40Z`)
		uassert.Equal(t, tr.Layout != "Stele" && tr.Layout != "Scroll" && tr.Damage != "Torn Corner", plain, "page "+s)
		uassert.Equal(t, tr.Ink == "Chrysography", strings.Contains(art, `#d4af5a`), "gold "+s)
	}
}

func TestTraitDistribution(t *testing.T) {
	const n = 1000
	tiers := map[string]int{}
	per := map[string]map[string]int{}
	for _, k := range traitTypes {
		per[k] = map[string]int{}
	}
	for i := 0; i < n; i++ {
		for _, tr := range Traits(engine.Input{Seed: engine.SampleSeed(i)}) {
			per[tr.Type][tr.Value]++
		}
		tiers[TraitsOf(engine.SampleSeed(i), "").Rarity]++
	}
	for _, k := range traitTypes {
		line := "DIST " + k + ":"
		for v, c := range per[k] {
			line += " " + v + "=" + strconv.Itoa(c)
		}
		println(line)
	}
	for _, tier := range []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"} {
		uassert.True(t, tiers[tier] > 0, "tier never drawn: "+tier)
	}
	uassert.True(t, tiers["Mythic"] <= 30, "mythic "+strconv.Itoa(tiers["Mythic"]))
	uassert.True(t, tiers["Legendary"] <= 100, "legendary "+strconv.Itoa(tiers["Legendary"]))
	uassert.True(t, tiers["Common"] >= 330 && tiers["Common"] <= 530, "common "+strconv.Itoa(tiers["Common"]))
	// few shared trait sets in a 128-token drop
	seen := map[string]int{}
	dupes := 0
	for i := 0; i < 128; i++ {
		k := TraitString(engine.SampleSeed(i), "")
		if seen[k] > 0 {
			dupes++
		}
		seen[k]++
	}
	println("DUPES in 128:", dupes)
	uassert.True(t, dupes <= 6, "dupes "+strconv.Itoa(dupes))
}
