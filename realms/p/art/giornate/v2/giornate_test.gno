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
// list is asserted by the TypeScript twin (frontend giornatev2.test.ts).
// Rows: the fingerprint sample, SampleSeed(1..20), the edge seeds "", "çü",
// "abc", 64×"0", 64×"f", the largest default render over 50,000 sample seeds
// (SampleSeed(41700)), then 8 params sets (the last = the largest params
// render found). Run with -v to print the computed lines when regenerating.
var golden = []struct {
	seed, params string
	size         int
	sha, traits  string
}{
	{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", 5433, "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1", "Scene=Landscape;Pigments=Terra Verde;Sky=Starry Vault;Completion=Finished;Giornate=Many;Drawing=Covered;Condition=Intact;Rarity=Rare"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", 11898, "628fcfa0c777ddbe3a4b4061c24c4d6cf251ae5ba0ead561c26f8a63dab908e1", "Scene=Procession;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", 10298, "25d6bc4abcfaaa944bba9552b3c8fecd3433fcca1e0c74eacad2bd78ec7b77a6", "Scene=Annunciation;Pigments=Rose Madder;Sky=Gold Ground;Completion=Nearly Done;Giornate=Many;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Legendary"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", 7323, "20a7e860d919267e20c6ca641d086611d9ccd6170e876ed9414ba66633e5ed71", "Scene=Lone Figure;Pigments=Lapis & Ochre;Sky=Clear Sky;Completion=Fresh Start;Giornate=Several;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", 13792, "174e78bd426e1b48ca65284e568734156fd936042695123930c2220bd4b18415", "Scene=Encounter;Pigments=Rose Madder;Sky=Clear Sky;Completion=Advanced;Giornate=Several;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", 6987, "cb35be12e6d1601463da733192572976ac5f8841e3dfa243c0565b1466033295", "Scene=Landscape;Pigments=Cinnabar;Sky=Starry Vault;Completion=Advanced;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", 10822, "e1b36a987afbc7505666004abfd179b12c90f97e1db636b80183d32a6289e4c0", "Scene=Procession;Pigments=Cinnabar;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"},
	{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", 7738, "09e514c9c4269e56a783cbc8f3e762c031031b36a82dba81396ee6348d7ead52", "Scene=Lone Figure;Pigments=Lapis & Ochre;Sky=Starry Vault;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Uncommon"},
	{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", 6276, "8d298badd2f25aa6fd5e91c73db52fcc3327fd137ac5e72e693a7953e22a58fe", "Scene=Landscape;Pigments=Lapis & Ochre;Sky=Starry Vault;Completion=Nearly Done;Giornate=Few;Drawing=Spolvero;Condition=Intact;Rarity=Legendary"},
	{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", 10691, "4e19e1eda0acaf1d8abd4b68a9e87190532e42e22c313791217d33676fc0ff2c", "Scene=Encounter;Pigments=Cinnabar;Sky=Gold Ground;Completion=Finished;Giornate=Several;Drawing=Covered;Condition=Intact;Rarity=Uncommon"},
	{"94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", 13554, "07a37c9dee3bb4f75ea157183e1c671ce1539c1fff58665de8279dfaac5476cb", "Scene=Procession;Pigments=Lapis & Ochre;Sky=Starry Vault;Completion=Half Wall;Giornate=Many;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"},
	{"02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", 7570, "d9c910ec7f115145769ab8db2cf52e073e42b69498ae84f4c5285c5e842e0a38", "Scene=Lone Figure;Pigments=Lapis & Ochre;Sky=Clear Sky;Completion=Fresh Start;Giornate=Many;Drawing=Pentimento;Condition=Craquelure;Rarity=Rare"},
	{"0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", 10088, "cb80121c288f9529c7f57f60bea231972fe4d7ba418359a65b533967c3187ba3", "Scene=Annunciation;Pigments=Umber;Sky=Clear Sky;Completion=Half Wall;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", 12141, "f2b3a65b6c0874d7c27ba518abfc4adc88efa60989c4a082921881c59e7a64ba", "Scene=Encounter;Pigments=Terra Verde;Sky=Gold Ground;Completion=Advanced;Giornate=Countless;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", 7670, "9d29c085f6f810ce2fe1510b0fc9af77717f22158259b5c8565c4b2285f4487b", "Scene=Lone Figure;Pigments=Terra Verde;Sky=Starry Vault;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Rare"},
	{"1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", 16640, "6f5d42ff794d0a963105597a18798d16240b7e155505d23407d6e82f1a31d8a7", "Scene=Gathering;Pigments=Cinnabar;Sky=Gold Ground;Completion=Fresh Start;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Uncommon"},
	{"c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", 7185, "241f9f2e0587b82ef59c331ec426e017fa79bb8d84449b39c79f110624edceae", "Scene=Landscape;Pigments=Verdaccio;Sky=Starry Vault;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Rare"},
	{"33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879", "", 13497, "2c978278417c248e01e3c2a0b9e328ab864e0bb748f186596b8ff713347750c4", "Scene=Encounter;Pigments=Umber;Sky=Gold Ground;Completion=Nearly Done;Giornate=Several;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"8c0ab932c489309f4dc7a593a940efa721f93f9e4fcef6fcd2fa78b3af779985", "", 13573, "47f9dee275927f9681bd257af4e2a23faa8ac4daa9068981995d46662c684657", "Scene=Encounter;Pigments=Terra Verde;Sky=Clear Sky;Completion=Advanced;Giornate=Many;Drawing=Spolvero;Condition=Intact;Rarity=Common"},
	{"ba0898c003011625a8692aef284da3f819c56eb7e61bee27f3db9e52559f0dba", "", 10036, "7c923ef75e1721b1c6ce61bf6bab9bc09e4e9dc841828c34594935641d4ecbe9", "Scene=Annunciation;Pigments=Verdaccio;Sky=Clear Sky;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Rare"},
	{"424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", "", 8013, "746ad91430001537cf9768b7b6d1da8a370655d577083a1eda9b03df56d5d0e8", "Scene=Encounter;Pigments=Unpainted;Sky=Clear Sky;Completion=Pure Sinopia;Giornate=None;Drawing=Spolvero;Condition=Craquelure;Rarity=Rare"},
	{"", "", 10222, "eaeab2650421e010e81242b8076c7daf6949d0e120c7c70d98a63dc205db4f64", "Scene=Annunciation;Pigments=Cinnabar;Sky=Starry Vault;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Rare"},
	{"çü", "", 13584, "a87371e5998509d5b66def68af2121bd7f5dd97aefad135f391711a4812902f3", "Scene=Gathering;Pigments=Lapis & Ochre;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Pentimento;Condition=Lacunae;Rarity=Rare"},
	{"abc", "", 15858, "c687b2bff79dbf36f7ba129414821b9ecd2eacc3279dddbd3e34b5a3b4fc9fb9", "Scene=Gathering;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Many;Drawing=Spolvero;Condition=Intact;Rarity=Common"},
	{"0000000000000000000000000000000000000000000000000000000000000000", "", 12148, "d1cbc86811082f67b8bcd3f9f7d1d7235410680a967128ccae9958f838220e1c", "Scene=Gathering;Pigments=Lapis & Ochre;Sky=Clear Sky;Completion=Advanced;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"},
	{"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", "", 7998, "93e09201cbaaa4cfc2f063ab5932aca49bd207416bffdf225e7e4278c690db86", "Scene=Encounter;Pigments=Unpainted;Sky=Starry Vault;Completion=Pure Sinopia;Giornate=None;Drawing=Sinopia Line;Condition=Intact;Rarity=Uncommon"},
	{"580fc5a84fe5eaf19502059c3aa994bfa3427bc7a3a6a01af48a62c40641d89b", "", 19382, "9fed357a3c0a32abbf748a46219253ac146e66d8966800b738926c34e7288aba", "Scene=Gathering;Pigments=Rose Madder;Sky=Starry Vault;Completion=Advanced;Giornate=Countless;Drawing=Sinopia Line;Condition=Ruined;Rarity=Rare"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "{\"palette\":\"Seeded\",\"scene\":\"Seeded\",\"sky\":\"Seeded\",\"stage\":\"Seeded\"}", 11898, "628fcfa0c777ddbe3a4b4061c24c4d6cf251ae5ba0ead561c26f8a63dab908e1", "Scene=Procession;Pigments=Terra Verde;Sky=Clear Sky;Completion=Half Wall;Giornate=Several;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "{\"palette\":\"Verdaccio\",\"scene\":\"Annunciation\",\"sky\":\"Gold Ground\",\"stage\":\"Pure Sinopia\"}", 6418, "6a8d7102b5f05692ab332e8c282f7daafdee63b7af7dd43bb406e3a525a17fae", "Scene=Annunciation;Pigments=Unpainted;Sky=Gold Ground;Completion=Pure Sinopia;Giornate=None;Drawing=Sinopia Line;Condition=Lacunae;Rarity=Common"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "{\"palette\":\"Seeded\",\"scene\":\"Landscape\",\"sky\":\"Starry Vault\",\"stage\":\"Finished\"}", 5168, "9bfb5e8098a4a24502290bf7066e1dd706da268f52fd48ff59d9f8e3a1bf36db", "Scene=Landscape;Pigments=Lapis & Ochre;Sky=Starry Vault;Completion=Finished;Giornate=Several;Drawing=Covered;Condition=Intact;Rarity=Common"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "{\"palette\":\"Pompeian\",\"scene\":\"Gathering\",\"sky\":\"Seeded\",\"stage\":\"Nearly Done\"}", 12845, "f56bb8a13e89e23a63266ebbe2e1568ab9b3fd2080589c058806ea9227a6d208", "Scene=Gathering;Pigments=Pompeian;Sky=Clear Sky;Completion=Nearly Done;Giornate=Several;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"palette\":\"Seeded\",\"scene\":\"Lone Figure\",\"sky\":\"Clear Sky\",\"stage\":\"Fresh Start\"}", 7147, "5d55078d0dad0543477760efec90a20a21622d7a77765dff1df0ef2a8c64b889", "Scene=Lone Figure;Pigments=Cinnabar;Sky=Clear Sky;Completion=Fresh Start;Giornate=Many;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"palette\":\"Umber\",\"scene\":\"Encounter\",\"sky\":\"Seeded\",\"stage\":\"Half Wall\"}", 14752, "f0edafcaea4088cb7e7a0d8f31bd16c97aa0fa30e811dff0a42d083641fd251a", "Scene=Encounter;Pigments=Umber;Sky=Clear Sky;Completion=Half Wall;Giornate=Few;Drawing=Sinopia Line;Condition=Intact;Rarity=Common"},
	{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"palette\":\"Seeded\",\"scene\":\"Procession\",\"sky\":\"Seeded\",\"stage\":\"Advanced\"}", 14136, "1c3476c1441aa04f0d0d77d65b373f22bc25f6449b6705493319f24a69e5586b", "Scene=Procession;Pigments=Lapis & Ochre;Sky=Starry Vault;Completion=Advanced;Giornate=Many;Drawing=Sinopia Line;Condition=Craquelure;Rarity=Common"},
	{"a7e96ba4f303f156d0d7b054d6b3127e8793eb950d472ab2651c8b25b5134957", "{\"palette\":\"Seeded\",\"scene\":\"Gathering\",\"sky\":\"Starry Vault\",\"stage\":\"Nearly Done\"}", 19997, "b616afef683fec7ee1cac2a03a34fa79564422fe3b9c51d94a32ea8cfcac6acd", "Scene=Gathering;Pigments=Pompeian;Sky=Starry Vault;Completion=Nearly Done;Giornate=Countless;Drawing=Sinopia Line;Condition=Ruined;Rarity=Uncommon"},
}

// The engine fingerprint core stores: sha256 of Render(SampleInput()).
const fingerprint = "d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1"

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
	uassert.Equal(t, fingerprint, golden[0].sha)
}

func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	sum := sha256.Sum256([]byte(svg))
	fp := hex.EncodeToString(sum[:])
	t.Logf("giornate v2 fingerprint %s (%d bytes)", fp, len(svg))
	uassert.Equal(t, fingerprint, fp)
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
	uassert.NoError(t, engine.ValidateManifest(authored{}.Manifest()))
	uassert.True(t, len(Manifest().TraitTypes) <= 8, "at most 8 trait types")
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
}

func canon(palette, scene, sky, stage string) string {
	return `{"palette":"` + palette + `","scene":"` + scene + `","sky":"` + sky + `","stage":"` + stage + `"}`
}

func TestValidateParams(t *testing.T) {
	uassert.NoError(t, ValidateParams(""))
	for _, p := range append([]string{"Seeded"}, pigmentNames()...) {
		uassert.NoError(t, ValidateParams(canon(p, "Seeded", "Seeded", "Seeded")), p)
	}
	for _, s := range append([]string{"Seeded"}, names(scenes)...) {
		uassert.NoError(t, ValidateParams(canon("Seeded", s, "Seeded", "Seeded")), s)
	}
	for _, s := range append([]string{"Seeded"}, names(skies)...) {
		uassert.NoError(t, ValidateParams(canon("Seeded", "Seeded", s, "Seeded")), s)
	}
	for _, s := range append([]string{"Seeded"}, names(stages)...) {
		uassert.NoError(t, ValidateParams(canon("Seeded", "Seeded", "Seeded", s)), s)
	}
	m := Manifest()
	all := append(append(append(pigmentNames(), names(scenes)...), names(skies)...), names(stages)...)
	for _, n := range all {
		uassert.True(t, strings.Contains(m.ParamsSchema, `"`+n+`"`), "schema misses "+n)
	}
	bad := []string{
		"{}", " ", "null", "x",
		`{"palette":"Seeded"}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded"}`,
		`{"scene":"Seeded","palette":"Seeded","sky":"Seeded","stage":"Seeded"}`,
		`{"palette": "Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"} `,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded","x":1}`,
		`{"palette":"seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"}`,
		`{"palette":"Unpainted","scene":"Seeded","sky":"Seeded","stage":"Seeded"}`,
		`{"palette":"Lapis ` + "\\" + `u0026 Ochre","scene":"Seeded","sky":"Seeded","stage":"Seeded"}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Covered"}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Night","stage":"Seeded"}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"}{}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":Seeded}`,
		`{"palette":"Seeded","scene":"Seeded","sky":"Seeded","stage":"Seeded"`,
	}
	for _, b := range bad {
		uassert.Error(t, ValidateParams(b), b)
	}
	uassert.True(t, strings.HasPrefix(panicMsg(func() { Render(input(golden[1].seed, "{}")) }), "giornate params:"))
}

// Studio's default form values encode to the canonical JSON; it must mean
// exactly the showcase look of "".
func TestDefaultJSONEqualsEmpty(t *testing.T) {
	def := canon("Seeded", "Seeded", "Seeded", "Seeded")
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

// Every output passes the platform's SVG allowlist (p/safe/v2 through
// engine.CheckSVG), over 300 default seeds plus params extremes.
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
	uassert.True(t, sizes[len(sizes)-1] <= 28672, "max over 28 KB")
	sets := []string{
		canon("Seeded", "Gathering", "Starry Vault", "Nearly Done"),
		canon("Verdaccio", "Annunciation", "Gold Ground", "Pure Sinopia"),
		canon("Seeded", "Landscape", "Clear Sky", "Finished"),
		canon("Pompeian", "Lone Figure", "Starry Vault", "Fresh Start"),
		canon("Seeded", "Encounter", "Gold Ground", "Half Wall"),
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
		for _, tr := range Traits(input(engine.SampleSeed(i), "")) {
			counts[tr.Type+"="+tr.Value]++
		}
	}
	for _, p := range pigmentNames() {
		uassert.True(t, counts["Pigments="+p] > 0, "never drawn: "+p)
	}
	for _, tb := range []struct {
		typ string
		t   []option
	}{{"Scene", scenes}, {"Sky", skies}, {"Completion", stages}, {"Drawing", drawings}, {"Condition", conditions}} {
		for _, o := range tb.t {
			uassert.True(t, counts[tb.typ+"="+o.name] > 0, "never drawn: "+o.name)
		}
	}
	for _, b := range buckets {
		uassert.True(t, counts["Giornate="+b.name] > 0, "never drawn: "+b.name)
	}
	// hidden traits: Pure Sinopia shows no pigment and no day-patch
	uassert.Equal(t, counts["Completion=Pure Sinopia"], counts["Pigments=Unpainted"])
	uassert.Equal(t, counts["Completion=Pure Sinopia"], counts["Giornate=None"])
	tiers := []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"}
	line := ""
	for _, tier := range tiers {
		line += tier + " " + strconv.Itoa(counts["Rarity="+tier]) + " "
	}
	t.Logf("rarity over 1000 seeds: %s", line)
	uassert.True(t, counts["Rarity=Mythic"] >= 10 && counts["Rarity=Mythic"] <= 60, "mythic")
	uassert.True(t, counts["Rarity=Legendary"] >= 60 && counts["Rarity=Legendary"] <= 160, "legendary")
	uassert.True(t, counts["Rarity=Common"] >= 170 && counts["Rarity=Common"] <= 320, "common")
	uassert.True(t, counts["Rarity=Uncommon"] >= 280, "uncommon")
}

// A trait fixed by params is not rare inside its collection: it scores 0.
func TestParamsFixedTraitsDoNotScore(t *testing.T) {
	ps := canon("Verdaccio", "Annunciation", "Gold Ground", "Half Wall")
	for i := 0; i < 50; i++ {
		seed := engine.SampleSeed(i)
		free := TraitsOf(seed)
		fixed := TraitsWith(seed, ps)
		uassert.Equal(t, "Verdaccio", fixed.Pigments)
		uassert.Equal(t, "Annunciation", fixed.Scene)
		uassert.Equal(t, "Gold Ground", fixed.Sky)
		uassert.Equal(t, "Half Wall", fixed.Completion)
		// the seed's other draws never move (Giornate/Drawing read "None"/"Covered"
		// when the seed's own stage hides them)
		uassert.Equal(t, free.gio, fixed.gio)
		uassert.Equal(t, free.draw, fixed.draw)
		uassert.Equal(t, free.Condition, fixed.Condition)
		if free.Completion != "Pure Sinopia" && free.Completion != "Finished" {
			uassert.Equal(t, free.Giornate, fixed.Giornate)
			uassert.Equal(t, free.Drawing, fixed.Drawing)
		}
		want := buckets[fixed.gio].score + drawings[fixed.draw].score + conditions[fixed.cond].score
		uassert.Equal(t, want, fixed.Score)
	}
}

// Metadata and artwork derive from one struct: what the traits say shows.
func TestVisibleLayersMatchArt(t *testing.T) {
	for i := 0; i < 120; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed)
		art := SVG(seed)
		has := func(s string) bool { return strings.Contains(art, s) }
		lacunae := tr.Condition == "Lacunae" || tr.Condition == "Ruined"
		uassert.Equal(t, tr.Completion != "Pure Sinopia", has(`<path id="dn"`), "painted "+seed)
		uassert.Equal(t, tr.Completion != "Finished" || lacunae, has(`<g id="sn">`), "sinopia "+seed)
		uassert.Equal(t, tr.Completion != "Finished" && tr.Completion != "Pure Sinopia", has(`<clipPath id="cp">`), "clip "+seed)
		uassert.Equal(t, tr.Drawing == "Spolvero", has(`stroke-dasharray="1.2 4"`), "spolvero "+seed)
		uassert.Equal(t, tr.Drawing == "Pentimento", has(`stroke-opacity=".55" stroke-width="2.4"`), "pentimento "+seed)
		uassert.Equal(t, tr.Condition == "Craquelure" || tr.Condition == "Ruined", has(`<g filter="url(#ck)">`), "cracks "+seed)
		uassert.Equal(t, lacunae, has(`fill="#9c8770"`), "lacunae "+seed)
		uassert.Equal(t, tr.Scene == "Annunciation", has(`A77 60 0 0 0 368`), "annunciation "+seed)
		uassert.Equal(t, tr.Drawing == "Covered", !has(`<g id="sn">`) && !has(`stroke-opacity=".55" stroke-width="2.4"`), "covered "+seed)
		switch tr.Sky {
		case "Starry Vault":
			uassert.True(t, has(`fill="#23386b"`) || has(`fill="url(#sm)"`), "starry "+seed)
		case "Gold Ground":
			uassert.True(t, has(`url(#au)`) || has(`fill="#b5653f"`), "gold "+seed)
		default:
			uassert.True(t, has(`url(#sk)`) || has(`q10-22 30-12`), "clear "+seed)
		}
	}
}

// The wall is always cut into exactly the drawn number of day-patches, so
// the Giornate bucket is true to the picture.
func TestPatchCounts(t *testing.T) {
	for i := 0; i < 80; i++ {
		for _, b := range buckets {
			r := newRNG(engine.SampleSeed(i) + "|patches")
			target := r.rr(b.lo, b.hi)
			uassert.Equal(t, target, len(subdivide(r, target)), b.name)
		}
	}
}
