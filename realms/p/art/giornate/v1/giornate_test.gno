package giornate

import (
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

// Golden vectors: seed | params | len(SVG) | sha256(SVG) | traits. They pin
// the RNG, tables, draw order and every byte of the drawing, and the same
// list is asserted by the TypeScript twin (frontend giornate.test.ts). Run
// with -v to print the computed lines when regenerating.
var golden = []struct {
	seed, params string
	size         int
	sha, traits  string
}{
		{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", 7861, "44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e", "Pigments=Terra Verde;Giornate=Countless;Completion=Advanced;Motif=Annunciation;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=None;Rarity=Rare"},
		{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", 6727, "5755cb33357ef17b5160d8ed6bcad232193ea065c2951c2552401cca037f786c", "Pigments=Terra Verde;Giornate=Few;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"},
		{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", 5818, "ac3a1aaf345e3339a1642fc21f4a9a4f701b0dd46d505567a7393e880e0efc51", "Pigments=Verdaccio;Giornate=Many;Completion=Nearly Done;Motif=Mandorla;Hatch=Cross;Construction=Axes;Gilding=Leaf Halos;Craquelure=None;Rarity=Legendary"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", 8077, "e0be1eebefdf82ebcc93f64bad66f4cb960d5218cac570fe58ae285790e0de43", "Pigments=Terra Verde;Giornate=Many;Completion=Half Wall;Motif=Procession;Hatch=Parallel;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"},
		{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", 5279, "25b47461d87f3861bcf53284995732cb9f64d2bf5d9ca92bdde0b5e31a114846", "Pigments=Umber;Giornate=Several;Completion=Half Wall;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"},
		{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", 5999, "aaf1b0ffa8a06ef427893ed3ebc89ff643147f385ede8d26ce14dbeb52b64738", "Pigments=Cinnabar;Giornate=Many;Completion=Advanced;Motif=Stair;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Uncommon"},
		{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", 6469, "19b81fcb8e0c0c799c6de01bd8e9f5b369406c6167db26fe1707a48f27342fb2", "Pigments=Cinnabar;Giornate=Few;Completion=Fresh Start;Motif=Tondi;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Heavy;Rarity=Rare"},
		{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", 11727, "af006ac99bfab86f94d5c6bdd4da1c055a0a239ea29e6320ffe5dc5462f30bf5", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Advanced;Motif=Procession;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"},
		{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", 7111, "528f00b85921fa57befda538f3b3892752e918608cf00dfae4558cc630774387", "Pigments=Lapis & Ochre;Giornate=Countless;Completion=Advanced;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Heavy;Rarity=Rare"},
		{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", 3058, "58021a698d4a125e36693690ab3a643bfb8043b34364583a518b02b4569644d1", "Pigments=Cinnabar;Giornate=Several;Completion=Finished;Motif=Annunciation;Hatch=None;Construction=None;Gilding=None;Craquelure=None;Rarity=Rare"},
		{"94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", 5042, "c0b7db24216d09b531027d68347a10d1eeec1efcab5674913a77b05367204ef3", "Pigments=Lapis & Ochre;Giornate=Few;Completion=Advanced;Motif=Tondi;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=Light;Rarity=Common"},
		{"02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", 9995, "c80e000f4c66ffa88048f432658402551bfe835133de92d15570916933bd4231", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Half Wall;Motif=Procession;Hatch=Cross;Construction=Compass Arcs;Gilding=None;Craquelure=None;Rarity=Uncommon"},
		{"0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", 6361, "459b67165efe001eab2e4d1cd9f77f31579540f5bbbcc8ee5a8024df93a4643b", "Pigments=Umber;Giornate=Many;Completion=Fresh Start;Motif=Arcade;Hatch=Cross;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Uncommon"},
		{"", "", 9734, "b68a1c129a9d61964360de83c899bbffa1647e0f6e1406c7edd52e1e8dd76294", "Pigments=Cinnabar;Giornate=Many;Completion=Advanced;Motif=Procession;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=None;Rarity=Common"},
		{"çü", "", 6439, "f12c5f2c67a54f6b864660af378349670dba1beec339eb833c7c72b0e64b3b5f", "Pigments=Lapis & Ochre;Giornate=Several;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Compass Arcs;Gilding=Leaf Halos;Craquelure=Light;Rarity=Uncommon"},
		{"abc", "", 5773, "27d612b9604d9742970897a27954f9c520746b7ab2a7a04de87fccf8b40d8755", "Pigments=Terra Verde;Giornate=Several;Completion=Half Wall;Motif=Tondi;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"},
		{"ba9d07067dd0a0409d8a26647f7f97c1a21b2ed9fae00b40714ad012b49d0af3", "", 14663, "d0e7faa615a7cf853a2a09be6d98384c889ce33c8e6255e2385928bd16d5ac03", "Pigments=Lapis & Ochre;Giornate=Countless;Completion=Half Wall;Motif=Procession;Hatch=Cross;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"},
		{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"palette\":\"Seeded\",\"stage\":\"Seeded\",\"patches\":\"Seeded\",\"grain\":true}", 6727, "5755cb33357ef17b5160d8ed6bcad232193ea065c2951c2552401cca037f786c", "Pigments=Terra Verde;Giornate=Few;Completion=Half Wall;Motif=Tondi;Hatch=Parallel;Construction=Axes;Gilding=Leaf Halos;Craquelure=Heavy;Rarity=Rare"},
		{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "{\"palette\":\"Giotto Blue\",\"stage\":\"Finished\",\"patches\":\"Countless\",\"grain\":false}", 3092, "8cf3be3a4eed964a82bc6868bb5a6c6eb40a06d44457c208fc7b7a9014993ed8", "Pigments=Giotto Blue;Giornate=Countless;Completion=Finished;Motif=Mandorla;Hatch=None;Construction=None;Gilding=Leaf Halos;Craquelure=None;Rarity=Uncommon"},
		{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"palette\":\"Seeded\",\"stage\":\"Pure Sinopia\",\"patches\":\"Few\",\"grain\":true}", 4297, "e23b035ea46850d8849f79d15d980040af0d067539e4f4a2e545b3f2e14f71a7", "Pigments=Unpainted;Giornate=Few;Completion=Pure Sinopia;Motif=Procession;Hatch=Parallel;Construction=Axes;Gilding=None;Craquelure=None;Rarity=Common"},
		{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "{\"palette\":\"Lapis & Ochre\",\"stage\":\"Fresh Start\",\"patches\":\"Many\",\"grain\":false}", 5462, "8d73b853f5ae11f4d07712633d9d85865081287f590c53a219e748ef2d2331af", "Pigments=Lapis & Ochre;Giornate=Many;Completion=Fresh Start;Motif=Stair;Hatch=Parallel;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Common"},
		{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"palette\":\"Verdaccio\",\"stage\":\"Seeded\",\"patches\":\"Seeded\",\"grain\":true}", 5999, "f56d2bcc9e7774a222cfd069f6b5865475bf81afba3f33ca21ff14c32d2fdd36", "Pigments=Verdaccio;Giornate=Many;Completion=Advanced;Motif=Stair;Hatch=Cross;Construction=Squaring Grid;Gilding=None;Craquelure=Light;Rarity=Uncommon"},
		{"14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "{\"palette\":\"Cinnabar\",\"stage\":\"Nearly Done\",\"patches\":\"Countless\",\"grain\":true}", 14480, "75d5d76cdb6d2e0c4736f8b9ab41ef00225d8cebfe700f082cb00204838a6b37", "Pigments=Cinnabar;Giornate=Countless;Completion=Nearly Done;Motif=Procession;Hatch=Parallel;Construction=Compass Arcs;Gilding=None;Craquelure=Heavy;Rarity=Uncommon"},
}

func traitLine(ts []engine.Trait) string {
	parts := make([]string, len(ts))
	for i, t := range ts {
		parts[i] = t.Type + "=" + t.Value
	}
	return strings.Join(parts, ";")
}

func input(seed, params string) engine.Input {
	in := engine.SampleInput()
	in.Seed, in.Params = seed, params
	return in
}

func TestGoldenVectors(t *testing.T) {
	for _, g := range golden {
		svg := Render(input(g.seed, g.params))
		sum := sha256.Sum256([]byte(svg))
		got := hex.EncodeToString(sum[:])
		tl := traitLine(Traits(input(g.seed, g.params)))
		t.Logf("%q, %q, %d, %q, %q", g.seed, g.params, len(svg), got, tl)
		uassert.Equal(t, g.size, len(svg), "size "+g.seed+" "+g.params)
		uassert.Equal(t, g.sha, got, "sha "+g.seed+" "+g.params)
		uassert.Equal(t, g.traits, tl, "traits "+g.seed+" "+g.params)
	}
	// the fingerprint sample is the first vector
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
	uassert.NoError(t, engine.Conformance(authored{}, 30))
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
}

func canon(palette, stage, patches string, grain bool) string {
	return `{"palette":"` + palette + `","stage":"` + stage + `","patches":"` + patches + `","grain":` + strconv.FormatBool(grain) + `}`
}

func TestValidateParams(t *testing.T) {
	uassert.NoError(t, ValidateParams(""))
	// every enum value of every property, as Studio encodes it
	for _, p := range append([]string{"Seeded"}, pigmentNames()...) {
		uassert.NoError(t, ValidateParams(canon(p, "Seeded", "Seeded", true)), p)
	}
	for _, s := range append([]string{"Seeded"}, stageNames()...) {
		uassert.NoError(t, ValidateParams(canon("Seeded", s, "Seeded", false)), s)
	}
	for _, g := range append([]string{"Seeded"}, bucketNames()...) {
		uassert.NoError(t, ValidateParams(canon("Seeded", "Seeded", g, true)), g)
	}
	// the schema offers exactly these values
	m := Manifest()
	for _, n := range append(append(pigmentNames(), stageNames()...), bucketNames()...) {
		uassert.True(t, strings.Contains(m.ParamsSchema, `"`+n+`"`), "schema misses "+n)
	}
	bad := []string{
		"{}", " ", "null", "x",
		`{"palette":"Seeded"}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded"}`,
		`{"stage":"Seeded","palette":"Seeded","patches":"Seeded","grain":true}`,
		`{"palette": "Seeded","stage":"Seeded","patches":"Seeded","grain":true}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":true} `,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":"true"}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":1}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":true,"x":1}`,
		`{"palette":"seeded","stage":"Seeded","patches":"Seeded","grain":true}`,
		`{"palette":"Unpainted","stage":"Seeded","patches":"Seeded","grain":true}`,
		`{"palette":"Lapis ` + "\\" + `u0026 Ochre","stage":"Seeded","patches":"Seeded","grain":true}`, // JSON escape, never canonical
		`{"palette":"Seeded","stage":"Done","patches":"Seeded","grain":true}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"None","grain":true}`,
		`{"palette":"Seeded","stage":"Seeded","patches":"Seeded","grain":true}{}`,
	}
	for _, b := range bad {
		uassert.Error(t, ValidateParams(b), b)
	}
	uassert.True(t, strings.HasPrefix(panicMsg(func() { Render(input(golden[1].seed, "{}")) }), "giornate params:"))
}

// Studio's default form values encode to the canonical JSON; it must mean
// exactly the showcase look of "".
func TestDefaultJSONEqualsEmpty(t *testing.T) {
	def := canon("Seeded", "Seeded", "Seeded", true)
	for i := 1; i <= 10; i++ {
		seed := engine.SampleSeed(i)
		uassert.Equal(t, SVG(seed), SVGWith(seed, def))
		uassert.Equal(t, traitLine(Traits(input(seed, ""))), traitLine(Traits(input(seed, def))))
	}
}

func panicMsg(f func()) (msg string) {
	defer func() {
		if r := recover(); r != nil {
			msg = "panic"
			if e, ok := r.(error); ok {
				msg = e.Error()
			}
		}
	}()
	f()
	return ""
}

func percentile(sorted []int, p int) int { return sorted[(len(sorted)-1)*p/100] }

// Every output passes the platform's SVG allowlist (the real p/safe/v1
// checker core runs), over 300 default seeds plus every params extreme.
func TestAllowlistAndSizes(t *testing.T) {
	m := Manifest()
	var sizes []int
	for i := 0; i < 300; i++ {
		svg := SVG(engine.SampleSeed(i))
		uassert.NoError(t, engine.CheckSVG(m, svg), "seed "+strconv.Itoa(i))
		sizes = append(sizes, len(svg))
	}
	sort.Ints(sizes)
	t.Logf("default params, 300 seeds: min %d / median %d / p99 %d / max %d bytes",
		sizes[0], percentile(sizes, 50), percentile(sizes, 99), sizes[len(sizes)-1])
	uassert.True(t, sizes[len(sizes)-1] < 32768, "max over 32 KB")
	uassert.True(t, percentile(sizes, 99) <= 20480, "p99 over 20 KB")

	sets := []string{
		canon("Giotto Blue", "Finished", "Countless", false),
		canon("Seeded", "Pure Sinopia", "Countless", true),
		canon("Pompeian", "Half Wall", "Countless", true),
		canon("Seeded", "Nearly Done", "Countless", true),
		canon("Umber", "Fresh Start", "Few", false),
	}
	for _, ps := range sets {
		hi := 0
		for i := 0; i < 30; i++ {
			svg := SVGWith(engine.SampleSeed(i), ps)
			uassert.NoError(t, engine.CheckSVG(m, svg), ps+" seed "+strconv.Itoa(i))
			if len(svg) > hi {
				hi = len(svg)
			}
		}
		t.Logf("%s: max %d bytes over 30 seeds", ps, hi)
	}
}

// Trait distribution and rarity tiers over 1,000 seeds (default params).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	for i := 0; i < 1000; i++ {
		ts := Traits(input(engine.SampleSeed(i), ""))
		for _, tr := range ts {
			counts[tr.Type+"="+tr.Value]++
		}
	}
	for _, p := range pigmentNames() {
		uassert.True(t, counts["Pigments="+p] > 0, "never drawn: "+p)
	}
	for _, s := range stageNames() {
		uassert.True(t, counts["Completion="+s] > 0, "never drawn: "+s)
	}
	for _, g := range bucketNames() {
		uassert.True(t, counts["Giornate="+g] > 0, "never drawn: "+g)
	}
	for _, tables := range [][]option{motifs, hatches, constructions, gildings, craquelures} {
		for _, o := range tables {
			found := false
			for k := range counts {
				if strings.HasSuffix(k, "="+o.name) {
					found = true
				}
			}
			uassert.True(t, found, "never drawn: "+o.name)
		}
	}
	// hidden traits: Pure Sinopia shows no pigment/gold, Finished no underdrawing
	uassert.Equal(t, counts["Completion=Pure Sinopia"], counts["Pigments=Unpainted"])
	uassert.Equal(t, counts["Completion=Finished"], counts["Hatch=None"])
	uassert.Equal(t, counts["Completion=Finished"], counts["Construction=None"])

	tiers := []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"}
	line := ""
	for _, tier := range tiers {
		line += tier + " " + strconv.Itoa(counts["Rarity="+tier]) + " "
	}
	t.Logf("rarity over 1000 seeds: %s", line)
	uassert.True(t, counts["Rarity=Mythic"] >= 2 && counts["Rarity=Mythic"] <= 30, "mythic")
	uassert.True(t, counts["Rarity=Legendary"] >= 30 && counts["Rarity=Legendary"] <= 130, "legendary")
	uassert.True(t, counts["Rarity=Common"] >= 150 && counts["Rarity=Common"] <= 320, "common")
	uassert.True(t, counts["Rarity=Uncommon"] >= 330, "uncommon")
}

// A trait fixed by params is not rare inside its collection: it scores 0.
func TestParamsFixedTraitsDoNotScore(t *testing.T) {
	ps := canon("Giotto Blue", "Finished", "Countless", true)
	for i := 0; i < 50; i++ {
		seed := engine.SampleSeed(i)
		free := TraitsOf(seed)
		fixed := TraitsWith(seed, ps)
		uassert.Equal(t, "Giotto Blue", fixed.Pigments)
		uassert.Equal(t, "Finished", fixed.Completion)
		uassert.Equal(t, "Countless", fixed.Giornate)
		uassert.Equal(t, free.Motif, fixed.Motif) // the seed's other draws never move
		uassert.Equal(t, free.Craquelure, fixed.Craquelure)
		want := motifs[fixed.motif].score + craquelures[fixed.craq].score + gildings[fixed.gild].score
		uassert.Equal(t, want, fixed.Score)
	}
}

// Metadata and artwork derive from one struct: visible layers must match.
func TestVisibleLayersMatchArt(t *testing.T) {
	lo := map[string]int{"Few": 5, "Several": 9, "Many": 15, "Countless": 22}
	hi := map[string]int{"Few": 8, "Several": 14, "Many": 21, "Countless": 30}
	for i := 0; i < 120; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed)
		art := SVG(seed)
		fresco := strings.Contains(art, `stroke-width="3" stroke-opacity=".35"/>`)
		sinopia := strings.Contains(art, `<pattern id="h"`)
		uassert.Equal(t, tr.Completion != "Pure Sinopia", fresco, "fresco "+seed)
		uassert.Equal(t, tr.Completion != "Finished", sinopia, "sinopia "+seed)
		uassert.Equal(t, tr.Gilding == "Gold Ground", strings.Contains(art, `<rect width="1000" height="1250" fill="#c9a24a"/>`), "gold "+seed)
		uassert.Equal(t, tr.Gilding != "None", strings.Contains(art, `stroke="#8a6a24"`), "gilding "+seed)
		uassert.Equal(t, tr.Craquelure != "None", strings.Contains(art, `stroke-width="1.6"`), "cracks "+seed)
		uassert.Equal(t, tr.Construction == "Compass Arcs", strings.Contains(art, `<g fill="none" stroke=`), "arcs "+seed)
		uassert.Equal(t, tr.Hatch == "Stipple", strings.Contains(art, `r="2.2"`), "stipple "+seed)
		e := strings.Index(art, `stroke-width="2.5" opacity=".35" stroke-linejoin`)
		s := strings.LastIndex(art[:e], `<path d="`)
		n := strings.Count(art[s:e], "Z")
		uassert.True(t, n >= lo[tr.Giornate] && n <= hi[tr.Giornate], "patches "+strconv.Itoa(n)+" "+tr.Giornate)
	}
}
