package cantiere

import (
	"crypto/sha256"
	"encoding/base64"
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

// golden: seed | params | TraitString | len(SVG) | sha256(SVG). The same rows
// are asserted by frontend/src/engines/cantiere.test.ts, so the Gno engine and
// its TypeScript twin stay byte-identical.
var golden = []struct {
	seed, params, traits string
	size                 int
	hash                 string
}{
		{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", ``, "Plan=Hill Town;Material=Basalt;Light=Evening;Scaffold=Heavy;Openings=Loggias;Garden=Cypresses;Water=None;Storeys=6;Rarity=Rare", 5667, "69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76"},
		{"", ``, "Plan=Ziggurat;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=5;Rarity=Common", 7621, "580240bae24a08b9636fa7c9fd1ad00c0af429d313758c416ee9471e16bd9a45"},
		{"çü", ``, "Plan=Hill Town;Material=Travertine;Light=Morning;Scaffold=None;Openings=Windows;Garden=Roof Gardens;Water=Canal;Storeys=6;Rarity=Uncommon", 5318, "77638f79ffb8d7e32e4d28631cabb4aa8f9b8a186caff3800a6b7dfb0449ad15"},
		{"gen1:1", ``, "Plan=Hill Town;Material=Brick;Light=Evening;Scaffold=None;Openings=Blind;Garden=Cypresses;Water=Pool;Storeys=6;Rarity=Uncommon", 4359, "aeacb3a573663b6eba5f54cf3ca86cf9ea8ab36b4e4739115d5404cd773c11aa"},
		{"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", ``, "Plan=Terraces;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Loggias;Garden=None;Water=None;Storeys=7;Rarity=Uncommon", 8510, "854ef84298f730c01ff8bef001a9c71c5e99cc94f05653f4ccc1f7a0f25b3e0f"},
		{"0000000000000000000000000000000000000000000000000000000000000000", ``, "Plan=Hill Town;Material=Brick;Light=Morning;Scaffold=Some;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 4310, "e47f6311d841c794f63e987c32cf227ab8ac89c734ec744e4eb21696391bff7e"},
		{"b93ae3f1389fb8f96312d3eee4e420a878335cc2ec0aef293efa9b5faf07654e", ``, "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Legendary", 15448, "742c49553332b1672f28e2d3aa211f6c348c0705de4ed2061edd29257615133e"},
		{"b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646", `{"light":"Night","material":"Painted Plaster","plan":"Terraces","scaffold":true}`, "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=Cypresses;Water=None;Storeys=6;Rarity=Legendary", 15174, "04d33c11649caaa02263bf4f2891b16b60c7de7701f438ccd00d79e461d7b6ce"},
		{"b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", ``, "Plan=Towers;Material=Basalt;Light=Noon;Scaffold=None;Openings=Blind;Garden=None;Water=None;Storeys=9;Rarity=Rare", 3984, "f4a1037474de2f12dcd7c3009f086e62a15910c80f179adc82fea05cf2ed65db"},
		{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", ``, "Plan=Hill Town;Material=Tufa;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=Canal;Storeys=7;Rarity=Common", 4225, "c1f9c391be4b9032f61795e166f88eb65014a3fe0298c9d3817ecd14bbdfdd90"},
		{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", ``, "Plan=Towers;Material=Painted Plaster;Light=Night;Scaffold=Heavy;Openings=Loggias;Garden=None;Water=Canal;Storeys=10;Rarity=Mythic", 10756, "71df46536a631c677b5c96ddc7163a22ddafd6efca4a370b92d593c166b56ed8"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", ``, "Plan=Hill Town;Material=Concrete;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "ef76ab484f4101765b5b163891396aa6afc9c624c626b3be9631960ce2752b37"},
		{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", ``, "Plan=Terraces;Material=Travertine;Light=Morning;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=7;Rarity=Common", 5064, "a8b5a15ca21559f237b18d8ca85cce12f49457205985e87fc2bdc53ae6b860ee"},
		{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "Plan=Ziggurat;Material=Concrete;Light=Evening;Scaffold=Some;Openings=Loggias;Garden=None;Water=None;Storeys=5;Rarity=Uncommon", 4060, "fd8c4f10f89b3fd302daa2a96189226583385056f771d0117420f07a4ca422bb"},
		{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", ``, "Plan=Ziggurat;Material=Tufa;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Common", 5334, "4d70831fed64afd0242bcc1b812f67b427299b3907b567e22abf8522530ec63a"},
		{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", ``, "Plan=Hill Town;Material=Painted Plaster;Light=Evening;Scaffold=None;Openings=Loggias;Garden=None;Water=Pool;Storeys=6;Rarity=Uncommon", 6388, "6aa7729521f3b75c4210b3b7dc1ccd7da23e5138b173d9823b1eff707420b74c"},
		{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", ``, "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=8;Rarity=Uncommon", 4553, "795fa4126535752b2ccfa7f9483729955a888ed3cff3391cb7a0984e40ae7a9a"},
		{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", ``, "Plan=Courtyard;Material=Travertine;Light=Night;Scaffold=Heavy;Openings=Windows;Garden=Cypresses;Water=Pool;Storeys=8;Rarity=Legendary", 8412, "3bef45e8706164909635f429cd7eeb5df4ab457a90c3ae80d3df535aab4c1708"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"light":"Any","material":"Any","plan":"Any","scaffold":true}`, "Plan=Hill Town;Material=Concrete;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "ef76ab484f4101765b5b163891396aa6afc9c624c626b3be9631960ce2752b37"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"light":"Night","material":"Painted Plaster","plan":"Towers","scaffold":true}`, "Plan=Towers;Material=Painted Plaster;Light=Night;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=8;Rarity=Rare", 9424, "14ae9dada84d4c837543e7046b188e25d35002521886d0772f86b514ca8cbaf5"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"light":"Any","material":"Basalt","plan":"Ruin","scaffold":false}`, "Plan=Ruin;Material=Basalt;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=4;Rarity=Rare", 4051, "47c017d3e0c864f6e83f2bede9625bcfcc7566c1de8e89a509280bad82d36700"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"light":"Noon","material":"Any","plan":"Courtyard","scaffold":true}`, "Plan=Courtyard;Material=Concrete;Light=Noon;Scaffold=None;Openings=Windows;Garden=None;Water=Pool;Storeys=6;Rarity=Uncommon", 4763, "100379f2e3977d0ea9b76879b246dd4378989305cb1ece82c22406326b3eae7f"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"light":"Morning","material":"Travertine","plan":"Hill Town","scaffold":false}`, "Plan=Hill Town;Material=Travertine;Light=Morning;Scaffold=None;Openings=Windows;Garden=None;Water=None;Storeys=6;Rarity=Common", 3957, "4b6f3073692eb16c558a0fa2c93fa8e921680cbdd6f76ba222271d04927e1c6a"},
		{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", `{"light":"Night","material":"Brick","plan":"Ziggurat","scaffold":true}`, "Plan=Ziggurat;Material=Brick;Light=Night;Scaffold=None;Openings=Loggias;Garden=None;Water=Pool;Storeys=6;Rarity=Rare", 6052, "f0cdecd88d9d03a32e504d9df97076c963e48f9a9ad3036c9815855f08d23774"},
		{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", `{"light":"Evening","material":"Concrete","plan":"Terraces","scaffold":true}`, "Plan=Terraces;Material=Concrete;Light=Evening;Scaffold=Some;Openings=Windows;Garden=Cypresses;Water=None;Storeys=8;Rarity=Uncommon", 5025, "0a7e23f70278bcc4bf818469ba027315f046e001989bee6bc890ca8effe3c55a"},
}

func TestGoldenVectors(t *testing.T) {
	for _, g := range golden {
		svg := SVG(g.seed, g.params)
		got := TraitString(g.seed, g.params) + " " + strconv.Itoa(len(svg)) + " " + sha(svg)
		want := g.traits + " " + strconv.Itoa(g.size) + " " + g.hash
		uassert.Equal(t, want, got, "seed "+g.seed+" params "+g.params)
	}
}

func TestSampleIsGolden0(t *testing.T) {
	uassert.Equal(t, engine.SampleInput().Seed, golden[0].seed)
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
	uassert.NoError(t, engine.Conformance(authored{}, 12))
}

const canonDefault = `{"light":"Any","material":"Any","plan":"Any","scaffold":true}`

func TestValidateParams(t *testing.T) {
	for _, ok := range []string{
		"",
		canonDefault,
		`{"light":"Night","material":"Painted Plaster","plan":"Hill Town","scaffold":false}`,
		`{"light":"Noon","material":"Basalt","plan":"Ruin","scaffold":true}`,
	} {
		uassert.NoError(t, ValidateParams(ok), ok)
	}
	for _, bad := range []string{
		"{}", " ", "x", "null", `""`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":true} `,
		` {"light":"Any","material":"Any","plan":"Any","scaffold":true}`,
		`{"light": "Any","material":"Any","plan":"Any","scaffold":true}`,
		`{"material":"Any","light":"Any","plan":"Any","scaffold":true}`,
		`{"light":"Any","material":"Any","plan":"Any"}`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":1}`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":"true"}`,
		`{"light":"Dusk","material":"Any","plan":"Any","scaffold":true}`,
		`{"light":"night","material":"Any","plan":"Any","scaffold":true}`,
		`{"light":"Any","material":"Gold","plan":"Any","scaffold":true}`,
		`{"light":"Any","material":"Any","plan":"Castle","scaffold":true}`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":true,"x":1}`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":truex}`,
		`{"light":"Any`,
		`{"light":"Any","material":"Any","plan":"Any","scaffold":true}}`,
		`{"light":"Any\"","material":"Any","plan":"Any","scaffold":true}`,
	} {
		uassert.Error(t, ValidateParams(bad), bad)
	}
	// the canonical default renders the showcase
	seed := engine.SampleSeed(5)
	uassert.Equal(t, SVG(seed, ""), SVG(seed, canonDefault))
	uassert.Equal(t, TraitString(seed, ""), TraitString(seed, canonDefault))
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
}

// A param pins its trait and leaves every other trait of the seed alone.
func TestParamsPinTraits(t *testing.T) {
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		d := TraitsOf(seed, "")
		p := TraitsOf(seed, `{"light":"Night","material":"Concrete","plan":"Terraces","scaffold":false}`)
		uassert.Equal(t, "Night", p.Light)
		uassert.Equal(t, "Concrete", p.Material)
		uassert.Equal(t, "Terraces", p.Plan)
		uassert.Equal(t, "None", p.Scaffold)
		uassert.Equal(t, d.Openings, p.Openings)
		uassert.Equal(t, d.Garden, p.Garden)
		if d.Plan != "Courtyard" {
			uassert.Equal(t, d.Water, p.Water)
		}
	}
}

func pct(n, of int) string { return strconv.Itoa(n*1000/of/10) + "." + strconv.Itoa(n*1000/of%10) + "%" }

// Rarity tiers over 1,000 sample seeds (TS simulation: Common 25.1 / Uncommon
// 38.7 / Rare 25.6 / Legendary 9.5 / Mythic 1.1 %).
func TestTraitDistribution(t *testing.T) {
	const N = 1000
	counts := map[string]map[string]int{}
	for _, tt := range traitTypes {
		counts[tt] = map[string]int{}
	}
	for i := 0; i < N; i++ {
		ts := Traits(engine.Input{Seed: engine.SampleSeed(i)})
		for _, tr := range ts {
			counts[tr.Type][tr.Value]++
		}
		tr := TraitsOf(engine.SampleSeed(i), "")
		switch tr.Rarity {
		case "Common":
			uassert.True(t, tr.Score < scoreUncommon)
		case "Mythic":
			uassert.True(t, tr.Score >= scoreMythic)
		}
	}
	for _, tt := range traitTypes {
		line := tt + ":"
		for v, n := range counts[tt] {
			line += " " + v + "=" + pct(n, N)
		}
		t.Log(line)
	}
	r := counts["Rarity"]
	for _, tier := range []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"} {
		uassert.True(t, r[tier] > 0, "tier never drawn: "+tier)
	}
	uassert.True(t, r["Mythic"] <= 30, "mythic "+strconv.Itoa(r["Mythic"]))
	uassert.True(t, r["Common"] <= 350, "common "+strconv.Itoa(r["Common"]))
	uassert.True(t, counts["Plan"]["Ruin"] >= 40 && counts["Plan"]["Ruin"] <= 120)
	uassert.True(t, counts["Light"]["Night"] >= 90 && counts["Light"]["Night"] <= 190)
}

// The visible picture carries each trait.
func checkVisible(t *testing.T, seed, params, svg string) {
	tr := TraitsOf(seed, params)
	uassert.Equal(t, tr.Scaffold != "None", strings.Contains(svg, `stroke="#b0442c"`), "scaffold "+seed)
	uassert.Equal(t, tr.Light == "Night", strings.Contains(svg, `fill="#1b2a44"`), "night "+seed)
	uassert.Equal(t, tr.Garden == "Roof Gardens", strings.Contains(svg, `fill="#7a9a5a"`), "roof "+seed)
	uassert.Equal(t, tr.Garden == "Cypresses", strings.Contains(svg, `<ellipse`), "cypress "+seed)
	uassert.Equal(t, tr.Water != "None", strings.Contains(svg, `stroke="#a9d0e0"`), "water "+seed)
	uassert.Equal(t, tr.Openings != "Blind", strings.Contains(svg, `<pattern id="l`), "openings "+seed)
}

// Allowlist (the real p/safe/v1 validator through engine.CheckSVG), size
// distribution and visible traits over 300 default seeds + 6 param sets.
func TestAllowlistAndSizes(t *testing.T) {
	m := Manifest()
	var sizes []int
	run := func(seed, params string) {
		svg := SVG(seed, params)
		uassert.NoError(t, engine.CheckSVG(m, svg), seed+" "+params)
		checkVisible(t, seed, params, svg)
		sizes = append(sizes, len(svg))
	}
	for i := 0; i < 300; i++ {
		run(engine.SampleSeed(i), "")
	}
	sets := []string{
		`{"light":"Night","material":"Painted Plaster","plan":"Terraces","scaffold":true}`,
		`{"light":"Night","material":"Any","plan":"Towers","scaffold":true}`,
		`{"light":"Morning","material":"Basalt","plan":"Ruin","scaffold":true}`,
		`{"light":"Noon","material":"Tufa","plan":"Courtyard","scaffold":false}`,
		`{"light":"Evening","material":"Painted Plaster","plan":"Hill Town","scaffold":true}`,
		`{"light":"Any","material":"Brick","plan":"Ziggurat","scaffold":true}`,
	}
	for _, p := range sets {
		for i := 300; i < 310; i++ {
			run(engine.SampleSeed(i), p)
		}
	}
	// insertion sort (no sort package needed)
	for i := 1; i < len(sizes); i++ {
		for j := i; j > 0 && sizes[j] < sizes[j-1]; j-- {
			sizes[j], sizes[j-1] = sizes[j-1], sizes[j]
		}
	}
	n := len(sizes)
	t.Log("renders " + strconv.Itoa(n) + " min " + strconv.Itoa(sizes[0]) + " p50 " + strconv.Itoa(sizes[n/2]) +
		" p99 " + strconv.Itoa(sizes[n*99/100]) + " max " + strconv.Itoa(sizes[n-1]))
	uassert.True(t, sizes[n-1] < 32768)
	uassert.True(t, sizes[n*99/100] <= 20480)
}

// Gas probes: run with -run Gas -v -print-runtime-metrics. The worst seed is
// the largest output found over 19,600 renders (every param set) in the TS twin.
const worstSeed = "b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646"
const worstParams = `{"light":"Night","material":"Painted Plaster","plan":"Terraces","scaffold":true}`

func TestGasRenderWorst(t *testing.T) {
	uassert.Equal(t, 15174, len(SVG(worstSeed, worstParams)))
}

func TestGasRenderWorstDefault(t *testing.T) {
	uassert.Equal(t, 15448, len(SVG("b93ae3f1389fb8f96312d3eee4e420a878335cc2ec0aef293efa9b5faf07654e", "")))
}

func TestGasRenderAndCheckWorst(t *testing.T) {
	uassert.NoError(t, engine.CheckSVG(Manifest(), SVG(worstSeed, worstParams)))
}

func TestGasRegisterSample(t *testing.T) {
	in := engine.SampleInput()
	m := Manifest()
	uassert.NoError(t, engine.CheckSVG(m, Render(in)))
	uassert.NoError(t, engine.ValidateTraits(m, Traits(in)))
}

func TestGasTraitsOne(t *testing.T) {
	uassert.Equal(t, 9, len(Traits(engine.Input{Seed: worstSeed, Params: worstParams})))
}

func TestGasTraits100(t *testing.T) {
	for i := 0; i < 100; i++ {
		Traits(engine.Input{Seed: engine.SampleSeed(i)})
	}
}

// Approximates core.TokenURI for the worst seed: render + allowlist + data: URI.
func TestGasRenderCheckBase64Worst(t *testing.T) {
	svg := SVG(worstSeed, worstParams)
	uassert.NoError(t, engine.CheckSVG(Manifest(), svg))
	uassert.True(t, len(base64.StdEncoding.EncodeToString([]byte(svg))) > len(svg))
}

func TestGasEmpty(t *testing.T) {}

func TestTableWeights(t *testing.T) {
	for _, tb := range [][]option{plans, materials, lights, scaffolds, openingsT, gardens, waters} {
		sum := 0
		for _, o := range tb {
			sum += o.weight
		}
		uassert.Equal(t, weightTotal, sum)
	}
	uassert.Equal(t, "Courtyard", plans[2].name)
	uassert.Equal(t, "Towers", plans[4].name)
	uassert.Equal(t, "Ruin", plans[5].name)
	uassert.Equal(t, "Pool", waters[1].name)
}
