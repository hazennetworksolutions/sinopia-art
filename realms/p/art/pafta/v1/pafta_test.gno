package pafta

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

// Golden vectors: name | seed | params | mapSeed | tile | traits | len(SVG) |
// sha256(SVG). tile -1 = a standalone sheet (Render/Traits, mapSeed = the
// seed's own map); otherwise a placed sheet (SheetSVG/SheetTraits). Produced
// by a native Go build of this file and asserted byte for byte by the
// TypeScript twin (frontend/src/engines/pafta.test.ts, GOLDEN) after a
// 600-input cross-check. Rows: the sample input, SampleSeed(0..10), the
// largest standalone sheet of 10,000 seeds, empty and non-hex seeds, params,
// the largest placed sheet of 40 maps and placed sheets that together cover
// every value of every trait.
var golden = []struct {
	name, seed, params, mapSeed string
	tile                        int
	traits                      string
	size                        int
	sha                         string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", ``, "", -1, "Sheet=G11;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 9522, "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", `{"palette":"Seeded","landform":"Seeded"}`, "", -1, "Sheet=G11;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 9522, "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", ``, "", -1, "Sheet=F14;Terrain=Coast;Relief=Hills;Settlement=Town;Landmark=Castle;Palette=Admiralty;Landform=Mainland Coast;Rarity=Rare", 9836, "d4119c3538bd64a34a5c2b4f41928c1207e63359d83d5362da862004572d9e6a"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", ``, "", -1, "Sheet=G12;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Antique;Landform=Island;Rarity=Common", 11830, "e8b78767acba5bb0b7d1aba588c113ba4f5d8d599e4109a724d9b11a7885685c"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", ``, "", -1, "Sheet=I8;Terrain=Inland;Relief=Mountains;Settlement=None;Landmark=Ruins;Palette=Antique;Landform=Mainland Coast;Rarity=Uncommon", 13334, "92ed3baff9bb03fc7719ce0267ed5670a3195c0c8b6f33661885fc7196e112b3"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", ``, "", -1, "Sheet=K9;Terrain=Coast;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Atlas;Landform=Archipelago;Rarity=Common", 12946, "388e059f96aed880c0feb83b49e506f6c423147107a39aed7730130c0ce270cf"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", ``, "", -1, "Sheet=H1;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 15931, "64cb3bf61d660b0395d59f23a4e03f480346ab384ed6ded11b62fd0ca8bd474c"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", ``, "", -1, "Sheet=I3;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Common", 10059, "84b06602baf53d414831215e98434be065115f0ae4e10075b8c9f677da5eec60"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", ``, "", -1, "Sheet=F10;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Survey;Landform=Island;Rarity=Uncommon", 12994, "65224aa473f87c481903e728e8a4b0a7e896ffd7665b0a273352878594eeb031"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", ``, "", -1, "Sheet=P5;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Admiralty;Landform=Island;Rarity=Common", 11850, "b769c81c645752e46baf252ee0a9bb98eac035e723a4ec2337ef4a024d9e0fd5"},
	{"SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", ``, "", -1, "Sheet=P4;Terrain=Inland;Relief=Mountains;Settlement=None;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Common", 11532, "2390cf6642fb841043c73c878aa6477e72d175e72280a14e8fb3410294e2a773"},
	{"SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", ``, "", -1, "Sheet=F7;Terrain=Coast;Relief=Uplands;Settlement=Village;Landmark=Treasure;Palette=Survey;Landform=Archipelago;Rarity=Legendary", 9350, "f5af314192453f3f27fa5a1f7ef15445602eda2bbfa4d1995d1876465ef48da1"},
	{"SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", ``, "", -1, "Sheet=B8;Terrain=Coast;Relief=Uplands;Settlement=Hamlet;Landmark=Lighthouse;Palette=Admiralty;Landform=Inland Sea;Rarity=Rare", 13612, "dd27f09af9e6c8954280af8e17a47f258140d1d81aa1fdaf3f6f8cd7b2a35643"},
	{"SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", ``, "", -1, "Sheet=K7;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=None;Palette=Antique;Landform=Island;Rarity=Common", 11801, "f09614970ba6f3eec11ac7503961ff624897f52f771d3d367ca765ca2002e5f9"},
	{"SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", ``, "", -1, "Sheet=H1;Terrain=Coast;Relief=Hills;Settlement=Village;Landmark=None;Palette=Atlas;Landform=Island;Rarity=Common", 13671, "4164ea367b0cfa18d63f8ee3e8d42fc9623c7b9616dd7077721f395f74fc63f4"},
	{"SampleSeed(9885) largest standalone", "1b168e54b3a778f39ff7112b30db417e44ad7cea96b104260a3579131c28552b", ``, "", -1, "Sheet=B13;Terrain=Coast;Relief=High Peaks;Settlement=Town;Landmark=Castle;Palette=Admiralty;Landform=Inland Sea;Rarity=Legendary", 18224, "2e43a3f35026279036d722e5997431a1e7bd8d130d2ef13f8e22447ec14c4fb5"},
	{"empty seed", "", ``, "", -1, "Sheet=P7;Terrain=Inland;Relief=Mountains;Settlement=Village;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 12759, "d88234dc883e809835baeab8d9c11bff2c9e4903b47247eb69d4dd07849e8a89"},
	{"non-hex seed", "çü|pafta", ``, "", -1, "Sheet=G15;Terrain=Coast;Relief=Hills;Settlement=Hamlet;Landmark=Lighthouse;Palette=Survey;Landform=Island;Rarity=Uncommon", 14068, "2bc78c2440cb46b7afbf2e5109b0ac21899199e298ffd98b11db75a31dd8c5d1"},
	{"params 0", "28c30909594f34018d9decd9b9f14ca37662436bb3b0c3b9f83c683d5fd4984d", `{"palette":"Survey","landform":"Island"}`, "", -1, "Sheet=H12;Terrain=Inland;Relief=Uplands;Settlement=Town;Landmark=None;Palette=Survey;Landform=Island;Rarity=Common", 11262, "fdac55b4b1d85f51604035dd047fc5e06b6f50bfae2269254bb6cac6b1e7700b"},
	{"params 1", "98ce77c949cf9a6ed626e99985ba10608acbd2b9d014d313a87ea520358b42a7", `{"palette":"Atlas","landform":"Archipelago"}`, "", -1, "Sheet=F6;Terrain=Coast;Relief=Hills;Settlement=Village;Landmark=None;Palette=Atlas;Landform=Archipelago;Rarity=Common", 9469, "9f9b715e634e2c752c21049d7c56f8c56555e108eaf3a74df6af6ae85d2bee42"},
	{"params 2", "22009c6334068f98d368d8e1a1caa6da7845110ff610343774ec975c5739a940", `{"palette":"Admiralty","landform":"Mainland Coast"}`, "", -1, "Sheet=D10;Terrain=Inland;Relief=High Peaks;Settlement=None;Landmark=None;Palette=Admiralty;Landform=Mainland Coast;Rarity=Uncommon", 10693, "a715d56bd909e0b8a28ef0542b74e74be232ad3a96c546cb3b0647c5e329c58a"},
	{"params 3", "be286e193e3646c1028f63a4afc23c8f38ceb59af58791b06da303c1871a5da4", `{"palette":"Antique","landform":"Inland Sea"}`, "", -1, "Sheet=O9;Terrain=Inland;Relief=Mountains;Settlement=Town;Landmark=None;Palette=Antique;Landform=Inland Sea;Rarity=Uncommon", 9167, "f5419a3f43eb4cd607ed3baa3f62eff9e125b29c70a6bf204cf18069e0f8d5af"},
	{"params 4", "04da7a376ce82a2bba3e9ea112ed17e26f1d38317387bee0519babdbd107ecc7", `{"palette":"Seeded","landform":"Inland Sea"}`, "", -1, "Sheet=O4;Terrain=Inland;Relief=Hills;Settlement=Town;Landmark=Castle;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 10809, "8b156ecf205ecb46a0e7969fb4ca41923ce39cebb09b5b2d5540aa32f3d0e982"},
	{"params 5", "020f24049a2559522d64e16129393d9a60df1138a98d582b79cb3bda437aea66", `{"palette":"Atlas","landform":"Seeded"}`, "", -1, "Sheet=L7;Terrain=Inland;Relief=Uplands;Settlement=Hamlet;Landmark=None;Palette=Atlas;Landform=Island;Rarity=Common", 8851, "be0c541431f6fabf50eac6aff61c74023d700fc9b07d9c38432edce7df03c675"},
	{"placed largest (map 29, B3)", "0a6c4f7913a7bdaa3253ba4d0f19ac31eb8a6d71a9d7be9cfcf8dcc1b3cce9c2", ``, "df2b7aa2412a5daf90b7dbb9a15d6566f340e9c20aac78c693e60976515b7406", 18, "Sheet=B3;Terrain=Coast;Relief=Mountains;Settlement=Village;Landmark=None;Palette=Survey;Landform=Mainland Coast;Rarity=Uncommon", 17660, "530330a849ba2ea1b6404f098e42ce84bdde29dc9566edf53df57b007c9e0d65"},
	{"placed cover (map 0, A12)", "93212ed7473b136f0bec7d359449346b03dc15723a65f936a915e1496505d13a", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 11, "Sheet=A12;Terrain=Inland;Relief=Uplands;Settlement=None;Landmark=Windmill;Palette=Survey;Landform=Inland Sea;Rarity=Uncommon", 10784, "062db0ed6b662d8c84c4f27d37d4720d2ea0526e3b2c1ed4cc15e21dbf566ce4"},
	{"placed cover (map 0, C5)", "f881af2024d69aa45ee211c1531e3175acaf2392ad168c00ce57a724b3165264", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 36, "Sheet=C5;Terrain=Coast;Relief=Lowland;Settlement=Hamlet;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 7642, "73819ac71524d4360b4dae92c3cdd56ce932ec2821a0303eb651ce643b9c46fa"},
	{"placed cover (map 0, C14)", "f17f47aab61c181dfc76ce83ce816f71fc1e79a72f36bd7a39a697f02c4cbee5", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 45, "Sheet=C14;Terrain=Coast;Relief=Hills;Settlement=Town;Landmark=Wreck;Palette=Survey;Landform=Inland Sea;Rarity=Rare", 11502, "e07ae66f4c95bd983f4edecd257a43c196622cd26d414d82588e2c8e79fee080"},
	{"placed cover (map 0, D3)", "ae855d513400a4898acb0eeeaa4aa9c861824ac2abd169bed2bac7ea650db0e5", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 50, "Sheet=D3;Terrain=Coast;Relief=Hills;Settlement=Port;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 13255, "a733ad7ff93fb6a7e24b1e6d6a2cccbd298ee45512744642dcddc84e02bafb2d"},
	{"placed cover (map 0, D5)", "f6d3a6b6a6cbddf03d025728022741fde406bb59c8c345679976900dc32778b0", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 52, "Sheet=D5;Terrain=Open Sea;Relief=Shoals;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 7614, "a0d8501c205836b122a000953027f7eaa494f3db4394f149d637ff851af29566"},
	{"placed cover (map 0, E6)", "e248b8f05f8d651c2456f79a7c92321914c45b1120b25015932652a650e53e3c", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 69, "Sheet=E6;Terrain=Open Sea;Relief=Open Water;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 5784, "bd44c5c6fa2ec3e42a5a38db34dfe613d758b23bbe365c57d85887d202f9f73c"},
	{"placed cover (map 0, G11)", "3f229a9bbee8fb9fbfe4130d0dfb32c031a9c4206991be291fe4ba568e04daab", ``, "6836640078cfa77b0f7e5134dac006c89c8dcdbca8839e3d579a9e0175ea813b", 106, "Sheet=G11;Terrain=Open Sea;Relief=Deep Water;Settlement=None;Landmark=None;Palette=Survey;Landform=Inland Sea;Rarity=Common", 5609, "ed38d4101168d08779e65dc48103bd160700f24e19c615724d2ec09938f2ace0"},
	{"placed cover (map 1, F7)", "2fe663d399468039d8d7da0816953538aed69af20fc63c57744d4af7822f922a", ``, "b092bccb52a1e657c2fea53f9f168d2018774b927df8022bb8f8708d063057e9", 86, "Sheet=F7;Terrain=Coast;Relief=Mountains;Settlement=Town;Landmark=Treasure;Palette=Survey;Landform=Island;Rarity=Mythic", 12684, "5c51f62ea47d9335a77f97b2cbcd7f93f0f7d5ef17d0e8bb1c9ee04366db8e9f"},
	{"placed cover (map 6, K10)", "a6c3e2c22ce68273f7d8b8ac360d699adf379cd0a45f6b95d8fc7ea0f7af5dc7", ``, "79f11c9ffbf5cb55a5f3506d8cf934e5abe178fdf88bb25ffeb423fbe5c71c47", 169, "Sheet=K10;Terrain=Lake;Relief=Hills;Settlement=Village;Landmark=None;Palette=Antique;Landform=Island;Rarity=Uncommon", 7196, "8033e443347e73fb3635a05d0316b4a396147da19e14a829a01061d29667fbd5"},
	{"placed cover (map 6, O10)", "e686fced2012ed3d25fff841d84f06014b391b7189e241052972e288870faf60", ``, "79f11c9ffbf5cb55a5f3506d8cf934e5abe178fdf88bb25ffeb423fbe5c71c47", 233, "Sheet=O10;Terrain=Islet;Relief=Lowland;Settlement=Port;Landmark=None;Palette=Antique;Landform=Island;Rarity=Rare", 9201, "a80e3fadff4055a7a75b8181e12dbe0fcedcdcc560ad97a949a96f843d87adcf"},
}

// fingerprint = sha256(Render(SampleInput())), the value core stores.
const fingerprint = "ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7"

// placement vectors (cid, salt, tid -> mapSeed, tile), also in the TS test.
var placements = []struct {
	cid, salt string
	tid       int64
	mapSeed   string
	tile      int
}{
	{"1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 1, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 53},
	{"1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 2, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 230},
	{"1", "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb", 256, "775e7e7a91a0903bffa50cef9b7d14d37c7bdbfe4aecd873c4baf4961940eabb", 57},
	{"7", "c556e229368ebf0f5288ff71c3bbcf8b5db1cdfdc494d368b216f7d61734716b", 1, "809f692ebae24f9c1438b5016ee38c8b2c9b985e871029445a1bdb058e14b0d2", 218},
	{"7", "c556e229368ebf0f5288ff71c3bbcf8b5db1cdfdc494d368b216f7d61734716b", 128, "809f692ebae24f9c1438b5016ee38c8b2c9b985e871029445a1bdb058e14b0d2", 138},
	{"42", "047f3cd6abf399265e32233063892cbefee7b992dd5861ba197dcb8c6508d85e", 77, "373793e820eb26cd1b76beb8b3b0b9234f2d4c479c740e0ae05a714c92c31da9", 255},
}

func sha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func traitString(ts []engine.Trait) string {
	parts := make([]string, len(ts))
	for i, t := range ts {
		parts[i] = t.Type + "=" + t.Value
	}
	return strings.Join(parts, ";")
}

func TestGoldenVectors(t *testing.T) {
	uassert.Equal(t, engine.SampleInput().Seed, golden[0].seed)
	for i := 0; i <= 7; i++ {
		uassert.Equal(t, engine.SampleSeed(i), golden[2+i].seed, "SampleSeed "+strconv.Itoa(i))
	}
	for _, g := range golden {
		uassert.NoError(t, ValidateParams(g.params), g.name)
		cfg := mustConfig(g.params)
		var svg string
		var ts []engine.Trait
		if g.tile < 0 {
			in := engine.SampleInput()
			in.Seed, in.Params = g.seed, g.params
			svg, ts = Render(in), Traits(in)
			p := Standalone(g.seed, cfg)
			uassert.Equal(t, g.seed, p.MapSeed, g.name)
		} else {
			p := Place{MapSeed: g.mapSeed, Tile: g.tile}
			svg, ts = SheetSVG(g.seed, cfg, p), SheetTraits(g.seed, cfg, p)
		}
		uassert.Equal(t, g.traits, traitString(ts), g.name)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
	}
}

func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	uassert.Equal(t, fingerprint, sha(svg))
	t.Logf("pafta fingerprint %s (%d B)", sha(svg), len(svg))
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
	uassert.NoError(t, engine.Conformance(authored{}, 6))
}

func TestManifest(t *testing.T) {
	m := Manifest()
	uassert.NoError(t, engine.ValidateManifest(authored{}.Manifest()))
	uassert.Equal(t, "Pafta", m.Name)
	uassert.Equal(t, 8, len(m.TraitTypes))
	ts := Traits(engine.SampleInput())
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	uassert.True(t, len(m.ParamsSchema) <= engine.MaxParamsSchema)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.False(t, m.Living)
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{"", DefaultParams}
	for _, p := range []string{"Seeded", "Survey", "Atlas", "Admiralty", "Antique"} {
		for _, l := range []string{"Seeded", "Island", "Archipelago", "Mainland Coast", "Inland Sea"} {
			ok = append(ok, `{"palette":"`+p+`","landform":"`+l+`"}`)
		}
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"palette":"Seeded"}`, `{"landform":"Seeded","palette":"Seeded"}`,
		`{"palette":"seeded","landform":"Seeded"}`, `{"palette":"Seeded","landform":"Coast"}`,
		DefaultParams + " ", " " + DefaultParams, `{"palette": "Seeded","landform":"Seeded"}`,
		`{"palette":"Seeded","landform":"Seeded","x":1}`, `{"palette":"Seeded","landform":"Seeded"}}`,
		`{"palette":"Seeded","landform":"Seeded"","x":"y"}`, `{"palette":"`, `{"palette":"}`, `{"palette":"a"b","landform":"Island"}`,
		`{"palette":"Survey","landform":"Island","landform":"Island"}`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "pafta: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "pafta: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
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

// Params pin the palette and the landform after every draw: the other
// traits of a placed sheet do not move with the palette, and the palette
// and landform traits follow the params.
func TestParamsPin(t *testing.T) {
	p := Place{MapSeed: golden[len(golden)-1].mapSeed, Tile: golden[len(golden)-1].tile}
	seed := golden[len(golden)-1].seed
	base := SheetTraits(seed, Defaults(), p)
	for i, name := range []string{"Survey", "Atlas", "Admiralty", "Antique"} {
		cfg := Defaults()
		cfg.Palette = i
		got := SheetTraits(seed, cfg, p)
		uassert.Equal(t, name, got[5].Value)
		got[5] = base[5]
		uassert.Equal(t, traitString(base), traitString(got))
	}
	cfg := mustConfig(`{"palette":"Seeded","landform":"Inland Sea"}`)
	uassert.Equal(t, "Inland Sea", SheetTraits(seed, cfg, p)[6].Value)
}

// Placement is core's post-reveal assignment: the map seed and the sheet of
// every token come from the salt.
func TestPlacementVectors(t *testing.T) {
	for _, v := range placements {
		p := Placement(v.cid, v.tid, v.salt)
		uassert.Equal(t, v.mapSeed, p.MapSeed, v.cid)
		uassert.Equal(t, v.tile, p.Tile, v.cid)
		uassert.Equal(t, MapSeed(v.cid, v.salt), p.MapSeed)
	}
}

// Every collection's 256 tokens take the 256 sheets exactly once.
func TestPlacementIsABijection(t *testing.T) {
	salt := sha("bijection")
	seen := make([]bool, Sheets)
	for tid := int64(1); tid <= Sheets; tid++ {
		p := Placement("9", tid, salt)
		uassert.True(t, p.Tile >= 0 && p.Tile < Sheets)
		uassert.False(t, seen[p.Tile], "tile taken twice: "+strconv.Itoa(p.Tile))
		seen[p.Tile] = true
	}
}

// Without the salt nothing is fixed: across 64 salts token 1 lands on many
// different sheets and every salt gives a different map.
func TestPlacementDependsOnTheSalt(cur realm, t *testing.T) {
	tiles := map[int]bool{}
	maps := map[string]bool{}
	for i := 0; i < 64; i++ {
		p := Placement("9", 1, sha("salt|"+strconv.Itoa(i)))
		tiles[p.Tile] = true
		maps[p.MapSeed] = true
	}
	uassert.Equal(t, 64, len(maps))
	uassert.True(t, len(tiles) >= 48, "distinct tiles of token 1: "+strconv.Itoa(len(tiles)))
	// another collection id with the same salt is another map
	uassert.True(t, Placement("9", 1, sha("x")).MapSeed != Placement("10", 1, sha("x")).MapSeed)
	uassert.PanicsContains(t, cur, "1..256", func() { Placement("9", 0, sha("x")) })
	uassert.PanicsContains(t, cur, "1..256", func() { Placement("9", 257, sha("x")) })
}

// Seams: neighbouring sheets compute the same global lattice on their shared
// edge (incl. the one-cell margin the strokes use), for every one of the 480
// interior edges of two maps. The rendered geometry along every edge is
// compared in the TS twin's test (byte-identical output).
func TestSeamlessLattice(t *testing.T) {
	for _, ms := range []string{sha("seam|a"), sha("seam|b")} {
		for _, cfg := range []Config{Defaults(), {Palette: -1, Landform: lfCoast}} {
			mi := mapInfoOf(ms, cfg)
			lat := make([][]int, Sheets)
			for tile := 0; tile < Sheets; tile++ {
				lat[tile] = relief(mi, tile%Side, tile/Side)
			}
			edges := 0
			for tile := 0; tile < Sheets; tile++ {
				sx, sy := tile%Side, tile/Side
				a := lat[tile]
				if sx+1 < Side {
					b := lat[tile+1]
					for j := -1; j <= cG+1; j++ {
						for d := -1; d <= 1; d++ {
							if a[at(cG+d, j)] != b[at(d, j)] {
								t.Fatal("vertical seam " + SheetCode(tile) + "|" + SheetCode(tile+1) + " j=" + strconv.Itoa(j))
							}
						}
					}
					edges++
				}
				if sy+1 < Side {
					b := lat[tile+Side]
					for i := -1; i <= cG+1; i++ {
						for d := -1; d <= 1; d++ {
							if a[at(i, cG+d)] != b[at(i, d)] {
								t.Fatal("horizontal seam " + SheetCode(tile) + "|" + SheetCode(tile+Side) + " i=" + strconv.Itoa(i))
							}
						}
					}
					edges++
				}
			}
			uassert.Equal(t, 480, edges)
		}
	}
}

// The art never depends on anything but (token seed, params, place): the
// same seed on two sheets differs, two seeds on one sheet share the terrain.
func TestTokenSeedOnlyDecoratesTheSheet(t *testing.T) {
	p := Place{MapSeed: sha("deco"), Tile: 119}
	a := survey(sha("tok|a"), Defaults(), p)
	b := survey(sha("tok|b"), Defaults(), p)
	uassert.Equal(t, a.terrain, b.terrain)
	uassert.Equal(t, a.relief, b.relief)
	for k := range a.e {
		if a.e[k] != b.e[k] {
			t.Fatal("terrain moved with the token seed")
		}
	}
}

func TestAllowlistAndSizes(t *testing.T) {
	m := authored{}.Manifest()
	var sizes []int
	check := func(svg, what string) {
		uassert.NoError(t, engine.CheckSVG(m, svg), what)
		sizes = append(sizes, len(svg))
	}
	for i := 0; i < 16; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(300 + i)
		check(Render(in), in.Seed)
	}
	ms := sha("allow|map")
	for i := 0; i < 16; i++ {
		tile := (i * 37) % Sheets
		cfg := Config{Palette: i % 4, Landform: (i / 4) % 4}
		check(SheetSVG(sha("allow|"+strconv.Itoa(i)), cfg, Place{MapSeed: ms, Tile: tile}), "placed "+strconv.Itoa(i))
	}
	for _, g := range golden {
		uassert.True(t, g.size <= MaxSVGBytes/3*2, g.name)
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d max %d", n, sizes[0], sizes[n/2], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 20000, "max "+strconv.Itoa(sizes[n-1]))
}

// A whole collection of 256 sheets: distinct sheet codes, the traits of
// one map, and the rare terrains really are rare.
func TestOneCollectionsTraits(t *testing.T) {
	ms := sha("collection|map")
	codes := map[string]bool{}
	counts := map[string]int{}
	for tile := 0; tile < Sheets; tile++ {
		ts := SheetTraits(sha("collection|"+strconv.Itoa(tile)), Defaults(), Place{MapSeed: ms, Tile: tile})
		codes[ts[0].Value] = true
		counts["t:"+ts[1].Value]++
		counts["p:"+ts[5].Value]++
		counts["l:"+ts[6].Value]++
	}
	uassert.Equal(t, Sheets, len(codes))
	pal, lf := 0, 0
	for k := range counts {
		if strings.HasPrefix(k, "p:") {
			pal++
		}
		if strings.HasPrefix(k, "l:") {
			lf++
		}
	}
	// palette and landform belong to the map, never to the token
	uassert.Equal(t, 1, pal)
	uassert.Equal(t, 1, lf)
	t.Logf("terrain: open sea %d, coast %d, inland %d, islet %d, lake %d", counts["t:Open Sea"], counts["t:Coast"],
		counts["t:Inland"], counts["t:Islet"], counts["t:Lake"])
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}
