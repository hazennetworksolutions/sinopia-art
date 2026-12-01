package cantiere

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

// Golden vectors: name | seed | params | TokenID | traits | len(SVG) |
// sha256(SVG). Asserted unchanged by frontend/src/engines/cantierev2.test.ts
// (the TS twin) and matched by a Go transliteration over 3,000 renders.
var golden = []struct {
	name, seed, params, tid, traits string
	size                            int
	sha                             string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=7 storeys;Rarity=Rare", 16490, "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"plan\":\"Seeded\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "0", "Plan=Hill Town;Material=Basalt;Light=Noon;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=7 storeys;Rarity=Rare", 16490, "4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Plan=Coast;Material=Basalt;Light=Evening;Scaffolding=None;Landmark=Twin Towers;Event=None;Tallest=6 storeys;Rarity=Rare", 14276, "79988d3af1f431e244ef8e4bf9dd443c7e027f77f3a76c19489a7eb9b880d299"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Plan=Hill Town;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 16746, "9f0e7b2284e221bc0aa94f8d3587b1aeb5e1a32cc608dc12da18b30759285042"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Legendary", 20781, "981470d694112b63bc3a165a5e6ec367a6819a8266cda0efe5603780d5398515"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15342, "0c5033c2dd4a3311416d3164a7f12c02315c575579fcee8263eec6d609a4053b"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Plan=Coast;Material=Travertine;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=Festival;Tallest=6 storeys;Rarity=Uncommon", 15515, "8d24f1a88936fc3c49828b2dfc3855e7e5454f01552e3228db2441383ad462f6"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Plan=Terraces;Material=Whitewash;Light=Noon;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 16493, "0ef26ef750a907a509d7ea6b46ee421722f6b5a93193bda5a0481e2093ccdd4b"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Plan=Terraces;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 16334, "6aec7d3bd98e10f28d4f79ad886c710f874d8e4223d2ab9ae403655ff79c0100"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Plan=Hill Town;Material=Painted Plaster;Light=Noon;Scaffolding=None;Landmark=Tower;Event=None;Tallest=6 storeys;Rarity=Common", 19504, "de467df986b34bf3ccce1fa002ec184319a842e3668917f70f0b1f409ec9e23c"},
	{"SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Plan=Hill Town;Material=Basalt;Light=Evening;Scaffolding=Heavy;Landmark=Bell Tower;Event=Fog;Tallest=5 storeys;Rarity=Rare", 15133, "90873bd7e9713c6d3dc0942bc9c9e373b76bd17eb61ab495ba1e4eef60b6530a"},
	{"SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Plan=Terraces;Material=Travertine;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=Fog;Tallest=7 storeys;Rarity=Rare", 17162, "3b244ab69897f7b53ad98f3136c6fad07701072d0fd6873fae891ca2b7af0126"},
	{"SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Plan=Hill Town;Material=Tufa;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=None;Tallest=5 storeys;Rarity=Common", 16022, "bddce99a6b966ac5de69bc58c25ce63166ceeaa43fea2405f271be22abff6cc8"},
	{"SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Plan=Terraces;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Dome;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 16150, "660f3fa0dd1791956c67502b2e64e874c75c4e3b18b2655138b29a5247e759ab"},
	{"SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Plan=Coast;Material=Painted Plaster;Light=Morning;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Common", 17446, "d6af3fe3a2326e10fc785455f1a413db1cbf2da30ff5af64bae2004a4d76b501"},
	{"SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Plan=Hill Town;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Twin Towers;Event=None;Tallest=6 storeys;Rarity=Uncommon", 17803, "33030708c15a1405be1510eb901ec9d6db202021dbf1cca6592a24dec12e5255"},
	{"SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=Heavy;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 15883, "053a29a142d936a488fd7d8480bd3aefefc9632937589ff3434989030cdc4103"},
	{"SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Plan=Terraces;Material=Brick;Light=Night;Scaffolding=None;Landmark=Dome;Event=None;Tallest=4 storeys;Rarity=Uncommon", 16030, "1bf0c0ae9e486bb77fa24feadb6e3776dcfe87c98f9fdbff21db6e465db2a86a"},
	{"SampleSeed(6269) largest, Hill Town", "9ae37b24fdefb7ee7aae24b90fe75e057ed46538cc283e347a09a8b39073b08d", "", "10000", "Plan=Hill Town;Material=Painted Plaster;Light=Evening;Scaffolding=Heavy;Landmark=Tower;Event=Festival;Tallest=6 storeys;Rarity=Uncommon", 22131, "7a7cda5f47a9fa47743c85716267eaac5a08f7dc99d5d112955f9c9e481cd8d1"},
	{"SampleSeed(2657) largest Coast", "273663e98819d1e61e03c87855adeee3672bba5618fa66d9e769cea64cc14ec6", "", "2657", "Plan=Coast;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Tower;Event=Festival;Tallest=4 storeys;Rarity=Rare", 20578, "727406596590430e39c88d79c7e2d8279d5824313e32dc878dff3e90aef9ef9c"},
	{"SampleSeed(681) largest Citadel", "7a6d5a473e88b26d144c6bca3c27f31264ef2fe0d4ec617781a7d4828f14038c", "", "681", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Bell Tower;Event=Festival;Tallest=6 storeys;Rarity=Legendary", 21532, "b58e9e30cefb5c97b29553551945c87c9760e6d45c3dbaf0ce7e196d25bf7c1e"},
	{"SampleSeed(9715) largest Terraces", "2c418917e0326778e46e767601b1da41268ecd64c1f91b5c633c73cc62fa182e", "", "9715", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Twin Towers;Event=Birds;Tallest=7 storeys;Rarity=Legendary", 21873, "abfbc218b054e3aa29fae4975d4973d5e71708c3866800b6ca388652401f637b"},
	{"SampleSeed(8759) largest Ruin", "eaf77f38fadd960f28a23c842d21c633aaf1f85cccf3a7ea3ae767b1ca5ef57a", "", "8759", "Plan=Ruin;Material=Painted Plaster;Light=Evening;Scaffolding=Some;Landmark=Twin Towers;Event=Birds;Tallest=6 storeys;Rarity=Legendary", 19835, "6851029583ddac170d9c39f93445fa80c817e0be9b22a791bd435d0e24ec285b"},
	{"SampleSeed(5364) largest Courtyard", "b42795e17cbc71374260fa917750d7d841435328cdb7fa483a637e2e91584535", "", "5364", "Plan=Courtyard;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Dome;Event=Crane;Tallest=5 storeys;Rarity=Rare", 21344, "5c7a073febc697489cc42003344ebc574dfcc2889ac920c85f9392071770281a"},
	{"SampleSeed(356) largest with params", "7d7a6f01751dd64c702f739b8776912ffe9525b3ce0956c918bfaa8020559f14", "{\"plan\":\"Terraces\",\"material\":\"Painted Plaster\",\"light\":\"Night\"}", "10000", "Plan=Terraces;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Twin Towers;Event=Crane;Tallest=7 storeys;Rarity=Legendary", 22345, "46432b467cec0303c3c0af4902ac6975d512f5dac66875596e9c8c5560abd134"},
	{"SampleSeed(24) Crane", "9e5d67e3fc44c83823d02b847361689b0b149aa71ba405af82224ed6405e5e3a", "", "24", "Plan=Citadel;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Dome and Bell Tower;Event=Crane;Tallest=5 storeys;Rarity=Legendary", 18714, "3cb77ed60cb6600f3bd9fc9ed8e0feeee4ea5c78839b3f8b5bd9c3b9c7c6b0fa"},
	{"SampleSeed(26) Festival at night", "ef9201ac7e6c6cef8d9e510289b1ca1ce61e7b5a98221204a1b12ec44184aebb", "", "26", "Plan=Coast;Material=Tufa;Light=Night;Scaffolding=Some;Landmark=Dome and Bell Tower;Event=Festival;Tallest=7 storeys;Rarity=Legendary", 15613, "a59f2352944ed894a1411489ac53e0a21e37e2ed4c65712df094842becb63fc5"},
	{"SampleSeed(104) Ruin at night", "04da7a376ce82a2bba3e9ea112ed17e26f1d38317387bee0519babdbd107ecc7", "", "104", "Plan=Ruin;Material=Brick;Light=Night;Scaffolding=Heavy;Landmark=Dome;Event=None;Tallest=6 storeys;Rarity=Legendary", 14092, "5b0201db403328cbae1030689297d9461217364826aa8ca9acb2a30ea1f4c8ed"},
	{"SampleSeed(50) Twin Towers citadel", "3b509b3433f058c714d5256b609fa1cdb248813b5c1689fcfdfae5347bd84952", "", "50", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Some;Landmark=Twin Towers;Event=None;Tallest=5 storeys;Rarity=Legendary", 20233, "a6bdf1f74ceb44577e1a43c142619d2734e21ff216ea520d5148cff3bdb9d77b"},
	{"SampleSeed(33) Mythic", "43c853eed0161359b470880cb6440fecc583c3913bc7a8aade1f2eadfade9406", "", "33", "Plan=Citadel;Material=Painted Plaster;Light=Night;Scaffolding=Heavy;Landmark=Tower;Event=Fog;Tallest=7 storeys;Rarity=Mythic", 20426, "10711dfa4f5f064d33570039dfbde152db8fe54ba6e2b19f5a74cd906cbf83f8"},
	{"SampleSeed(21) Birds on the coast", "639779c3d3beae79b82e8a54be865421db0944cc773788a52c1b409fbc7d7d32", "", "21", "Plan=Coast;Material=Travertine;Light=Evening;Scaffolding=Some;Landmark=Dome;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 15556, "430d3f2636a21c1d9c5423a922bccd295e71e9aa1a44415ed52b59b02539177e"},
	{"SampleSeed(186) Fog, dome and bell tower", "ba1c2e46d2d7bacb6a6281e4b50331c8370af02da2aee496ae967b5a1b7f57be", "", "186", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Dome and Bell Tower;Event=Fog;Tallest=7 storeys;Rarity=Uncommon", 16098, "14abdc77549ef2de51a8fa583e99b934836000fd3f6c28759876ccdd67bdf96c"},
	{"SampleSeed(342) 3 storeys", "db04218fa7c0b518f7faaa55c733a5150afa27d738d5a54a2840008f66eb9a6c", "", "342", "Plan=Ruin;Material=Whitewash;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=Festival;Tallest=3 storeys;Rarity=Rare", 14618, "a033e0dbce2003fd826dbff5c3d9380a515f912e6f05316a1a7020f138f347b0"},
	{"empty seed", "", "", "1", "Plan=Terraces;Material=Painted Plaster;Light=Noon;Scaffolding=None;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 19758, "c5328f3c4e7eab98b96e7afffa8b4a06a07fa6b766bf77b05bbd390651771fb7"},
	{"non-hex seed", "çü|cantiere", "", "2", "Plan=Terraces;Material=Brick;Light=Evening;Scaffolding=Some;Landmark=Tower;Event=Birds;Tallest=7 storeys;Rarity=Uncommon", 16358, "34a49470b95b7d07640699cb25e224dec82a9cfb5c3135a491a2c169d9d318a5"},
	{"tokenID 99999", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "99999", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15350, "741cbb707345af8b401c9d4540b25c27c094369f69d71eb82920a3ae13a7c815"},
	{"tokenID 100000 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "100000", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"},
	{"tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"},
	{"tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15340, "a5a82fd7210e2b11b1d87f10c7343a7a9c7cde4bf1f8d1e176d0aec181419f67"},
	{"tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Plan=Hill Town;Material=Whitewash;Light=Morning;Scaffolding=None;Landmark=Bell Tower;Event=None;Tallest=7 storeys;Rarity=Common", 15344, "2dbaafd3d58c6e3c95dfedb22f7c31b399cd3bd40c14b3ef90885be59687619f"},
	{"params {\"plan\":\"Coast\",\"material\":\"Basalt\",\"light\":\"Night\"}", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"plan\":\"Coast\",\"material\":\"Basalt\",\"light\":\"Night\"}", "5", "Plan=Coast;Material=Basalt;Light=Night;Scaffolding=Some;Landmark=Dome;Event=None;Tallest=7 storeys;Rarity=Common", 15141, "53321e517153aafe0a62eb803aaecf3f82e38be3724a595f1ee6704e79ab762e"},
	{"params {\"plan\":\"Citadel\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"plan\":\"Citadel\",\"material\":\"Seeded\",\"light\":\"Seeded\"}", "6", "Plan=Citadel;Material=Tufa;Light=Morning;Scaffolding=Some;Landmark=Bell Tower;Event=None;Tallest=6 storeys;Rarity=Common", 17653, "9c650d5d38e5a70633b556a77521968bd01f06736cde73f169cc12b0065ec50f"},
	{"params {\"plan\":\"Seeded\",\"material\":\"Whitewash\",\"light\":\"Seeded\"}", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"plan\":\"Seeded\",\"material\":\"Whitewash\",\"light\":\"Seeded\"}", "7", "Plan=Hill Town;Material=Whitewash;Light=Noon;Scaffolding=None;Landmark=Tower;Event=None;Tallest=6 storeys;Rarity=Common", 15805, "a1c764040708af4e4f95276b228d99c4900c4010b27b462d34934cc73e3025b9"},
	{"params {\"plan\":\"Ruin\",\"material\":\"Brick\",\"light\":\"Evening\"}", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"plan\":\"Ruin\",\"material\":\"Brick\",\"light\":\"Evening\"}", "8", "Plan=Ruin;Material=Brick;Light=Evening;Scaffolding=Heavy;Landmark=Bell Tower;Event=Fog;Tallest=4 storeys;Rarity=Uncommon", 13947, "c73d87f9f6ddcdd1e99d7730972e9111707a3aa605036dc0a03006ca378d4148"},
	{"params {\"plan\":\"Courtyard\",\"material\":\"Travertine\",\"light\":\"Morning\"}", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"plan\":\"Courtyard\",\"material\":\"Travertine\",\"light\":\"Morning\"}", "9", "Plan=Courtyard;Material=Travertine;Light=Morning;Scaffolding=Heavy;Landmark=Dome;Event=Fog;Tallest=7 storeys;Rarity=Uncommon", 16682, "2c3335a3072e21ad919797d13b3f3feda6f6f21d717b033c1ecc0537470f74a6"},
	{"params {\"plan\":\"Hill Town\",\"material\":\"Painted Plaster\",\"light\":\"Noon\"}", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "{\"plan\":\"Hill Town\",\"material\":\"Painted Plaster\",\"light\":\"Noon\"}", "10", "Plan=Hill Town;Material=Painted Plaster;Light=Noon;Scaffolding=Some;Landmark=Tower;Event=None;Tallest=5 storeys;Rarity=Common", 20097, "9b569ee0e67aded6d80ab5ce788d723808c9b11812e87ec3b243b27033dc583f"},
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
	for i := 0; i < 16; i++ {
		uassert.Equal(t, engine.SampleSeed(i), golden[2+i].seed, "SampleSeed "+strconv.Itoa(i))
	}
	for _, g := range golden {
		uassert.NoError(t, ValidateParams(g.params), g.name)
		in := engine.SampleInput()
		in.Seed, in.Params, in.TokenID = g.seed, g.params, g.tid
		uassert.Equal(t, g.traits, traitString(Traits(in)), g.name)
		uassert.Equal(t, g.traits, TraitString(g.seed, g.params), g.name)
		svg := Render(in)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
	}
}

// The fingerprint core stores: sha256(Render(SampleInput())).
func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	fp := sha(svg)
	t.Logf("cantiere v2 fingerprint %s (%d bytes)", fp, len(svg))
	uassert.Equal(t, golden[0].sha, fp)
}

func TestFloorDiv(t *testing.T) {
	cases := [][3]int{{-7, 5, -2}, {7, 5, 1}, {-10, 5, -2}, {0, 5, 0}, {-1, 10, -1}, {-26, 2, -13}, {13, 10, 1}}
	for _, c := range cases {
		uassert.Equal(t, c[2], fdiv(c[0], c[1]))
	}
}

func TestTavNumber(t *testing.T) {
	cases := map[string]int{"0": 0, "1": 1, "42": 42, "0042": 42, "10000": 10000, "99999": 99999, "100000": 0,
		"100001": 1, "": 0, "c/7": 0, "-5": 0, "1e3": 0, " 7": 0, "99999999999999999999999": 99999}
	for s, want := range cases {
		uassert.Equal(t, want, TavNumber(s), s)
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
	uassert.NoError(t, engine.Conformance(authored{}, 8))
}

func TestManifest(t *testing.T) {
	m := Manifest()
	uassert.Equal(t, "Cantiere · Kasaba Dili", m.Name)
	uassert.Equal(t, "2.0.0", m.Version)
	uassert.Equal(t, "CC-BY-NC-4.0", m.License)
	uassert.Equal(t, engine.KindSVG, m.Kind)
	uassert.False(t, m.Living)
	uassert.Equal(t, 8, len(m.TraitTypes))
	uassert.True(t, len(m.ParamsSchema) <= engine.MaxParamsSchema)
	uassert.True(t, len(m.Description) <= engine.MaxDescLen)
	ts := Traits(engine.SampleInput())
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
	for _, table := range [][]option{plans, materials, lights, scaffolds, landmarks, events} {
		total := 0
		for _, o := range table {
			total += o.weight
			uassert.True(t, len(o.name) <= engine.MaxTraitLen, o.name)
		}
		uassert.Equal(t, 100, total)
	}
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{
		"",
		DefaultParams,
		`{"plan":"Citadel","material":"Basalt","light":"Night"}`,
		`{"plan":"Seeded","material":"Painted Plaster","light":"Seeded"}`,
		`{"plan":"Hill Town","material":"Seeded","light":"Evening"}`,
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"plan":"Seeded"}`,
		DefaultParams + " ",
		" " + DefaultParams,
		`{"plan":"Seeded","material":"Seeded","light":"Seeded","x":1}`,
		`{"plan": "Seeded","material":"Seeded","light":"Seeded"}`,
		`{"material":"Seeded","plan":"Seeded","light":"Seeded"}`,
		`{"plan":"seeded","material":"Seeded","light":"Seeded"}`,
		`{"plan":"Village","material":"Seeded","light":"Seeded"}`,
		`{"plan":"Seeded","material":"Marble","light":"Seeded"}`,
		`{"plan":"Seeded","material":"Seeded","light":"Dusk"}`,
		`{"plan":"Hill\u0020Town","material":"Seeded","light":"Seeded"}`,
		`{"plan":"Seeded","material":"Seeded","light":"Seeded"}}`,
		`{"plan":"Seeded","material":"Seeded","light":"Seeded"`,
		`{"plan":"Any","material":"Any","light":"Any","scaffold":true}`, // v1 params
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "cantierev2: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "cantierev2: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
}

func TestDefaultParamsRenderLikeEmpty(t *testing.T) {
	for i := 0; i < 3; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		empty := Render(in)
		in.Params = DefaultParams
		uassert.Equal(t, empty, Render(in))
	}
}

// Pinned traits follow params and score nothing; the scaffolding, landmark
// and event of a seed never move.
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"plan":"Coast","material":"Brick","light":"Night"}`)
	uassert.NoError(t, err)
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Coast", got.Plan)
		uassert.Equal(t, "Brick", got.Material)
		uassert.Equal(t, "Night", got.Light)
		uassert.Equal(t, base.Scaffolding+base.Landmark+base.Event, got.Scaffolding+got.Landmark+got.Event)
		uassert.True(t, got.Score <= base.Score)
	}
}

// The token number only moves the title block and the <desc>; the traits
// never depend on it.
func TestTokenIDOnlyChangesTitle(t *testing.T) {
	in := engine.SampleInput()
	in.Seed = engine.SampleSeed(3)
	in.TokenID = "1"
	a := Render(in)
	ta := traitString(Traits(in))
	in.TokenID = "2"
	b := Render(in)
	uassert.Equal(t, ta, traitString(Traits(in)))
	uassert.NotEqual(t, a, b)
	uassert.True(t, strings.Contains(a, "CANTIERE · TAV. 1<"))
	uassert.True(t, strings.Contains(b, "Tav. 2.</desc>"))
	uassert.Equal(t, strings.Replace(a, "TAV. 1<", "TAV. 2<", 1), strings.Replace(b, "Tav. 2.", "Tav. 1.", 1))
	in.TokenID = "100001"
	uassert.Equal(t, a, Render(in))
	in.TokenID = "0"
	uassert.True(t, strings.Contains(Render(in), "CANTIERE · PROVA<"))
}

// Every trait is visible: the plan's parcels, the scaffolding sites, the
// landmark, the event and the light are in the picture.
func TestVisibleLayersMatchTraits(t *testing.T) {
	landmarkKind := map[string][]int{"Bell Tower": {kBell}, "Dome": {kDome}, "Tower": {kTower},
		"Dome and Bell Tower": {kDome, kBell}, "Twin Towers": {kTower, kTower}}
	for i := 0; i < 40; i++ {
		seed := engine.SampleSeed(i)
		d := deriveDraw(seed, Defaults())
		tw := buildTown(seed, d)
		tr := traitsOf(d, tw)
		cnt := make([]int, 10)
		for _, k := range tw.kind {
			uassert.True(t, k >= 0 && k <= kWater, seed)
			cnt[k]++
		}
		need := map[string]int{"None": 0, "Some": 1, "Heavy": 3}[tr.Scaffolding]
		uassert.True(t, cnt[kSite] >= need, "sites "+seed)
		if tr.Scaffolding == "None" {
			uassert.Equal(t, 0, cnt[kSite], seed)
		}
		for _, k := range landmarkKind[tr.Landmark] {
			uassert.True(t, cnt[k] > 0, "landmark "+seed)
		}
		if tr.Landmark != "Bell Tower" && tr.Landmark != "Dome and Bell Tower" {
			uassert.Equal(t, 0, cnt[kBell], seed)
		}
		if tr.Landmark != "Dome" && tr.Landmark != "Dome and Bell Tower" {
			uassert.Equal(t, 0, cnt[kDome], seed)
		}
		uassert.Equal(t, tr.Plan == "Coast", cnt[kWater] > 0, seed)
		uassert.Equal(t, tr.Plan == "Citadel", cnt[kWall] > 0, seed)
		art := SVG(seed, Defaults(), "5")
		uassert.Equal(t, cnt[kSite] > 0, strings.Contains(art, `stroke-width="1.3"`), "scaffold "+seed)
		uassert.Equal(t, cnt[kDome] > 0, strings.Contains(art, "a34 34 0 0 1 68 0"), "dome "+seed)
		uassert.Equal(t, cnt[kBell] > 0, strings.Contains(art, "v-10l6 3v10z"), "bell "+seed)
		uassert.Equal(t, tr.Event == "Crane", strings.Contains(art, `stroke-width="2.5"`), "crane "+seed)
		uassert.Equal(t, tr.Event == "Festival", strings.Contains(art, `fill="#e8473a"`), "festival "+seed)
		uassert.Equal(t, tr.Event == "Fog", strings.Contains(art, `fill="url(#fg)"`), "fog "+seed)
		uassert.Equal(t, tr.Event == "Birds", strings.Contains(art, `stroke-width="1.4"`), "birds "+seed)
		uassert.Equal(t, tr.Light == "Night" && tr.Plan != "Ruin", strings.Contains(art, `fill="#ffd36a"`), "lit "+seed)
		uassert.True(t, strings.Contains(art, `viewBox="0 0 704 704"`))
		uassert.True(t, strings.Contains(art, "<desc>"+tr.Plan+" in "))
	}
}

// The platform allowlist (engine.CheckSVG -> safe.AssertSVG) over 40 default
// seeds plus every plan under painted plaster at night and basalt at noon.
func TestAllowlistAndSizes(t *testing.T) {
	m := authored{}.Manifest()
	var sizes []int
	check := func(seed, params, tid string) {
		in := engine.SampleInput()
		in.Seed, in.Params, in.TokenID = seed, params, tid
		svg := Render(in)
		uassert.NoError(t, engine.CheckSVG(m, svg), seed+" "+params)
		sizes = append(sizes, len(svg))
	}
	for i := 0; i < 40; i++ {
		check(engine.SampleSeed(i), "", strconv.Itoa(i*251))
	}
	for _, p := range []string{"Hill Town", "Terraces", "Courtyard", "Coast", "Citadel", "Ruin"} {
		check(engine.SampleSeed(3000), `{"plan":"`+p+`","material":"Painted Plaster","light":"Night"}`, "10000")
		check(engine.SampleSeed(3001), `{"plan":"`+p+`","material":"Basalt","light":"Noon"}`, "99999")
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d p99 %d max %d", n, sizes[0], sizes[n/2], sizes[n*99/100], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 23000, "max "+strconv.Itoa(sizes[n-1]))
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Over 1000 sample seeds every table entry is drawn and the tiers land on
// the TS twin's count (Common 327 / Uncommon 374 / Rare 231 / Legendary 60 /
// Mythic 8).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	tiers := map[string]int{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{tr.Plan, tr.Material, tr.Light, "s:" + tr.Scaffolding, tr.Landmark, "e:" + tr.Event} {
			counts[v]++
		}
		tiers[tr.Rarity]++
	}
	for _, o := range plans {
		uassert.True(t, counts[o.name] > 0, "never drawn: "+o.name)
	}
	for _, table := range [][]option{materials, lights, landmarks} {
		for _, o := range table {
			uassert.True(t, counts[o.name] > 0, "never drawn: "+o.name)
		}
	}
	for _, o := range scaffolds {
		uassert.True(t, counts["s:"+o.name] > 0, "never drawn: "+o.name)
	}
	for _, o := range events {
		uassert.True(t, counts["e:"+o.name] > 0, "never drawn: "+o.name)
	}
	t.Logf("tiers over 1000 seeds: Common %d Uncommon %d Rare %d Legendary %d Mythic %d",
		tiers["Common"], tiers["Uncommon"], tiers["Rare"], tiers["Legendary"], tiers["Mythic"])
	uassert.Equal(t, 327, tiers["Common"])
	uassert.Equal(t, 374, tiers["Uncommon"])
	uassert.Equal(t, 231, tiers["Rare"])
	uassert.Equal(t, 60, tiers["Legendary"])
	uassert.Equal(t, 8, tiers["Mythic"])
}
