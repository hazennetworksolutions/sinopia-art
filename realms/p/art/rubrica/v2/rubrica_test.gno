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

const canonicalDefault = `{"hand":"Any","layout":"Any","vellum":"Any","damage":true}`

// fingerprint = sha256(Render(SampleInput())), core's engine fingerprint.
const fingerprint = "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f"

func paramsOf(hand, layout, vellum string, damage bool) string {
	return `{"hand":"` + hand + `","layout":"` + layout + `","vellum":"` + vellum + `","damage":` + strconv.FormatBool(damage) + `}`
}

// Golden vectors: seed | params | TokenID | TraitString | len(SVG) | sha256(SVG).
// frontend/src/engines/rubricav2.test.ts asserts the same table against the
// TypeScript twin, so a pass on both sides means byte-identical output.
// Row 0 is engine.SampleInput() (its hash is the fingerprint), rows 1-24 are
// engine.SampleSeed(0..23) with TokenID i+1; then edge seeds and token ids,
// the largest render found (row 32) and forced params.
var goldens = []struct {
	seed, params, tid, traits string
	size                      int
	hash                      string
}{
	{"abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", ``, "0", "Hand=Angular;Layout=Glossed;Decoration=Lombards;Vellum=Purple;Marginalia=Snail;Condition=Fine;Alphabet=18 letters;Rarity=Legendary", 19736, "94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f"},
	{"b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", ``, "1", "Hand=Dotted;Layout=Glossed;Decoration=Gilded;Vellum=Calfskin;Marginalia=None;Condition=Fine;Alphabet=14 letters;Rarity=Uncommon", 17770, "87ab44f9d94cda02d4d94ee1484f41ae8f633789fcbbd7673cff0169b7f7d3e9"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", ``, "2", "Hand=Angular;Layout=Single Column;Decoration=Rubricated;Vellum=Calfskin;Marginalia=None;Condition=Torn Corner;Alphabet=15 letters;Rarity=Common", 14419, "eb740d003453facb29c10452744b783955e5c6bf362a0c423724b104651fe7ed"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", ``, "3", "Hand=Slanted;Layout=Two Columns;Decoration=Vine Border;Vellum=Rag Paper;Marginalia=None;Condition=Torn Corner;Alphabet=19 letters;Rarity=Uncommon", 18926, "c7798cf233e5a095519fd3b4c5105ce369cdd7c9e257e14ba6087cf75c7305d5"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", ``, "4", "Hand=Angular;Layout=Glossed;Decoration=Plain;Vellum=Calfskin;Marginalia=None;Condition=Fine;Alphabet=15 letters;Rarity=Common", 14326, "af1be4ab05c6d6dcc2f3c4b35e89cfc4112eed67da9dc918f25efdaed3f9ad23"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", ``, "5", "Hand=Dotted;Layout=Two Columns;Decoration=Plain;Vellum=Goatskin;Marginalia=Pointing Hand;Condition=Wormholes;Alphabet=13 letters;Rarity=Common", 18025, "b9d3ba07d0758b929c263d26857bce0824b85e123a9fdd75ff50089f6f6ce3f6"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "6", "Hand=Round;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Fine;Alphabet=13 letters;Rarity=Uncommon", 17389, "819b9f8cc8119076aa22c875c2a3c59316b670f6832dd2bb76fa8729e18307ba"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", ``, "7", "Hand=Round;Layout=Single Column;Decoration=Plain;Vellum=Goatskin;Marginalia=Pointing Hand;Condition=Fine;Alphabet=15 letters;Rarity=Common", 14919, "e004314d72c75dd74bc646f53a7f7a420ffc1610b0593a64188151ac6fd54163"},
	{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", ``, "8", "Hand=Angular;Layout=Glossed;Decoration=Rubricated;Vellum=Calfskin;Marginalia=None;Condition=Water Stain;Alphabet=12 letters;Rarity=Uncommon", 19179, "ede5f4818eb822da74964ada22f3ea7f2606bca00deb61551ae1a107e7c368ee"},
	{"0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", ``, "9", "Hand=Angular;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Snail;Condition=Fine;Alphabet=12 letters;Rarity=Uncommon", 19022, "b2db8f9ac4bcea50b4ded4c3bc207f85064b3573ae1841a2e99fa914ab3934ac"},
	{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", ``, "10", "Hand=Round;Layout=Two Columns;Decoration=Full Illumination;Vellum=Purple;Marginalia=Bird;Condition=Fine;Alphabet=13 letters;Rarity=Mythic", 19792, "7908a1c57eb43208e29f4cebbf658cbea423bfce4cfaadd6b1d7367d28131e08"},
	{"94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", ``, "11", "Hand=Angular;Layout=Single Column;Decoration=Lombards;Vellum=Calfskin;Marginalia=None;Condition=Water Stain;Alphabet=17 letters;Rarity=Common", 14861, "194ee447ec38441076f860574e3c7e21388e00e4f0f75582c71a1fdacc1c36d8"},
	{"02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", ``, "12", "Hand=Round;Layout=Glossed;Decoration=Rubricated;Vellum=Calfskin;Marginalia=Flower;Condition=Wormholes;Alphabet=13 letters;Rarity=Uncommon", 18938, "0ad4db664b1e54a33258b523e01e4fb6878ae43181719ab5251355ee399d8a2c"},
	{"0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", ``, "13", "Hand=Dotted;Layout=Two Columns;Decoration=Plain;Vellum=Goatskin;Marginalia=None;Condition=Fine;Alphabet=18 letters;Rarity=Common", 17606, "3df0c946c78a7df3929f72edf640dec814b9175b96ef4fb45a37c44fc20a6f2b"},
	{"32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", ``, "14", "Hand=Angular;Layout=Two Columns;Decoration=Gilded;Vellum=Goatskin;Marginalia=None;Condition=Fine;Alphabet=12 letters;Rarity=Common", 17715, "869fadd7f4f242c0fed1cc84a29a38bcd98761872b969c2ab6b5dece774bdc40"},
	{"1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", ``, "15", "Hand=Angular;Layout=Glossed;Decoration=Rubricated;Vellum=Rag Paper;Marginalia=None;Condition=Torn Corner;Alphabet=15 letters;Rarity=Uncommon", 19713, "e4fe6f8a20d0327129c5f840d473cecdcfd9c9e9a7080f31c0f8c82e812e662f"},
	{"1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", ``, "16", "Hand=Round;Layout=Single Column;Decoration=Full Illumination;Vellum=Calfskin;Marginalia=None;Condition=Water Stain;Alphabet=17 letters;Rarity=Rare", 16021, "5ec3b3ed88e2f0f72fe56d506f8dda02e475c973c7948de46cee52ee81f5ca72"},
	{"c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", ``, "17", "Hand=Slanted;Layout=Glossed;Decoration=Rubricated;Vellum=Goatskin;Marginalia=Pointing Hand;Condition=Wormholes;Alphabet=15 letters;Rarity=Uncommon", 17234, "463a960f5d71f012e64a230c883b744ad90824e40c692ed25419ed39052785cd"},
	{"33f6c84f653aa24ec8f247735227a589b4939ea53f3b50710769be1ccc41f879", ``, "18", "Hand=Dotted;Layout=Two Columns;Decoration=Full Illumination;Vellum=Rag Paper;Marginalia=None;Condition=Fine;Alphabet=14 letters;Rarity=Uncommon", 21118, "5db22244efb03253d4084ca530823dbfaa90aefe97e387891980eca11ca0d993"},
	{"8c0ab932c489309f4dc7a593a940efa721f93f9e4fcef6fcd2fa78b3af779985", ``, "19", "Hand=Angular;Layout=Two Columns;Decoration=Plain;Vellum=Goatskin;Marginalia=Bird;Condition=Fine;Alphabet=16 letters;Rarity=Common", 14796, "7fefdbae380f431cc39672512640b078299e69f2ebc33f71377fda46505034fb"},
	{"ba0898c003011625a8692aef284da3f819c56eb7e61bee27f3db9e52559f0dba", ``, "20", "Hand=Slanted;Layout=Two Columns;Decoration=Rubricated;Vellum=Goatskin;Marginalia=Pointing Hand;Condition=Fine;Alphabet=20 letters;Rarity=Common", 15639, "673f56ddcfdb3e4094e0eca2fdaa7be3f4787101b41d6f1633797edf76575fe7"},
	{"424e11b99459641ed622c20ad371c6c4efc89b099cd853db99411759b5bda660", ``, "21", "Hand=Angular;Layout=Two Columns;Decoration=Plain;Vellum=Calfskin;Marginalia=Bird;Condition=Wormholes;Alphabet=15 letters;Rarity=Common", 17898, "9502512d0714f952421276798d8890083a83504b47d8faa5f358f8c9589e7b76"},
	{"639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", ``, "22", "Hand=Dotted;Layout=Two Columns;Decoration=Gilded;Vellum=Goatskin;Marginalia=Bird;Condition=Fine;Alphabet=15 letters;Rarity=Common", 20174, "0cf66ff710190843e39344a57c11aec61d3694867f519887a81055e6244c422a"},
	{"43d57e604735d028148790893dcdc76ab13fc06ea24dd1f4a043af1704f79515", ``, "23", "Hand=Hooked;Layout=Two Columns;Decoration=Gilded;Vellum=Rag Paper;Marginalia=Flower;Condition=Wormholes;Alphabet=14 letters;Rarity=Uncommon", 18782, "8543f838fc95cb895784841cb92b8e296e748196482b06fb4246d50b1547aba9"},
	{"b95b61db082596c271ec4ac610f527d85856ca0ff462b1284a86228d914ba646", ``, "24", "Hand=Slanted;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Fine;Alphabet=15 letters;Rarity=Uncommon", 18204, "6000ad3b86bd9f9aa2cd94221fd716801b98eff7209e7decf541f87c210880e8"},
	{"", ``, "0", "Hand=Round;Layout=Two Columns;Decoration=Rubricated;Vellum=Calfskin;Marginalia=Pointing Hand;Condition=Wormholes;Alphabet=14 letters;Rarity=Common", 19844, "cac1995fc722c8dffa68112b8aed3a8f6891e724b15cac3d7b37a0da7dfa6bcf"},
	{"0000000000000000000000000000000000000000000000000000000000000000", ``, "1", "Hand=Angular;Layout=Single Column;Decoration=Rubricated;Vellum=Goatskin;Marginalia=None;Condition=Fine;Alphabet=17 letters;Rarity=Common", 15054, "62e56d02e7f97fac53b38711df1c4eecda5c4c72332cc39d26ee050d3c8dd134"},
	{"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff", ``, "99999", "Hand=Dotted;Layout=Two Columns;Decoration=Lombards;Vellum=Calfskin;Marginalia=None;Condition=Fine;Alphabet=15 letters;Rarity=Common", 19003, "aa7e5d4c2742bb1101ca8eac8463043c5ad79b2be9056baf53303c1f04c47cb9"},
	{"çü", ``, "100000", "Hand=Angular;Layout=Two Columns;Decoration=Rubricated;Vellum=Calfskin;Marginalia=Flower;Condition=Palimpsest;Alphabet=17 letters;Rarity=Uncommon", 17435, "6d1c43f42d5250443fd91120c588da6dd2b13886a47bd8423d1d2b9cdf4f2843"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "3888", "Hand=Round;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Fine;Alphabet=13 letters;Rarity=Uncommon", 17402, "96dfe8645f69713911463ac682318aea5aa045bb5527ee241f256dbad49b272e"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "abc", "Hand=Round;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Fine;Alphabet=13 letters;Rarity=Uncommon", 17389, "206be174607d06a50a53435bf06cf7fd4eb02a0962a6219d0e41d5ec17f95e1c"},
	{"fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "", "Hand=Round;Layout=Glossed;Decoration=Lombards;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Fine;Alphabet=13 letters;Rarity=Uncommon", 17389, "206be174607d06a50a53435bf06cf7fd4eb02a0962a6219d0e41d5ec17f95e1c"},
	{"a21e2a99ab6a869d289189b53dbbbf5a83a8281709333b72cb2edfc589a47e7b", `{"hand":"Angular","layout":"Glossed","vellum":"Any","damage":true}`, "3255", "Hand=Angular;Layout=Glossed;Decoration=Full Illumination;Vellum=Goatskin;Marginalia=Flower;Condition=Fine;Alphabet=19 letters;Rarity=Legendary", 25666, "bca5462d6ce3106f65455318dd11f432548e7638ca83d2316df075bc75540b80"},
	{"2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", `{"hand":"Any","layout":"Any","vellum":"Any","damage":true}`, "2", "Hand=Angular;Layout=Single Column;Decoration=Rubricated;Vellum=Calfskin;Marginalia=None;Condition=Torn Corner;Alphabet=15 letters;Rarity=Common", 14419, "eb740d003453facb29c10452744b783955e5c6bf362a0c423724b104651fe7ed"},
	{"d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", `{"hand":"Round","layout":"Glossed","vellum":"Purple","damage":true}`, "3", "Hand=Round;Layout=Glossed;Decoration=Vine Border;Vellum=Purple;Marginalia=None;Condition=Torn Corner;Alphabet=19 letters;Rarity=Mythic", 19794, "c5ed317ac56ce2606ab42d61e16883d29c9101dce76729b75b4049d93d26fcce"},
	{"b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"hand":"Hooked","layout":"Two Columns","vellum":"Goatskin","damage":false}`, "4", "Hand=Hooked;Layout=Two Columns;Decoration=Plain;Vellum=Goatskin;Marginalia=None;Condition=Fine;Alphabet=15 letters;Rarity=Common", 16538, "2b3193917cc24cf1ec31d6f523a778d1f1d05a3ee81eb4a18c76a88df975a627"},
	{"d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", `{"hand":"Dotted","layout":"Single Column","vellum":"Rag Paper","damage":true}`, "5", "Hand=Dotted;Layout=Single Column;Decoration=Plain;Vellum=Rag Paper;Marginalia=Pointing Hand;Condition=Wormholes;Alphabet=13 letters;Rarity=Common", 15297, "1bcd195351ee14e728a40cbf7a00c910d6a238c714b80063127c17f1c963a41d"},
	{"459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", `{"hand":"Slanted","layout":"Any","vellum":"Calfskin","damage":false}`, "7", "Hand=Slanted;Layout=Single Column;Decoration=Plain;Vellum=Calfskin;Marginalia=Pointing Hand;Condition=Fine;Alphabet=15 letters;Rarity=Common", 14254, "6f30454b88b6b51db051087762d153ffe1334debc1d3ebf1fad370c21cebc24a"},
	{"2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", `{"hand":"Any","layout":"Two Columns","vellum":"Purple","damage":true}`, "8", "Hand=Angular;Layout=Two Columns;Decoration=Rubricated;Vellum=Purple;Marginalia=None;Condition=Water Stain;Alphabet=12 letters;Rarity=Rare", 17811, "8ca2f3098ae341f75845424bf88b34b629fbb2ad5d42d5727b2b5001ac6ff6e6"},
	{"a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", `{"hand":"Angular","layout":"Single Column","vellum":"Any","damage":true}`, "10", "Hand=Angular;Layout=Single Column;Decoration=Full Illumination;Vellum=Purple;Marginalia=Bird;Condition=Fine;Alphabet=13 letters;Rarity=Mythic", 16127, "1352b033433b684ae1756b94aaa343bc5eab34473baad40ae371d0b41dc49463"},
}

func TestGoldenVectors(t *testing.T) {
	in := engine.SampleInput()
	uassert.Equal(t, in.Seed, goldens[0].seed)
	uassert.Equal(t, in.TokenID, goldens[0].tid)
	for i := 0; i < 24; i++ {
		uassert.Equal(t, engine.SampleSeed(i), goldens[1+i].seed)
	}
	for _, g := range goldens {
		svg := SVG(g.seed, g.params, g.tid)
		tr := TraitString(g.seed, g.params)
		h := sha(svg)
		println("GOLDEN", len(svg), h, tr)
		uassert.Equal(t, g.traits, tr, "traits "+g.seed+" "+g.params)
		uassert.Equal(t, g.size, len(svg), "size "+g.seed+" "+g.params+" "+g.tid)
		uassert.Equal(t, g.hash, h, "hash "+g.seed+" "+g.params+" "+g.tid)
	}
}

func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	println("FINGERPRINT", sha(svg), len(svg))
	uassert.Equal(t, fingerprint, sha(svg))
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
		uassert.Equal(t, SVG(s, "", "7"), SVG(s, "", "7"))
		uassert.Equal(t, TraitString(s, ""), TraitString(s, ""))
	}
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, 8, len(m.TraitTypes))
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.NoError(t, engine.ValidateManifest(authored{}.Manifest()))
	uassert.True(t, len(ParamsSchema) <= engine.MaxParamsSchema)
	uassert.False(t, m.Living)
	uassert.Equal(t, engine.KindSVG, m.Kind)
}

func TestValidateParams(cur realm, t *testing.T) {
	uassert.NoError(t, ValidateParams(""))
	uassert.NoError(t, ValidateParams(canonicalDefault))
	n := 0
	for _, h := range handParam {
		for _, l := range layoutParam {
			for _, v := range vellumParam {
				for _, d := range []bool{true, false} {
					uassert.NoError(t, ValidateParams(paramsOf(h, l, v, d)))
					n++
				}
			}
		}
	}
	uassert.Equal(t, 240, n)
	bad := []string{
		"{}", " ", "null", "x", canonicalDefault + " ", " " + canonicalDefault, canonicalDefault + "}",
		`{"hand":"Any","layout":"Any","vellum":"Any","damage":true`,
		`{"hand": "Any","layout":"Any","vellum":"Any","damage":true}`,
		`{"layout":"Any","hand":"Any","vellum":"Any","damage":true}`,
		`{"hand":"any","layout":"Any","vellum":"Any","damage":true}`,
		`{"hand":"Gothic","layout":"Any","vellum":"Any","damage":true}`,
		`{"hand":"Any","layout":"Stele","vellum":"Any","damage":true}`,
		`{"hand":"Any","layout":"Any","vellum":"Stone","damage":true}`,
		`{"hand":"Any","layout":"Any","vellum":"Any","damage":1}`,
		`{"hand":"Any","layout":"Any","vellum":"Any","damage":"true"}`,
		`{"hand":"Any","layout":"Any","vellum":"Any"}`,
		`{"hand":"Any","layout":"Any","vellum":"Any","damage":true,"x":1}`,
		`{"script":"Any","layout":"Any","vellum":"Any","damage":true}`,
		`{"hand":"Any\u0000","layout":"Any","vellum":"Any","damage":true}`,
	}
	for _, b := range bad {
		uassert.Error(t, ValidateParams(b), "accepted "+b)
	}
	uassert.PanicsContains(t, cur, "rubrica v2", func() { SVG(engine.SampleSeed(1), "{}", "1") })
}

// "" and the canonical JSON of the schema defaults are the same collection.
func TestDefaultsEqualCanonical(t *testing.T) {
	for i := 0; i < 12; i++ {
		s := engine.SampleSeed(i)
		uassert.Equal(t, SVG(s, "", "5"), SVG(s, canonicalDefault, "5"))
		uassert.Equal(t, TraitString(s, ""), TraitString(s, canonicalDefault))
	}
}

func TestParamsOverrideTraits(t *testing.T) {
	for i := 0; i < 60; i++ {
		s := engine.SampleSeed(i)
		d := TraitsOf(s, "")
		tr := TraitsOf(s, paramsOf("Hooked", "Glossed", "Purple", false))
		uassert.Equal(t, "Hooked", hands.names[tr.Hand])
		uassert.Equal(t, "Glossed", layouts.names[tr.Layout])
		uassert.Equal(t, "Purple", vellums.names[tr.Vellum])
		uassert.Equal(t, "Fine", conds.names[tr.Condition])
		// the other traits always come from the seed
		uassert.Equal(t, d.Decoration, tr.Decoration)
		uassert.Equal(t, d.Marginalia, tr.Marginalia)
		uassert.Equal(t, d.Alphabet, tr.Alphabet)
		uassert.Equal(t, d.Lexicon, tr.Lexicon)
		uassert.Equal(t, d.Ink, tr.Ink)
		k := TraitsOf(s, paramsOf("Any", "Any", "Any", true))
		uassert.Equal(t, TraitString(s, ""), TraitString(s, paramsOf("Any", "Any", "Any", true)))
		uassert.Equal(t, d.Condition, k.Condition)
	}
}

func TestFolio(t *testing.T) {
	cases := map[int]string{1: "i", 2: "ij", 3: "iij", 4: "iv", 8: "viij", 9: "ix", 13: "xiij", 14: "xiv", 40: "xl", 3888: "mmmdccclxxxviij", 1001: "mi", 10000: "mmmmmmmmmm"}
	for n, want := range cases {
		uassert.Equal(t, want, RomanFolio(n), strconv.Itoa(n))
	}
	uassert.Equal(t, 0, FolioNumber(""))
	uassert.Equal(t, 0, FolioNumber("0"))
	uassert.Equal(t, 0, FolioNumber("abc"))
	uassert.Equal(t, 0, FolioNumber("-1"))
	uassert.Equal(t, 0, FolioNumber("100000"))
	uassert.Equal(t, 99999, FolioNumber("99999"))
	uassert.Equal(t, 42, FolioNumber("42"))
	// the token number is the folio; only the folio moves with it
	s := engine.SampleSeed(2)
	a, b := SVG(s, "", "13"), SVG(s, "", "14")
	uassert.True(t, strings.Contains(a, ">f. xiij<tspan"), a[len(a)-600:])
	uassert.True(t, strings.Contains(b, ">f. xiv<tspan"))
	uassert.Equal(t, strings.Replace(a, ">f. xiij<", ">f. xiv<", 1), b)
	// no token (sample, Studio): a folio from the seed, the same for "", "0" and junk
	uassert.Equal(t, SVG(s, "", "0"), SVG(s, "", ""))
	uassert.Equal(t, SVG(s, "", "0"), SVG(s, "", "x9"))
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
		svg := SVG(engine.SampleSeed(i), "", strconv.Itoa(i+1))
		uassert.NoError(t, engine.CheckSVG(m, svg), "seed "+strconv.Itoa(i))
		sizes = append(sizes, len(svg))
	}
	isort(sizes)
	p50, p99, max := sizes[n/2], sizes[n*99/100], sizes[n-1]
	println("SIZE default n=300 min", sizes[0], "p50", p50, "p99", p99, "max", max)
	uassert.True(t, max <= 26624, "max "+strconv.Itoa(max))
	uassert.True(t, p50 <= 20480, "p50 "+strconv.Itoa(p50))

	// the heaviest forced sets, a few seeds each (largest token ids too)
	sets := []string{
		paramsOf("Angular", "Glossed", "Any", true),
		paramsOf("Round", "Two Columns", "Purple", true),
		paramsOf("Hooked", "Two Columns", "Goatskin", true),
		paramsOf("Dotted", "Single Column", "Rag Paper", false),
		paramsOf("Slanted", "Glossed", "Calfskin", true),
	}
	for _, p := range sets {
		worst := 0
		for i := 0; i < 16; i++ {
			svg := SVG(engine.SampleSeed(i), p, strconv.Itoa(99984+i))
			uassert.NoError(t, engine.CheckSVG(m, svg), p+" seed "+strconv.Itoa(i))
			if len(svg) > worst {
				worst = len(svg)
			}
		}
		println("SIZE", p, "worst of 16:", worst)
		uassert.True(t, worst <= 26624, p+" "+strconv.Itoa(worst))
	}
}

// Metadata and artwork come from one struct: what the traits say is drawn.
func TestVisibleTraitsMatchArt(t *testing.T) {
	heads, fillers := 0, 0
	for i := 0; i < 120; i++ {
		s := engine.SampleSeed(i)
		tr := TraitsOf(s, "")
		art := SVG(s, "", strconv.Itoa(i+1))
		has := func(sub string) bool { return strings.Contains(art, sub) }
		lay := layouts.names[tr.Layout]
		uassert.Equal(t, lay == "Single Column", has(`scale(1.15)`), "single "+s)
		uassert.Equal(t, lay == "Two Columns", has(`<g transform="translate(282 `), "two "+s)
		uassert.Equal(t, lay == "Glossed", has(`scale(.62)`), "gloss "+s)
		dec := decos.names[tr.Decoration]
		gilded := dec == "Gilded" || dec == "Vine Border" || dec == "Full Illumination"
		uassert.Equal(t, dec == "Plain", has(`width="62" height="62" fill="none"`), "plain "+s)
		uassert.Equal(t, dec == "Rubricated" || dec == "Lombards", has(`width="66" height="66"`), "penwork "+s)
		uassert.Equal(t, gilded, has(`fill="url(#dp)"`), "gilded "+s)
		uassert.Equal(t, dec == "Lombards" || gilded, has(`scale(1.6)`), "lombards "+s)
		headings := dec == "Rubricated" || dec == "Vine Border" || dec == "Full Illumination"
		filler := has(`stroke-dasharray=".1 5" opacity=".85"`)
		uassert.True(t, headings || !filler, "line fillers only with rubricated headings "+s)
		if headings {
			heads++
			if filler {
				fillers++
			}
		}
		uassert.Equal(t, dec == "Vine Border" || dec == "Full Illumination", has(`stroke-width="7"`), "vine "+s)
		uassert.Equal(t, dec == "Full Illumination", has(`height="704"`), "frame "+s)
		vel := vellums.names[tr.Vellum]
		uassert.Equal(t, vel == "Purple", has(`#4e2346`), "purple "+s)
		uassert.Equal(t, vel == "Goatskin", has(`width="9" height="11"`), "goat "+s)
		uassert.Equal(t, vel == "Rag Paper", has(`width="40" height="3"`), "rag "+s)
		mar := margs.names[tr.Marginalia]
		uassert.Equal(t, mar == "Pointing Hand", has(`M18-7h-14`), "hand "+s)
		uassert.Equal(t, mar == "Snail", has(`a15 15`), "snail "+s)
		uassert.Equal(t, mar == "Bird", has(`rx="22"`), "bird "+s)
		uassert.Equal(t, mar == "Flower", has(`a7 7 0 1 0`), "flower "+s)
		con := conds.names[tr.Condition]
		uassert.Equal(t, con == "Wormholes", has(`stroke-width="1.5"><ellipse`), "worm "+s)
		uassert.Equal(t, con == "Water Stain", has(`id="st"`), "stain "+s)
		uassert.Equal(t, con == "Torn Corner", has(`V656`), "torn "+s)
		uassert.Equal(t, con == "Palimpsest", has(`rotate(90)`), "palimpsest "+s)
		uassert.Equal(t, con == "Burnt Edge", has(`id="bn"`), "burnt "+s)
		uassert.Equal(t, tr.Lexicon, strings.Count(art, `<path id="`)-1, "lexicon "+s) // + the page path
		uassert.True(t, has(">f. "+RomanFolio(i+1)+"<tspan"), "folio "+s)
	}
	println("HEADINGS", heads, "with line fillers", fillers)
	uassert.True(t, fillers*10 >= heads*8, "line fillers")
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
	uassert.True(t, tiers["Legendary"] <= 90, "legendary "+strconv.Itoa(tiers["Legendary"]))
	uassert.True(t, tiers["Common"] >= 400 && tiers["Common"] <= 570, "common "+strconv.Itoa(tiers["Common"]))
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
	uassert.True(t, dupes <= 4, "dupes "+strconv.Itoa(dupes))
}
