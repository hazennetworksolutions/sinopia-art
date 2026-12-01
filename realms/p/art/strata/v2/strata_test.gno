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

// Golden vectors: name | seed | params | TokenID | traits | len(SVG) |
// sha256(SVG). Asserted unchanged by frontend/src/engines/stratav2.test.ts
// (the TS twin) and matched by a Go transliteration of this file over
// 3,000 renders (default and params, hex and non-hex seeds).
var golden = []struct {
	name, seed, params, tid, traits string
	size                            int
	sha                             string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Era=Chalk Sea;Event=None;Fossil=Fish;Intrusion=Vein Swarm;Folding=Contorted;Tectonics=One Fault;Surface=Meadow;Rarity=Rare", 13214, "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"era\":\"Seeded\",\"folding\":\"Seeded\",\"surface\":\"Seeded\"}", "0", "Era=Chalk Sea;Event=None;Fossil=Fish;Intrusion=Vein Swarm;Folding=Contorted;Tectonics=One Fault;Surface=Meadow;Rarity=Rare", 13214, "93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Era=Chalk Sea;Event=None;Fossil=None;Intrusion=None;Folding=Contorted;Tectonics=Two Faults;Surface=Bare Rock;Rarity=Uncommon", 10696, "6e56e86020e4baff7d8e585b53d2886fff1e7127aa7507121c8610845c7418cd"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Era=Volcanic Arc;Event=Oil Trap;Fossil=None;Intrusion=None;Folding=Flat;Tectonics=Undisturbed;Surface=Snow;Rarity=Uncommon", 10605, "63a743cecfcffbffabab25a1de8362140546535a562219543241ac7f7614d5a5"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Era=Red Beds;Event=Oil Trap;Fossil=None;Intrusion=Dike & Sill;Folding=Folded;Tectonics=Two Faults;Surface=Forest;Rarity=Rare", 10543, "20849460ee0698779748802ff0bc94e74f8c7f43b009b3a09c692840be92c3e5"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "323bdcf80ec430d18d9660e4a0de6292b1f0f0f8f1129af177e6b71541576103"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Era=Volcanic Arc;Event=None;Fossil=Fish;Intrusion=Dike;Folding=Gentle;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Common", 10307, "f489c20c43ac40dbcecb0a07182c40b0b330e6e35f5a29d6929c980ea677e4ba"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Era=Volcanic Arc;Event=None;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=One Fault;Surface=Bare Rock;Rarity=Common", 12975, "3cfec58992d311f3798b0a4626fd9095462d1b4ce373712f36c08cda7e496ac8"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Era=Red Beds;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=Unconformity;Surface=Snow;Rarity=Common", 12057, "af46795425f9ca1b8c6b62e3e3f3ac388b0436cdd83b2711c38b24a3228f4f0e"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Era=Desert Dunes;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 12151, "cd2988566b70f70350d3dbc8a28f665bd7daf35b15497381df093b0e4ffa2f8e"},
	{"SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Era=Red Beds;Event=None;Fossil=Leaf;Intrusion=Sill;Folding=Contorted;Tectonics=Unconformity + One Fault;Surface=Snow;Rarity=Uncommon", 13165, "3c976034d5db52d18c638730e9aad1ec57c2565f3315519a69e169dae3839ed9"},
	{"SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Era=Desert Dunes;Event=None;Fossil=Leaf;Intrusion=Dike & Sill;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Uncommon", 12908, "45f3529ab3975561067a152d651e047a287f470ea44a1faa83ea29c1d9de24f5"},
	{"SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Era=Coal Age;Event=Aquifer;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=One Fault;Surface=Forest;Rarity=Uncommon", 12066, "7b029ba6a803a12473e3bc3c7a57bbdacf79988a97b0254f4a4f93c0dd45aa05"},
	{"SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Era=Coal Age;Event=None;Fossil=Sea Urchin;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 13040, "5dea4ed07848c38652e381cacd68b85a747f4da937566629c4d4f07047dd95d7"},
	{"SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=Dike;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 12266, "efac4bf75c5947b1b8b845ae9a698711b3d610502fa1760ab9b53eee7a67de56"},
	{"SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Era=Desert Dunes;Event=None;Fossil=None;Intrusion=Dike;Folding=Folded;Tectonics=Two Faults;Surface=Forest;Rarity=Common", 12076, "a941cd387a6981d5ce82d7bd2fb4b6805a6bfeb2361e24177d9a2904adba3e96"},
	{"SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Era=Coal Age;Event=Karst Cave;Fossil=None;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Meadow;Rarity=Rare", 11019, "ee2177bb2e461be177ba8427a996083e00ec7cd1f74ba5d58ccdef86a831ff24"},
	{"SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Era=Red Beds;Event=Aquifer;Fossil=None;Intrusion=None;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Rare", 11981, "9f0762560ff38c5380b31b4eac06ed484defa891bbd909b39603e3bdeb7584a0"},
	{"SampleSeed(9101) largest default", "d0dfa0e91a319a5ec3a2e7eaf1db394e8b4c66322d19dd02d02a86f33e198c68", "", "10000", "Era=Desert Dunes;Event=Aquifer;Fossil=Fossil Bed;Intrusion=Vein Swarm;Folding=Gentle;Tectonics=Unconformity;Surface=Meadow;Rarity=Mythic", 16677, "d97d125186f9e8787125a3e70750f5fa3ea4f7d5849c0778afbd0f435736748f"},
	{"SampleSeed(1741) largest params", "c13d8f86086e54a458238cc97fc0ef143b98c378a7b41a9cca22d1dd83e4cae5", "{\"era\":\"Desert Dunes\",\"folding\":\"Contorted\",\"surface\":\"Forest\"}", "999999", "Era=Desert Dunes;Event=Karst Cave;Fossil=Fossil Bed;Intrusion=Dike & Sill;Folding=Contorted;Tectonics=Two Faults;Surface=Forest;Rarity=Legendary", 16755, "2ed3fc649a4643b8c2b666eda0a07fce86c6f0e84da3e53bc5008603eddafd1d"},
	{"SampleSeed(10) Aquifer", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "10", "Era=Coal Age;Event=Aquifer;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=One Fault;Surface=Forest;Rarity=Uncommon", 12066, "25f6aaa8aacd045519c8de21dad25a9aaed0169b3108ef41867a8eaa97c38164"},
	{"SampleSeed(14) Karst Cave", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "14", "Era=Coal Age;Event=Karst Cave;Fossil=None;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Meadow;Rarity=Rare", 11019, "ff79b0fc7ac7a0892e2f22ac398bf3ab5b6b47446284d0b722cd7a1c50b171ef"},
	{"SampleSeed(41) Gold Vein", "ad1508ca9e98fcf620a8c31d174aaeaffd0c5f1b4822d8bda2feaf3d2e5ee519", "", "41", "Era=Chalk Sea;Event=Gold Vein;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=Undisturbed;Surface=Meadow;Rarity=Rare", 11837, "9a49643932c9ab5c9c4328d2d0ff0d23ec2208732fae121f71da7f7b8569b6e2"},
	{"SampleSeed(31) Impact Boundary, Mythic", "08e80cc79d3977b832717f4c82fd93db4c2c02f1a75bca0f098890196fc17169", "", "31", "Era=Lapis Vein;Event=Impact Boundary;Fossil=None;Intrusion=Dike;Folding=Gentle;Tectonics=Two Faults;Surface=Meadow;Rarity=Mythic", 12534, "5dab304cb585d10d6edbb4374ead76fb2bbba04bcf93b823c79c9826d002dd2c"},
	{"SampleSeed(24) Fossil Bed", "9e5d67e3fc44c83823d02b847361689b0b149aa71ba405af82224ed6405e5e3a", "", "24", "Era=Coal Age;Event=None;Fossil=Fossil Bed;Intrusion=None;Folding=Gentle;Tectonics=One Fault;Surface=Meadow;Rarity=Uncommon", 13374, "a3cd2d47fb65a16d4b3382affb94fb2c8207979cc1a522f977dc9db0ba758fb3"},
	{"SampleSeed(35) Vein Swarm", "c164df534141d5316fe1bf55715fc0a472d9f0e5e3494ab50ef371aed2d15bf7", "", "35", "Era=Ice Age;Event=Karst Cave;Fossil=Fish;Intrusion=Vein Swarm;Folding=Flat;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Mythic", 13330, "161e1620d2c1361487983269c43d190567340f078ad7489b897b36db3e521b52"},
	{"SampleSeed(208) Lapis, unconformity + two faults", "9523d6f64c02336ae6672415db27079d5b68d3e4b93df4a2c8ec9f308bc0a5cf", "", "208", "Era=Lapis Vein;Event=None;Fossil=Fossil Bed;Intrusion=None;Folding=Contorted;Tectonics=Unconformity + Two Faults;Surface=Meadow;Rarity=Mythic", 13836, "dabf5a8e47bf886fd74330413ac19ac965277cebd22dd9804a0119643ab0e628"},
	{"empty seed", "", "", "1", "Era=Coal Age;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 12239, "3416732159ae52cf1fc269f7ac6b973c3f99451490cb11fbdc7c328357d966ca"},
	{"non-hex seed", "çü|strata", "", "2", "Era=Chalk Sea;Event=None;Fossil=None;Intrusion=None;Folding=Gentle;Tectonics=Two Faults;Surface=Bare Rock;Rarity=Common", 11558, "a5f6c24d0f8e7e9cf64a73bc6828f0a1b4167bf99a9e5395f95d2605cbb4e8d7"},
	{"tokenID 999999", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "999999", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9536, "37dfee9ba60ba18b4c1dbb18439e1a2468c3c20505e6d190b8eb0bbd88b6a3c3"},
	{"tokenID 1000000 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "1000000", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"},
	{"tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"},
	{"tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9526, "346178e495e1a458639b6547602678435e2c69fa82e0bc738b01787e5ed29ed6"},
	{"tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Era=Volcanic Arc;Event=None;Fossil=None;Intrusion=None;Folding=Folded;Tectonics=Undisturbed;Surface=Meadow;Rarity=Common", 9528, "db7fa937eb4dc963cbe7a0f14e0efdb3a63fb602ed739d97cbe007b948709c60"},
	{"params Lapis Contorted Snow", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"era\":\"Lapis Vein\",\"folding\":\"Contorted\",\"surface\":\"Snow\"}", "5", "Era=Lapis Vein;Event=None;Fossil=Ammonite;Intrusion=Dike;Folding=Contorted;Tectonics=One Fault;Surface=Snow;Rarity=Common", 13545, "97bca9f960538663da7cbfdc1c946d388ca42733c710f91d1cb73cda59a8bf9b"},
	{"params Red Beds Flat Bare Rock", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"era\":\"Red Beds\",\"folding\":\"Flat\",\"surface\":\"Bare Rock\"}", "6", "Era=Red Beds;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Flat;Tectonics=Unconformity;Surface=Bare Rock;Rarity=Common", 11843, "309fff628e05e80e7626f6ccf9abe1ccfe7f1a6f76fc55d57ccacc7b95cef096"},
	{"params era only Ice Age", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"era\":\"Ice Age\",\"folding\":\"Seeded\",\"surface\":\"Seeded\"}", "7", "Era=Ice Age;Event=None;Fossil=Ammonite;Intrusion=None;Folding=Folded;Tectonics=One Fault;Surface=Meadow;Rarity=Common", 11871, "f191164e1ce64c749f13e16d4871532b7cb295d1970a032d6af5d24103263768"},
	{"params folding only Folded", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"era\":\"Seeded\",\"folding\":\"Folded\",\"surface\":\"Seeded\"}", "8", "Era=Red Beds;Event=None;Fossil=Leaf;Intrusion=Sill;Folding=Folded;Tectonics=Unconformity + One Fault;Surface=Snow;Rarity=Common", 13147, "444e5d560af8f9311c712095fe3250897dae4fb8a3245803b6ce4fa1935c9233"},
	{"params surface only Forest", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"era\":\"Seeded\",\"folding\":\"Seeded\",\"surface\":\"Forest\"}", "9", "Era=Desert Dunes;Event=None;Fossil=Leaf;Intrusion=Dike & Sill;Folding=Gentle;Tectonics=Two Faults;Surface=Forest;Rarity=Uncommon", 12906, "f1dac03b6a61913f7ee95ea4b831bad8f539d085e0a3bc1b815646a8615e1ec9"},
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
	uassert.Equal(t, engine.SampleSeed(9101), golden[18].seed)
	uassert.Equal(t, engine.SampleSeed(1741), golden[19].seed)
	for _, g := range golden {
		uassert.NoError(t, ValidateParams(g.params), g.name)
		in := engine.SampleInput()
		in.Seed, in.Params, in.TokenID = g.seed, g.params, g.tid
		uassert.Equal(t, g.traits, traitString(Traits(in)), g.name)
		svg := Render(in)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
	}
}

// The fingerprint core stores: sha256(Render(SampleInput())).
func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	fp := sha(svg)
	t.Logf("strata v2 fingerprint %s (%d bytes)", fp, len(svg))
	uassert.Equal(t, golden[0].sha, fp)
}

func TestIntegerHelpers(t *testing.T) {
	// Go's / truncates toward zero; the TS twin uses Math.trunc
	uassert.Equal(t, -2, -7/3)
	uassert.Equal(t, -1, -7%3)
	uassert.Equal(t, 0, isin(0))
	uassert.Equal(t, 1024, isin(64))
	uassert.Equal(t, -1024, isin(-64))
	uassert.Equal(t, -1024, icos(128))
	uassert.Equal(t, isin(5), isin(5+256*3))
	uassert.Equal(t, "#605142", mix("#c0a284", "#000000", 50))
	uassert.Equal(t, "#ffffff", mix("#000000", "#ffffff", 100))
}

func TestSectionNumber(t *testing.T) {
	cases := map[string]int{"0": 0, "1": 1, "42": 42, "0042": 42, "10000": 10000, "999999": 999999, "1000000": 0,
		"1000001": 1, "": 0, "c/7": 0, "-5": 0, "1e3": 0, " 7": 0}
	for s, want := range cases {
		uassert.Equal(t, want, SectionNumber(s), s)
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
	uassert.NoError(t, engine.Conformance(authored{}, 12))
}

func TestManifest(t *testing.T) {
	m := Manifest()
	uassert.Equal(t, "Strata · Derin Zaman", m.Name)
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
}

// Every table name fits core's trait limit; the names written into the SVG
// text (eras, events, rocks, formation syllables) need no XML escaping.
func TestTables(t *testing.T) {
	// weights read as percents; the eras keep the prototype's 98
	tables := [][]option{eras, foldings, faultsT, intrusions, fossils, events, surfaces, liths}
	sums := []int{98, 100, 100, 100, 100, 100, 100, 100}
	for i, table := range tables {
		w := 0
		for _, o := range table {
			uassert.True(t, len(o.name) <= engine.MaxTraitLen, o.name)
			w += o.weight
		}
		uassert.Equal(t, sums[i], w)
	}
	for _, v := range tectonics {
		uassert.True(t, len(v) <= engine.MaxTraitLen, v)
	}
	var svgText []string
	for _, table := range [][]option{eras, events, liths} {
		for _, o := range table {
			svgText = append(svgText, o.name)
		}
	}
	svgText = append(svgText, namesA...)
	svgText = append(svgText, namesB...)
	for _, s := range svgText {
		uassert.False(t, strings.ContainsAny(s, `&<>"'`), s)
	}
	uassert.Equal(t, len(liths), len(lithW))
	uassert.Equal(t, len(liths), len(lithPat))
	uassert.Equal(t, len(liths), len(lithID))
	for _, rk := range eraRock {
		uassert.Equal(t, len(liths), len(rk))
	}
	uassert.Equal(t, len(eras), len(eraRock))
	uassert.Equal(t, len(eras), len(eraSky))
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{
		"",
		DefaultParams,
		`{"era":"Lapis Vein","folding":"Contorted","surface":"Snow"}`,
		`{"era":"Seeded","folding":"Flat","surface":"Seeded"}`,
		`{"era":"Desert Dunes","folding":"Seeded","surface":"Bare Rock"}`,
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"era":"Seeded"}`,
		DefaultParams + " ",
		" " + DefaultParams,
		`{"era":"Seeded","folding":"Seeded","surface":"Seeded","x":1}`,
		`{"era": "Seeded","folding":"Seeded","surface":"Seeded"}`,
		`{"folding":"Seeded","era":"Seeded","surface":"Seeded"}`,
		`{"era":"seeded","folding":"Seeded","surface":"Seeded"}`,
		`{"era":"Sinopia Redbeds","folding":"Seeded","surface":"Seeded"}`,
		`{"era":"Seeded","folding":"Wavy","surface":"Seeded"}`,
		`{"era":"Seeded","folding":"Seeded","surface":"Bare rock"}`,
		`{"era":"Seeded","folding":"Seeded","surface":"Bare  Rock"}`,
		"{\"era\":\"Seeded\",\"folding\":\"Seeded\",\"surface\":\"Bare\\u0020Rock\"}", // escaped JSON is not canonical
		`{"era":"Seeded","folding":"Seeded","surface":"Seeded"}}`,
		`{"era":"Seeded","folding":"Seeded","surface":"Seeded"`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "stratav2: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "stratav2: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
}

func TestDefaultParamsRenderLikeEmpty(t *testing.T) {
	for i := 0; i < 4; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		empty := Render(in)
		in.Params = DefaultParams
		uassert.Equal(t, empty, Render(in))
	}
}

// Pinned traits follow params and score nothing; the other draws are
// untouched, so event, fossil, intrusion and tectonics of a seed never move.
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"era":"Lapis Vein","folding":"Contorted","surface":"Snow"}`)
	uassert.NoError(t, err)
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Lapis Vein", got.Era)
		uassert.Equal(t, "Contorted", got.Folding)
		uassert.Equal(t, "Snow", got.Surface)
		uassert.Equal(t, base.Event+base.Fossil+base.Intrusion+base.Tectonics, got.Event+got.Fossil+got.Intrusion+got.Tectonics)
		uassert.True(t, got.Score <= base.Score)
	}
}

// The token number only moves the title (and the <title>); the traits never
// depend on it.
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
	uassert.True(t, strings.Contains(a, ">Section 1<"))
	uassert.True(t, strings.Contains(b, ">Section 2<"))
	uassert.Equal(t, strings.Replace(a, "Section 1<", "Section 2<", -1), b)
	in.TokenID = "1000001"
	uassert.Equal(t, a, Render(in))
}

// What the traits promise is in the picture.
func TestVisibleLayersMatchTraits(t *testing.T) {
	marks := map[string]string{
		"Aquifer": `stroke="#5e8fae"`, "Karst Cave": `fill="#1d1712"`, "Oil Trap": `fill="#16130f"`,
		"Gold Vein": `stroke="url(#au)"`, "Impact Boundary": `<use href="#ib"`,
	}
	for i := 0; i < 60; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed, Defaults())
		art := SVG(seed, Defaults(), "5")
		for ev, mk := range marks {
			uassert.Equal(t, tr.Event == ev, strings.Contains(art, mk), ev+" "+seed)
		}
		uassert.Equal(t, strings.Contains(tr.Tectonics, "Unconformity"), strings.Contains(art, `stroke-dasharray="10 3 2 3"`), "unconf "+seed)
		uassert.Equal(t, tr.Tectonics != "Undisturbed" && tr.Tectonics != "Unconformity", strings.Contains(art, `stroke="#21170f"`), "faults "+seed)
		uassert.Equal(t, tr.Fossil != "None", strings.Contains(art, `<symbol id="f`), "fossil "+seed)
		uassert.Equal(t, tr.Surface == "Snow", strings.Contains(art, `stroke="#fbfbf7"`), "snow "+seed)
		uassert.Equal(t, tr.Intrusion == "Vein Swarm", strings.Contains(art, `stroke="#6a5f55"`), "veins "+seed)
		uassert.True(t, strings.Contains(art, `viewBox="0 0 640 800"`))
		uassert.True(t, strings.Contains(art, `font-style="italic" fill="#6a5f55">`+tr.Era+`<`))
	}
}

