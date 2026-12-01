package ebru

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
// Produced by the TypeScript twin (frontend/src/engines/ebru.ts, which
// asserts the same table in ebru.test.ts) and checked against a native Go
// build of this file on 1,502 inputs before the Gno run. Rows: the sample
// input, SampleSeed(0..7), the first seeds that bring a new trait value
// (every value of every table is covered), the largest of 10,000 default
// seeds, the gas-worst seeds found per pattern, every pattern and some
// palettes pinned by params, empty and non-hex seeds.
var golden = []struct {
	name, seed, params, traits string
	size                       int
	sha                        string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "Pattern=Battal;Palette=Spring;Ground=Celadon;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10570, "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", `{"pattern":"Seeded","palette":"Seeded"}`, "Pattern=Battal;Palette=Spring;Ground=Celadon;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10570, "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "Pattern=Bülbül Yuvası;Palette=Sea;Ground=Mustard;Stones=Large;Flow=Horizontal;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13437, "a8cd3790fbd7928b79cc485d2572c9223905153ac1add9d3e45005ce66488537"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "Pattern=Battal;Palette=Soot & Gold;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Cetvel;Rarity=Uncommon", 10463, "2bcf0299bf0766de5066322269fb94693740f5488b4c0690cf893cec94daa0d0"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "Pattern=Bülbül Yuvası;Palette=Lahore & Ochre;Ground=Mustard;Stones=Small;Flow=Vertical;Finish=Clean;Frame=Cetvel;Rarity=Rare", 14336, "85b34480c3645e143ac4b547322116546707192e1dc9456cf2a7495a2a90161a"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "Pattern=Battal;Palette=Night;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 10072, "77689877410c6c6baf09ad324eb055cc09b43031dcbbc5f9b94690e152b2b34e"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "Pattern=Hatip;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13891, "b2d71d8a7b41bd26e18a8038b703a7c9a12cf0eb532d25dae5047f9cb381bfa2"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "Pattern=Gelgit;Palette=Earth;Ground=Celadon;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14718, "70cd1acd009db736b1f2e6f20849de3763d6470fa952416e4fa55c7f1860f822"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "Pattern=Gelgit;Palette=Night;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14828, "2989f4da8314cdd4bdc6454dd2527d68d2bfbe7442f3bd0976740eaca5310c0c"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "Pattern=Gelgit;Palette=Earth;Ground=Celadon;Stones=Large;Flow=Horizontal;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14381, "d5e88320d661a6c5403ac6a3fbd13a9fdc760749543b3a3db8abd8a3177d91d1"},
	{"SampleSeed(8) cover", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "Pattern=Battal;Palette=Soot & Gold;Ground=Rose;Stones=Small;Flow=Still;Finish=Zerefşan;Frame=Full Sheet;Rarity=Uncommon", 10984, "b7c50208f359aea59e250c3b146c05c67d21fc7b87538401b869bbd56b6592a4"},
	{"SampleSeed(9) cover", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "Pattern=Taraklı;Palette=Lahore & Ochre;Ground=Indigo;Stones=Small;Flow=Vertical;Finish=Zerefşan;Frame=Full Sheet;Rarity=Uncommon", 15213, "9bb1d61a0141d47d56ba0782e9d795c554eb9c0e204543336728f8bfab3b7121"},
	{"SampleSeed(11) cover", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "Pattern=Gelgit;Palette=Night;Ground=Cream;Stones=Large;Flow=Horizontal;Finish=Neftli;Frame=Full Sheet;Rarity=Common", 14487, "51e8f3d5c8a8a8156aa3249b225633ee8e8ba4ebb55894c1dbf56f6ecac4d535"},
	{"SampleSeed(12) cover", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "Pattern=Şal;Palette=Night;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14616, "4cebd5e7f7fa4e4f5065b0c9be665625f6f91464696b2c882e7501926f5e6dc7"},
	{"SampleSeed(15) cover", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "Pattern=Gelgit;Palette=Sinopia;Ground=Indigo;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Rare", 14233, "53f05b33ee1938a0d90e17b6afd3d93c40100d53955a504695d7bb10650129c8"},
	{"SampleSeed(16) cover", "c37e1cddcc034ea6c73456b2a6daeb7cce67646d79347496705c293496ee136d", "", "Pattern=Çiçekli;Palette=Lahore & Ochre;Ground=Celadon;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13731, "823a56b01987156184ac6d83957d8b320b5827fbdd89680842751653284b7311"},
	{"SampleSeed(31) cover", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "", "Pattern=Taraklı;Palette=Earth;Ground=Indigo;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Kenar;Rarity=Rare", 15398, "19b1ee65934a321f2876e9c575b8c69f312004853f0ad5cae94f87997ee66592"},
	{"SampleSeed(33) cover", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "", "Pattern=Bülbül Yuvası;Palette=Soot & Gold;Ground=Indigo;Stones=Medium;Flow=Horizontal;Finish=Zerefşan;Frame=Full Sheet;Rarity=Legendary", 14816, "97a0f4ea3fed89502d23baa3f765ed34654bd55a88c28bf042f763efdb02e1a0"},
	{"SampleSeed(185) cover", "d045d849a7633acfe3af5cec09b0ca34fbd1adb2d49d62635ca22210a8becbec", "", "Pattern=Hatip;Palette=Sinopia;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Kenar;Rarity=Mythic", 13186, "c30a6cff19205c32f962fdb71cb2ebfc9cbaeb19524c6c3781e0b614bf833b4d"},
	{"SampleSeed(3609) largest", "5e8b10461a31410c432563e808003adffd3381901727407280ba347d2f9e00c9", "", "Pattern=Taraklı;Palette=Earth;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Zerefşan;Frame=Kenar;Rarity=Rare", 16454, "5a362faf87638e331b1d6ccf6cd11edb07d96213e71c34e74c5eb4a78be8a944"},
	{"Şal SampleSeed(3959) worst gas", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", `{"pattern":"Şal","palette":"Seeded"}`, "Pattern=Şal;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 15356, "5ddab25bce519ffe72bdc7e986ee7d8cabe193af24ce0d30ef02140975c36191"},
	{"Çiçekli SampleSeed(1529)", "763a195401088e661e083c80c684872eb0e8afc92a9c44c1d3b14f0388db6d66", `{"pattern":"Çiçekli","palette":"Seeded"}`, "Pattern=Çiçekli;Palette=Spring;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13713, "9303e714246baf8c11276a02520a475246c7612b88999033536727ee58d6183b"},
	{"Hatip SampleSeed(3329)", "db13cdf858f86dc1dc6d232976ed8353b8a0951fe928b84808819c77be928373", `{"pattern":"Hatip","palette":"Seeded"}`, "Pattern=Hatip;Palette=Spring;Ground=Celadon;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13965, "535041576130bd3cb21f1bfa9fe37e96295881c768336394374894dabe12786e"},
	{"Bülbül Yuvası SampleSeed(3959)", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", `{"pattern":"Bülbül Yuvası","palette":"Seeded"}`, "Pattern=Bülbül Yuvası;Palette=Spring;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14692, "e1408d625be2253020133ae0dc6e1c18841be8b51e2b6fb2b2122fd194317d7d"},
	{"Battal SampleSeed(3959)", "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2", `{"pattern":"Battal","palette":"Night"}`, "Pattern=Battal;Palette=Night;Ground=Cream;Stones=Medium;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14384, "37a44bba1f7c5e94a2c72f7b1f34564759a5c57bebbfc58dd80839799b3fc223"},
	{"Gelgit pinned", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", `{"pattern":"Gelgit","palette":"Sinopia"}`, "Pattern=Gelgit;Palette=Sinopia;Ground=Cream;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14204, "3ef14b328511290c4b593c4120af484b202289ed716f11c3c91c03d0b0bfbdf9"},
	{"Taraklı pinned", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", `{"pattern":"Taraklı","palette":"Seeded"}`, "Pattern=Taraklı;Palette=Earth;Ground=Celadon;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14726, "91651122e7260bdc4881c249585756e4601d71e6b2a71e3511cb461ce8941c08"},
	{"Şal SampleSeed(3871) largest pinned", "b165f70f132f4c292f51b6a97d7f0282e37d84cbaab043f06ae61b48e02052e7", `{"pattern":"Şal","palette":"Seeded"}`, "Pattern=Şal;Palette=Earth;Ground=Cream;Stones=Small;Flow=Horizontal;Finish=Zerefşan;Frame=Kenar;Rarity=Rare", 16238, "3adc523900d0efa39d0afa7158a44b42b44cd68ac1e4c976b4084136f91a5245"},
	{"Hatip SampleSeed(1529)", "763a195401088e661e083c80c684872eb0e8afc92a9c44c1d3b14f0388db6d66", `{"pattern":"Hatip","palette":"Lahore & Ochre"}`, "Pattern=Hatip;Palette=Lahore & Ochre;Ground=Cream;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 13925, "199f86e08a4c74a6688af9eadbc66219844541fb37cce3f20f4375aad2f0be5c"},
	{"Çiçekli pinned", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", `{"pattern":"Çiçekli","palette":"Spring"}`, "Pattern=Çiçekli;Palette=Spring;Ground=Mustard;Stones=Large;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 12216, "7286985a94ae1f8ba6d1ad259b25ca550b7472f7bb80b460b34664bdfc66658c"},
	{"palette pinned", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", `{"pattern":"Seeded","palette":"Soot & Gold"}`, "Pattern=Gelgit;Palette=Soot & Gold;Ground=Cream;Stones=Medium;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Uncommon", 14828, "593d221370ce4af71619cc249a1c4b64975f3ce98f314334db3ff7d025fb4a29"},
	{"empty seed", "", "", "Pattern=Taraklı;Palette=Night;Ground=Celadon;Stones=Large;Flow=Vertical;Finish=Clean;Frame=Full Sheet;Rarity=Common", 14260, "efdab703a46885b2d1ac8bf3b6711fff8c67c815412cc969f8fd8337619330a7"},
	{"non-hex seed", "çü|ebru", "", "Pattern=Battal;Palette=Night;Ground=Rose;Stones=Small;Flow=Still;Finish=Clean;Frame=Full Sheet;Rarity=Common", 11490, "6ece7d781b5581d8509cc0e9905e769492abc28cc3f7a2d354b31145790dd2c8"},
}

// The engine fingerprint: sha256 of Render(SampleInput()).
const fingerprint = "bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8"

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

// Every golden row: traits, size and hash; the platform allowlist
// (engine.CheckSVG -> safe.AssertSVG); and the visible marks of the traits.
func TestGoldenVectors(t *testing.T) {
	uassert.Equal(t, engine.SampleInput().Seed, golden[0].seed)
	for i := 0; i <= 7; i++ {
		uassert.Equal(t, engine.SampleSeed(i), golden[2+i].seed, "SampleSeed "+strconv.Itoa(i))
	}
	m := authored{}.Manifest()
	maxSize := 0
	for _, g := range golden {
		uassert.NoError(t, ValidateParams(g.params), g.name)
		in := engine.SampleInput()
		in.Seed, in.Params = g.seed, g.params
		uassert.Equal(t, g.traits, traitString(Traits(in)), g.name)
		svg := Render(in)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
		uassert.NoError(t, engine.CheckSVG(m, svg), g.name)
		if len(svg) > maxSize {
			maxSize = len(svg)
		}
		cfg := mustConfig(g.params)
		tr, d := TraitsOf(g.seed, cfg), derive(g.seed, cfg)
		uassert.True(t, strings.Contains(svg, `<rect width="600" height="800" fill="`+groundColors[d.ground]+`"/>`), g.name)
		uassert.Equal(t, tr.Frame == "Kenar", strings.Contains(svg, `id="k"`), "kenar "+g.name)
		uassert.Equal(t, tr.Frame == "Cetvel", strings.Contains(svg, `<rect x="16" y="16"`), "cetvel "+g.name)
		uassert.Equal(t, tr.Finish == "Neftli", strings.Contains(svg, `id="n"`), "neftli "+g.name)
		uassert.Equal(t, tr.Finish == "Zerefşan", strings.Contains(svg, `id="z"`), "zerefşan "+g.name)
		uassert.Equal(t, tr.Flow == "Still", !combed(d.pattern), "flow "+g.name)
		uassert.True(t, strings.Contains(svg, `<path fill="`+palettes[d.palette].paints[0]+`"`) ||
			strings.Contains(svg, `<path fill="`+palettes[d.palette].paints[1]+`"`), "palette "+g.name)
		uassert.True(t, strings.Contains(svg, `viewBox="0 0 600 800"`), g.name)
		uassert.False(t, strings.Contains(svg, "blend"), g.name)
	}
	t.Logf("golden svg max %d B (MaxSVGBytes %d)", maxSize, MaxSVGBytes)
	uassert.True(t, maxSize <= 18000, "max "+strconv.Itoa(maxSize))
}

func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, sha(svg))
	t.Logf("ebru fingerprint %s (%d B)", sha(svg), len(svg))
}

func TestConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(authored{}, 4))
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
	uassert.NoError(t, engine.ValidateManifest(authored{}.Manifest()))
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{"", DefaultParams}
	for _, p := range append([]option{{"Seeded", 0}}, patternOpts...) {
		for _, q := range append([]option{{"Seeded", 0}}, paletteOpts...) {
			ok = append(ok, `{"pattern":"`+p.name+`","palette":"`+q.name+`"}`)
		}
	}
	uassert.Equal(t, 66, len(ok))
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"pattern":"Seeded"}`, `{"palette":"Seeded","pattern":"Seeded"}`,
		`{"pattern":"","palette":"Seeded"}`, `{"pattern":"seeded","palette":"Seeded"}`,
		`{"pattern":"Tarakli","palette":"Seeded"}`, DefaultParams + " ", " " + DefaultParams,
		`{"pattern": "Seeded","palette":"Seeded"}`, `{"pattern":"Seeded","palette":"Seeded","x":1}`,
		`{"pattern":"Seeded","palette":"Seeded"}}`,
		"{\"pattern\":\"Tarakl\\u0131\",\"palette\":\"Seeded\"}", // escaped JSON is not canonical
		"{\"pattern\":\"Seeded\",\"palette\":\"Soot \\u0026 Gold\"}",
		`{"pattern":"Hatip","palette":"Seeded","palette":"Seeded"}`, `{"pattern":"a"b","palette":"Seeded"}`,
		`{"pattern":"Seeded","palette":"`, `{"pattern":"`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "ebru: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "ebru: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
}

func TestDefaultParamsRenderLikeEmpty(t *testing.T) {
	for i := 0; i < 2; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		empty := Render(in)
		in.Params = DefaultParams
		uassert.Equal(t, empty, Render(in))
	}
}

// A pinned pattern or palette changes only that trait (and the Flow label
// and Rarity that follow from it); every other trait of the seed stays.
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"pattern":"Hatip","palette":"Sinopia"}`)
	uassert.NoError(t, err)
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Hatip", got.Pattern)
		uassert.Equal(t, "Sinopia", got.Palette)
		uassert.Equal(t, "Still", got.Flow)
		uassert.Equal(t, base.Ground+base.Stones+base.Finish+base.Frame, got.Ground+got.Stones+got.Finish+got.Frame, seed)
	}
}

// Integer helpers: exact square roots, the drop factor table, the sine and
// the number strings.
func TestTables(t *testing.T) {
	for _, n := range []int{0, 1, 2, 3, 4, 15, 16, 17, 99, 100, 1 << 20, 1<<35 - 1, 1 << 35, 123456789012} {
		r := isqrt(n)
		uassert.True(t, r*r <= n && (r+1)*(r+1) > n, strconv.Itoa(n))
	}
	uassert.Equal(t, 185363, flut[0])
	uassert.Equal(t, 4097, flut[1023])
	for i := 1; i < 1024; i++ {
		uassert.True(t, flut[i] <= flut[i-1], "flut monotone")
	}
	uassert.Equal(t, 1024, sinT[64])
	uassert.Equal(t, -1024, sinT[192])
	uassert.Equal(t, 0, sinT[0])
	uassert.Equal(t, 0, sinT[128])
	uassert.Equal(t, "-127", nums[0])
	uassert.Equal(t, "127", nums[254])
	uassert.Equal(t, "-128", num(-128))
	uassert.Equal(t, "1024", num(1024))
}

// Over 1000 sample seeds every table entry is drawn and the commonest values
// land near their weights (10,000-seed simulation in docs/engines/ebru.md).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{"p:" + tr.Pattern, "c:" + tr.Palette, "g:" + tr.Ground, "s:" + tr.Stones,
			"w:" + tr.Flow, "f:" + tr.Finish, "r:" + tr.Frame, "x:" + tr.Rarity} {
			counts[v]++
		}
	}
	tables := map[string][]option{"p:": patternOpts, "c:": paletteOpts, "g:": groundOpts, "s:": stoneOpts,
		"w:": flowOpts, "f:": finishOpts, "r:": frameOpts}
	for pre, table := range tables {
		for _, o := range table {
			uassert.True(t, counts[pre+o.name] > 0, "never drawn: "+o.name)
		}
	}
	for _, tier := range tiers {
		uassert.True(t, counts["x:"+tier] > 0, "never drawn: "+tier)
	}
	uassert.True(t, counts["w:Still"] > 0, "flow still")
	uassert.True(t, counts["p:Battal"] >= 190 && counts["p:Battal"] <= 300, "battal "+strconv.Itoa(counts["p:Battal"]))
	uassert.True(t, counts["f:Clean"] >= 660 && counts["f:Clean"] <= 780, "clean "+strconv.Itoa(counts["f:Clean"]))
	uassert.True(t, counts["x:Common"] >= 370 && counts["x:Common"] <= 510, "common "+strconv.Itoa(counts["x:Common"]))
}

// Uniqueness at a 512-token drop: shared full trait sets (the art itself
// never repeats: drop positions and strokes are continuous draws).
func TestCollisions(t *testing.T) {
	seen := map[string]int{}
	for i := 0; i < 512; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		seen[tr.Pattern+"|"+tr.Palette+"|"+tr.Ground+"|"+tr.Stones+"|"+tr.Flow+"|"+tr.Finish+"|"+tr.Frame]++
	}
	dupes := 0
	for _, n := range seen {
		if n > 1 {
			dupes += n - 1
		}
	}
	t.Logf("shared trait sets in 512: %d", dupes)
	uassert.True(t, dupes <= 70, "shared trait sets: "+strconv.Itoa(dupes))
}
