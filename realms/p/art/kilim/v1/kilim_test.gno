package kilim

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

// Golden vectors: seed | params | traits | len(SVG) | sha256(SVG), produced
// by the Python reference (the prototype plus the documented deltas; Python
// // and % are floor operations, so these vectors prove floorDiv/floorMod)
// and asserted unchanged by frontend/src/engines/kilim.test.ts.
var golden = []struct {
	name, seed, params, traits string
	size                       int
	sha                        string
}{
		{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Dyes=Madder & Indigo;Field=Ladder;Motif=Star;Border=Open Field;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 4638, "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff"},
		{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", `{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":true}`, "Dyes=Madder & Indigo;Field=Ladder;Motif=Star;Border=Open Field;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 4638, "a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff"},
		{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Dyes=Steppe;Field=Ladder;Motif=Comb;Border=Sawtooth;Abrash=Strong;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 6022, "8a155f1bcfcc808f227bd00cf9b0e93f5199a11e80bcb3c6e3434d4c6f741afa"},
		{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Dyes=Madder & Indigo;Field=Medallion;Motif=Diamond;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 7278, "ef75fe693e2a8a73cde45a05fe2c5fb128542a57c700017dcb3ff2fdfa976e6b"},
		{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Dyes=Undyed;Field=Banded;Motif=Comb;Border=Double;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Rare", 6660, "222234992c7dc62b9b15644c8d2d65ab2f9688782856eac128330d9b0d48412c"},
		{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Dyes=Madder & Indigo;Field=Banded;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5518, "630f9a85d00848ec2d9450395ed5a87ddc17088251aba76b227adc5000634fd6"},
		{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Dyes=Night Indigo;Field=Lattice;Motif=Diamond;Border=Stripes;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Uncommon", 6760, "fb502671b36dc483bb60ff1778211be257daae6c2bac660b0e65510033fffc7f"},
		{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Dyes=Walnut & Bone;Field=Ladder;Motif=Hooked;Border=Stripes;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Uncommon", 6252, "86c545542422456c88ef7ecd168c628937b25e0d8020a700e2bbc341fbfd7df0"},
		{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Dyes=Walnut & Bone;Field=Medallion;Motif=Diamond;Border=Running Diamonds;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5572, "98dae5528311f3047395e45e6f0d8dffbdb1914cb4cdeea36b5042aceacd7552"},
		{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Dyes=Saffron;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 6828, "b323cea638726fed7af10a69ca88ed66a59183efd736337d4116239b37d2a75f"},
		{"SampleSeed(11) Banded flaw", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Dyes=Saffron;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Uncommon", 5323, "9c3a77546ee8dc6d529d8e435169148428f91b5044b1711ff196f1209d422d73"},
		{"SampleSeed(21) Lattice flaw", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", "Dyes=Night Indigo;Field=Lattice;Motif=Comb;Border=Stripes;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Rare", 6864, "728520eacbe902829547e839b7e8a9ecc532eacc4e4fa60b96bf53c824377e29"},
		{"SampleSeed(38) Medallion flaw", "14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "", "Dyes=Walnut & Bone;Field=Medallion;Motif=Hooked;Border=Sawtooth;Abrash=None;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Uncommon", 5731, "32ed65707354ab0504e1cb93d8ca7b9a19024777bb1111997ef33629e0e93ee4"},
		{"SampleSeed(2341) largest", "af91047b67181c81a0656517e3f703f6eb363e6368ef5af21f52d14d1430f566", "", "Dyes=Madder & Indigo;Field=Lattice;Motif=Hooked;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 8514, "64876e20410272967001f3042457aef6da5ce3da3ce7579ab2e3cd71fceddf00"},
		{"empty seed", "", "", "Dyes=Walnut & Bone;Field=Banded;Motif=Hooked;Border=Sawtooth;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5878, "12218ec84cfa05d60a1427531ac8f71fc6cefbe060d94e03af4556f97d9d9d63"},
		{"non-hex seed", "çü|kilim", "", "Dyes=Madder & Indigo;Field=Lattice;Motif=Hooked;Border=Running Diamonds;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5887, "bf805a15a24a4b5c362c7dfcc6fada5ad3d152c31607162608c0b9fa130c4d5b"},
		{"prototype seed 0", "4a10954a4ae2abeea8fbb66db93d4500e69db7953ec9e47efc077c7c5b226b84", "", "Dyes=Undyed;Field=Medallion;Motif=Star;Border=Double;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Bound;Rarity=Legendary", 6003, "5cee6c0f11dc000843a08ee8271e94da66e51473c30c6cdc05c29887d11d65c3"},
		{"coarse sinopia earth", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"dyes":"Sinopia Earth","field":"Seeded","loom":"Coarse","abrash":true}`, "Dyes=Sinopia Earth;Field=Banded;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 3680, "4efb73d4d9b805d3e60ab05b0e36c4e15b021d1724a134acb7ddcfca7a187739"},
		{"lattice no abrash", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", `{"dyes":"Seeded","field":"Lattice","loom":"Fine","abrash":false}`, "Dyes=Madder & Indigo;Field=Lattice;Motif=Diamond;Border=Sawtooth;Abrash=None;Symmetry=Mirrored;Fringe=Knotted;Rarity=Common", 7230, "975ddf91be7610867c501b9d97ba6301cca50b8b57b646a3860c2bc9e750130e"},
		{"ladder night indigo coarse", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", `{"dyes":"Night Indigo","field":"Ladder","loom":"Coarse","abrash":true}`, "Dyes=Night Indigo;Field=Ladder;Motif=Hooked;Border=Stripes;Abrash=Faint;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 4687, "978e51f784c4db78314a748716b97886c7b17d0b47a40488e55f673a357083c5"},
		{"banded undyed", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", `{"dyes":"Undyed","field":"Banded","loom":"Fine","abrash":true}`, "Dyes=Undyed;Field=Banded;Motif=Diamond;Border=Running Diamonds;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Common", 5156, "924a0820ceae4ba6755ba0510e813b46ccdd4ab3e85c5b50b4e5b993c178b507"},
		{"coarse lattice flaw", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", `{"dyes":"Seeded","field":"Seeded","loom":"Coarse","abrash":true}`, "Dyes=Night Indigo;Field=Lattice;Motif=Comb;Border=Stripes;Abrash=Faint;Symmetry=Weaver's Flaw;Fringe=Loose;Rarity=Rare", 4488, "e6a3ce31947236cb7c0ab58542559428426076a52bb3bf4b9fdbe0be8c0394d4"},
		{"triple madder", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", `{"dyes":"Madder & Indigo","field":"Triple","loom":"Fine","abrash":false}`, "Dyes=Madder & Indigo;Field=Triple;Motif=Eye;Border=Open Field;Abrash=None;Symmetry=Mirrored;Fringe=Loose;Rarity=Rare", 5101, "7b5fcd2fde5a2d2241aab120bcf42138a999617f4df7f97d51dde5756f594984"},
}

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

// Python // and % (floor) on the values the lattice produces.
func TestFloorHelpers(t *testing.T) {
	cases := [][4]int{{-7, 3, -3, 2}, {7, 3, 2, 1}, {-6, 3, -2, 0}, {0, 5, 0, 0}, {-1, 10, -1, 9}, {-14, 14, -1, 0}, {-15, 14, -2, 13}}
	for _, c := range cases {
		uassert.Equal(t, c[2], floorDiv(c[0], c[1]))
		uassert.Equal(t, c[3], floorMod(c[0], c[1]))
	}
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
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.True(t, len(m.ParamsSchema) <= engine.MaxParamsSchema)
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{
		"",
		DefaultParams,
		`{"dyes":"Sinopia Earth","field":"Ladder","loom":"Coarse","abrash":false}`,
		`{"dyes":"Madder & Indigo","field":"Seeded","loom":"Fine","abrash":true}`,
		`{"dyes":"Seeded","field":"Banded","loom":"Coarse","abrash":true}`,
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"dyes":"Seeded"}`,
		DefaultParams + " ",
		" " + DefaultParams,
		`{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":true,"x":1}`,
		`{"dyes": "Seeded","field":"Seeded","loom":"Fine","abrash":true}`,
		`{"field":"Seeded","dyes":"Seeded","loom":"Fine","abrash":true}`,
		`{"dyes":"seeded","field":"Seeded","loom":"Fine","abrash":true}`,
		`{"dyes":"Indigo","field":"Seeded","loom":"Fine","abrash":true}`,
		`{"dyes":"Seeded","field":"Circle","loom":"Fine","abrash":true}`,
		`{"dyes":"Seeded","field":"Seeded","loom":"Medium","abrash":true}`,
		`{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":1}`,
		`{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":"true"}`,
		`{"dyes":"Seeded","field":"Seeded","loom":"Fine"}`,
		`{"dyes":"Madder \u0026 Indigo","field":"Seeded","loom":"Fine","abrash":true}`, // escaped JSON is not canonical
		`{"dyes":"Seeded","field":"Seeded","loom":"Fine","abrash":true}}`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "kilim: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "kilim: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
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

// Fixed traits follow params and score nothing; the rest of the stream is
// untouched, so the seeded traits are the same as under "".
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"dyes":"Sinopia Earth","field":"Lattice","loom":"Coarse","abrash":false}`)
	uassert.NoError(t, err)
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Sinopia Earth", got.Dyes)
		uassert.Equal(t, "Lattice", got.Field)
		uassert.Equal(t, "None", got.Abrash)
		uassert.Equal(t, base.Motif+base.Border+base.Symmetry+base.Fringe, got.Motif+got.Border+got.Symmetry+got.Fringe)
		uassert.True(t, got.Score <= base.Score)
	}
}

func TestVisibleLayersMatchTraits(t *testing.T) {
	coarse, _ := ParseParams(`{"dyes":"Seeded","field":"Seeded","loom":"Coarse","abrash":true}`)
	for i := 0; i < 40; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed, Defaults())
		art := SVG(seed, Defaults())
		uassert.Equal(t, tr.Fringe == "Knotted", strings.Contains(art, `rx="5"`), "knots "+seed)
		uassert.Equal(t, tr.Fringe == "Bound", strings.Contains(art, `stroke-width="12"`), "bound "+seed)
		uassert.True(t, strings.Contains(art, `viewBox="0 0 800 1260"`))
		uassert.True(t, strings.Contains(SVG(seed, coarse), `viewBox="0 0 762 1226"`))
	}
}

// The platform allowlist (engine.CheckSVG -> safe.AssertSVG) over 300
// default seeds plus every field x loom with 5 seeds each.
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
	for _, f := range []string{"Medallion", "Triple", "Lattice", "Banded", "Ladder"} {
		for _, loom := range []string{"Fine", "Coarse"} {
			for i := 0; i < 5; i++ {
				check(engine.SampleSeed(1000+i), `{"dyes":"Seeded","field":"`+f+`","loom":"`+loom+`","abrash":true}`)
			}
		}
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d p99 %d max %d", n, sizes[0], sizes[n/2], sizes[n*99/100], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 9000, "max "+strconv.Itoa(sizes[n-1]))
	uassert.True(t, sizes[n/2] <= 7000, "median "+strconv.Itoa(sizes[n/2]))
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Over 1000 sample seeds: every table entry is drawn and the tiers land
// near the documented split (10,000-seed simulation: 23.8 / 47.9 / 23.0 /
// 4.7 / 0.6 %).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	tiers := map[string]int{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{tr.Dyes, tr.Field, tr.Motif, tr.Border, tr.Abrash, tr.Symmetry, tr.Fringe} {
			counts[v]++
		}
		tiers[tr.Rarity]++
	}
	for _, table := range [][]option{dyeOpts, fieldOpts, motifOpts, borderOpts, abrashOpts, symmetryOpts, fringeOpts} {
		for _, o := range table {
			uassert.True(t, counts[o.name] > 0, "never drawn: "+o.name)
		}
	}
	t.Logf("tiers over 1000 seeds: Common %d Uncommon %d Rare %d Legendary %d Mythic %d",
		tiers["Common"], tiers["Uncommon"], tiers["Rare"], tiers["Legendary"], tiers["Mythic"])
	uassert.True(t, tiers["Common"] >= 180 && tiers["Common"] <= 300)
	uassert.True(t, tiers["Uncommon"] >= 400 && tiers["Uncommon"] <= 560)
	uassert.True(t, tiers["Rare"] >= 180 && tiers["Rare"] <= 290)
	uassert.True(t, tiers["Legendary"] >= 20 && tiers["Legendary"] <= 80)
	uassert.True(t, tiers["Mythic"] >= 1 && tiers["Mythic"] <= 15)
}

// gen1-style uniqueness at a 512-token drop: few shared trait sets.
func TestCollisions(t *testing.T) {
	seen := map[string]int{}
	for i := 0; i < 512; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		seen[tr.Dyes+tr.Field+tr.Motif+tr.Border+tr.Abrash+tr.Symmetry+tr.Fringe]++
	}
	dupes := 0
	for _, n := range seen {
		if n > 1 {
			dupes += n - 1
		}
	}
	t.Logf("shared trait sets in 512: %d", dupes)
	uassert.True(t, dupes <= 30, "shared trait sets: "+strconv.Itoa(dupes))
}