// The platform allowlist (engine.CheckSVG -> safe.AssertSVG) over 40 default
// seeds plus every era with the heaviest folding and a forest.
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
		check(engine.SampleSeed(i), "", strconv.Itoa(i*25000))
	}
	for i, e := range eras {
		check(engine.SampleSeed(3000+i), `{"era":"`+e.name+`","folding":"Contorted","surface":"Forest"}`, "999999")
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d p99 %d max %d", n, sizes[0], sizes[n/2], sizes[n*99/100], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 18000, "max "+strconv.Itoa(sizes[n-1]))
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Over 1000 sample seeds: every trait value is drawn and the tiers land on
// the documented split (TS twin over the same seeds: Common 442 / Uncommon
// 275 / Rare 220 / Legendary 38 / Mythic 25).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	tiers := map[string]int{}
	dupes := 0
	seen := map[string]bool{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{"era:" + tr.Era, "event:" + tr.Event, "fossil:" + tr.Fossil, "intrusion:" + tr.Intrusion,
			"folding:" + tr.Folding, "tectonics:" + tr.Tectonics, "surface:" + tr.Surface} {
			counts[v]++
		}
		tiers[tr.Rarity]++
		if i < 512 {
			k := tr.Era + tr.Event + tr.Fossil + tr.Intrusion + tr.Folding + tr.Tectonics + tr.Surface
			if seen[k] {
				dupes++
			}
			seen[k] = true
		}
	}
	tables := map[string][]option{"era:": eras, "event:": events, "fossil:": fossils, "intrusion:": intrusions,
		"folding:": foldings, "surface:": surfaces}
	for prefix, table := range tables {
		for _, o := range table {
			uassert.True(t, counts[prefix+o.name] > 0, "never drawn: "+prefix+o.name)
		}
	}
	for _, v := range tectonics {
		uassert.True(t, counts["tectonics:"+v] > 0, "never drawn: "+v)
	}
	t.Logf("tiers over 1000 seeds: Common %d Uncommon %d Rare %d Legendary %d Mythic %d; shared trait sets in 512: %d",
		tiers["Common"], tiers["Uncommon"], tiers["Rare"], tiers["Legendary"], tiers["Mythic"], dupes)
	uassert.Equal(t, 442, tiers["Common"])
	uassert.Equal(t, 275, tiers["Uncommon"])
	uassert.Equal(t, 220, tiers["Rare"])
	uassert.Equal(t, 38, tiers["Legendary"])
	uassert.Equal(t, 25, tiers["Mythic"])
	uassert.True(t, dupes <= 16)
}
