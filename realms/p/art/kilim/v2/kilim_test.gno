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

// Golden vectors: name | seed | params | TokenID | traits | len(SVG) |
// sha256(SVG). Asserted unchanged by frontend/src/engines/kilimv2.test.ts
// (the TS twin) and matched by a Go transliteration over 6,000 renders.
var golden = []struct {
	name, seed, params, tid, traits string
	size                            int
	sha                             string
}{
	{"SampleInput", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "", "0", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Kurt İzi (valour) + Akrep (safety);Layout=Lattice;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 9947, "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6"},
	{"SampleInput canonical defaults", "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675", "{\"intent\":\"Seeded\",\"layout\":\"Seeded\",\"dyes\":\"Seeded\"}", "0", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Kurt İzi (valour) + Akrep (safety);Layout=Lattice;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 9947, "13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6"},
	{"SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "", "1", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Turna (longing) + Pıtrak (defence);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Night Indigo;Weaver's Mark=Nazar Bead;Rarity=Legendary", 8669, "17cbf28e88a9810cf545b6152e3a903427b4d103f035abf96d23758c2fc40466"},
	{"SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "", "2", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Yıldız (luck);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8509, "b2abb67a6738c73b8f8ed69f1f722d1f0f55d54705e1f5eaa59546324daa9c85"},
	{"SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "", "3", "Intent=Strength;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Yıldız (luck) + Koçboynuzu (strength);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 9121, "57ce06e0bd10227ba9279abee86675089eae6344871b06487b03a41143ab042e"},
	{"SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "4", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9847, "5740d730b05f9cd5f363465ee499e44e5f091822d615dfd7e5e590222a7f767e"},
	{"SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "", "5", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Saç Bağı (marriage) + Turna (longing);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Sinopia Earth;Weaver's Mark=Nazar Bead;Rarity=Legendary", 10800, "46f6bb5b12c66a080d818a8af4defa1188d608488f847cf124c1ce9852be40f2"},
	{"SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "", "6", "Intent=Abundance;Main Motif=Bereket: plenty and a fruitful home;Companions=Elibelinde (motherhood) + Koçboynuzu (strength);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Highland Green;Weaver's Mark=None;Rarity=Rare", 8481, "097c72a743ac3a77b4df1b5da8d12601b740253ce64f0ac30031f28b8e85522f"},
	{"SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "", "7", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Bereket (plenty) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Rare", 8999, "8bd180e2eba3c0ca5bb1ad211ccc1937594c126fdedc6d41a8a0bec148ea8f55"},
	{"SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "", "8", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Kurt İzi (valour) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 8647, "f3fd07a233071c181ca0d5ded7882059d0830a202ef948239c0c986c657d2aa1"},
	{"SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "", "9", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Bands;Border=Su Yolu: the flow of life, never broken;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8920, "adc0c04e1dde71a73852ae1d0056c3758ad92f4fab0a321b0d9c38ef42c22a81"},
	{"SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "", "10", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Bands;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 8244, "0c481a16648768bef2a3de5e6448d1fbf33b0792ac10482d972f946b973b86b7"},
	{"SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "", "11", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Great Göl;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Uncommon", 8054, "157cfddffcbbeea99170951a35437e1ee6a5b0359d4a7d8bad3a3b1ce4f527e4"},
	{"SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "", "12", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Akrep (safety) + Elibelinde (motherhood);Layout=Mihrab;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 9724, "152b94c8ea254fe938a540b3ecc2fdd1f4192abb23685ccdb12f920b32cbb781"},
	{"SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "", "13", "Intent=Wish;Main Motif=Turna: love, longing and news from afar;Companions=Saç Bağı (marriage) + Koçboynuzu (strength);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Walnut & Fleece;Weaver's Mark=Nazar Bead;Rarity=Rare", 8659, "8ac5b6337c5b30c10ba799449d1dc26b749904a3db6e8a51b3ceea27576f0873"},
	{"SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "", "14", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Muska (talisman) + Bereket (plenty);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 8955, "28b707b294f0799e37d1154c55f6fe690d3b478145365d57f1e9c66d77a6cb8d"},
	{"SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "", "15", "Intent=Protection;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Muska (talisman) + Pıtrak (defence);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9290, "5455fbf8d649624d1d696069e048fd744e3883360062b1a0825cd40f08105ff0"},
	{"SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "", "16", "Intent=Abundance;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Hayat Ağacı (eternity) + Turna (longing);Layout=Three Göls;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Common", 8915, "0bf534793392f47e95539d1ae4d87557f1fd2235fb2056191ca0eb672e743c06"},
	{"SampleSeed(6950) largest, Lattice", "8b313e9fee39e8ac4f67db634996f22c92016fd740303116a4d463f6e4ff976a", "", "10000", "Intent=Abundance;Main Motif=Hayat Ağacı: immortality and the line that goes on;Companions=Koçboynuzu (strength) + Bukağı (unity);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Uncommon", 14680, "3f33d745857266f715b5e27d9533f483b4cc27e361ae376926f880c01586a0ae"},
	{"SampleSeed(4504) largest Bands", "b05495928fa7bcff6b1384610401ce098abfe9f2e9078ea0c02194c9d989a957", "", "4504", "Intent=Protection;Main Motif=Pıtrak: a thorn that wards off evil;Companions=Akrep (safety) + Muska (talisman);Layout=Bands;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 12086, "a0d44273f38e637c6584443e43334ffdd66374c0137e873c70c48141b48bb766"},
	{"SampleSeed(1043) largest Great Göl", "0a575efa619c7f0491ffce74f19d26dbab94fd7524dca87b09895b7b12fa13a3", "", "1043", "Intent=Protection;Main Motif=Muska: an amulet for luck and safety;Companions=Nazarlık (warding) + Akrep (safety);Layout=Great Göl;Border=Yıldız Dizisi: guiding stars all around;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Uncommon", 11264, "8479525a0874bb5454c90440f0adca02807ffd5d12f8fbde7443befb9942154b"},
	{"SampleSeed(2067) largest Three Göls", "0182a6b1bbc52bfc10fe67cbf8b256e9dbdac978ea10f6ff3459298c2cb8b742", "", "2067", "Intent=Wish;Main Motif=Bukağı: unity; a family never parted;Companions=Yıldız (luck) + Sandık (hope);Layout=Three Göls;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Madder & Indigo;Weaver's Mark=Nazar Bead;Rarity=Rare", 11234, "49a04a700bc108cfe897231996a55976b87e4598265d93048d73ef6d704ae66a"},
	{"SampleSeed(9441) largest Mihrab", "0f957d1a4954d7c4426a4f941570951f5c16208e638c5c6bd424ccdc4b90a6b5", "", "9441", "Intent=Strength;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Akrep (safety) + Nazarlık (warding);Layout=Mihrab;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Uncommon", 11100, "2367ac1284190014c7244b00f1ecbd591bba782643ad207e680d806c555a087a"},
	{"SampleSeed(38) On the Loom", "14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8", "", "38", "Intent=Abundance;Main Motif=Bereket: plenty and a fruitful home;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Mihrab;Border=Su Yolu: the flow of life, never broken;Dyes=Saffron & Plum;Weaver's Mark=On the Loom;Rarity=Mythic", 9255, "22f645c343bc4147b2c16f75a9e443f3be85ba6813437ac7ba57ff899f2e1a26"},
	{"SampleSeed(187) Nazar Bead + On the Loom", "92ecde47c1869c076d7448e29dbb2c4bec6d013212e83a8a2784c990aad4eaad", "", "777", "Intent=Strength;Main Motif=Yıldız: happiness, luck and guidance;Companions=Koçboynuzu (strength) + Kurt İzi (valour);Layout=Lattice;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Night Indigo;Weaver's Mark=Nazar Bead + On the Loom;Rarity=Mythic", 12242, "67003c5b1cbe2ff51c5428c50b8ad115b83fd0e6909457b4996c56fdf21d3bb6"},
	{"SampleSeed(245) Mythic", "18e284f47eb3ccdd765bb4c044c872c7e329bc4a139a8a1c14a90e9d962190b5", "", "8191", "Intent=Abundance;Main Motif=Hayat Ağacı: immortality and the line that goes on;Companions=Koçboynuzu (strength) + Bereket (plenty);Layout=Mihrab;Border=Yıldız Dizisi: guiding stars all around;Dyes=Saffron & Plum;Weaver's Mark=Nazar Bead;Rarity=Mythic", 9621, "0b98c55f954d4ccd5a732e52acdef1273f438e3d235290286c68dbd8fdcd22a9"},
	{"empty seed", "", "", "1", "Intent=Abundance;Main Motif=Koçboynuzu: strength, heroism and male fertility;Companions=Bereket (plenty) + Yıldız (luck);Layout=Great Göl;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Uncommon", 9021, "4ab2b8752e6ae2cb7bfeab6de69d8d1cfe334cc5fcc46da19a5657326a75ff66"},
	{"non-hex seed", "çü|kilim", "", "2", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Muska (talisman);Layout=Three Göls;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Uncommon", 9902, "2f4a6197da7c3ce425b5226a96f8fbbbca7c98f02af5a3589369643a8638a3e7"},
	{"tokenID 16383 (all ones)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "16383", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9849, "642838f7c91fc7eca43a407ca88afe9c3eec73a8802bff6cdb0ef879bf8c2e6b"},
	{"tokenID 16384 wraps to 0", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "16384", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"},
	{"tokenID not a number", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "c/7", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"},
	{"tokenID empty", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9845, "ec5cfc5030cf15080df65a60112e9b4e7960e39e7d50f7b51361b8eaac0878c2"},
	{"tokenID leading zeros", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "", "0042", "Intent=Protection;Main Motif=Nazarlık: protection from the evil eye;Companions=Muska (talisman) + Saç Bağı (marriage);Layout=Three Göls;Border=Su Yolu: the flow of life, never broken;Dyes=Madder & Indigo;Weaver's Mark=None;Rarity=Common", 9848, "8c86b2a95d3fa77c42f2f546f3bea86e13b44a5859736be8c9c16493ac55f1f9"},
	{"params Protection Mihrab Night Indigo", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "{\"intent\":\"Protection\",\"layout\":\"Mihrab\",\"dyes\":\"Night Indigo\"}", "5", "Intent=Protection;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Pıtrak (defence) + Akrep (safety);Layout=Mihrab;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Night Indigo;Weaver's Mark=None;Rarity=Common", 9073, "1aabed48aee53d3340180cac085921e7aa4efa4e2aac591fe578db582e524dc9"},
	{"params Abundance Great Göl Pomegranate", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "{\"intent\":\"Abundance\",\"layout\":\"Great Göl\",\"dyes\":\"Pomegranate\"}", "6", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Bereket (plenty) + Hayat Ağacı (eternity);Layout=Great Göl;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Pomegranate;Weaver's Mark=None;Rarity=Common", 8999, "7eb20242812920909119813fa57c5e7bf81a2ed7010da83381565b1f5cc47cdb"},
	{"params Wish Bands Saffron & Plum", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "{\"intent\":\"Wish\",\"layout\":\"Bands\",\"dyes\":\"Saffron & Plum\"}", "7", "Intent=Wish;Main Motif=Sandık: the dowry chest: hope and a new home;Companions=Yıldız (luck) + Pıtrak (defence);Layout=Bands;Border=Göz Dizisi: a row of eyes that seals the edge from harm;Dyes=Saffron & Plum;Weaver's Mark=None;Rarity=Uncommon", 8304, "812441143e8b7e695a32dbf7e1d3ae8b3a9b5fc02c269ae0bdcc7f1b34f58795"},
	{"params Strength Lattice Walnut", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "{\"intent\":\"Strength\",\"layout\":\"Lattice\",\"dyes\":\"Walnut & Fleece\"}", "8", "Intent=Strength;Main Motif=Kurt İzi: guarding the flock; courage;Companions=Akrep (safety) + Koçboynuzu (strength);Layout=Lattice;Border=Su Yolu: the flow of life, never broken;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 10722, "2dba5dc60ca7579b0ea6942dbf438d99d7674bd1e6ce3624410be0e391d3ab6a"},
	{"params layout only Three Göls", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "{\"intent\":\"Seeded\",\"layout\":\"Three Göls\",\"dyes\":\"Seeded\"}", "9", "Intent=Abundance;Main Motif=Elibelinde: motherhood and fertility;Companions=Koçboynuzu (strength) + Hayat Ağacı (eternity);Layout=Three Göls;Border=Kurt Ağzı: teeth that guard the flock and the home;Dyes=Walnut & Fleece;Weaver's Mark=None;Rarity=Common", 7946, "3eb2ba1b2908564a33b2a0022c149f6c0a0dd6be3e761d9172e3226d003073b8"},
	{"params dyes only Sinopia Earth", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "{\"intent\":\"Seeded\",\"layout\":\"Seeded\",\"dyes\":\"Sinopia Earth\"}", "10", "Intent=Protection;Main Motif=Akrep: safety from scorpions and all harm;Companions=Nazarlık (warding) + Pıtrak (defence);Layout=Great Göl;Border=Muska Dizisi: a belt of triangle amulets;Dyes=Sinopia Earth;Weaver's Mark=None;Rarity=Uncommon", 8054, "60f551cbf5a108cc465d7b8eec2ec70da1f48b41b404fb851b80724c9e20b077"},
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
		svg := Render(in)
		uassert.Equal(t, g.size, len(svg), g.name)
		uassert.Equal(t, g.sha, sha(svg), g.name)
	}
}

// The fingerprint core stores: sha256(Render(SampleInput())).
func TestFingerprint(t *testing.T) {
	svg := Render(engine.SampleInput())
	fp := sha(svg)
	t.Logf("kilim v2 fingerprint %s (%d bytes)", fp, len(svg))
	uassert.Equal(t, golden[0].sha, fp)
}

func TestFloorMod(t *testing.T) {
	cases := [][3]int{{-7, 3, 2}, {7, 3, 1}, {-6, 3, 0}, {0, 5, 0}, {-1, 22, 21}, {-22, 22, 0}, {-23, 22, 21}}
	for _, c := range cases {
		uassert.Equal(t, c[2], floorMod(c[0], c[1]))
	}
	// two's complement & on negatives (the göl hooks), as in JS
	uassert.Equal(t, 1, -3&3)
	uassert.Equal(t, 0, -4&3)
}

func TestKunyeNumber(t *testing.T) {
	cases := map[string]int{"0": 0, "1": 1, "42": 42, "0042": 42, "10000": 10000, "16383": 16383, "16384": 0,
		"16385": 1, "": 0, "c/7": 0, "-5": 0, "1e3": 0, " 7": 0, "99999999999999999999999": 16383}
	for s, want := range cases {
		uassert.Equal(t, want, KunyeNumber(s), s)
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
	uassert.Equal(t, "Kilim · Niyet", m.Name)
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

// The motif dictionary: fourteen families, distinct names, well-formed
// bitmaps (odd width, rectangular, only . # + o), and every trait value that
// carries a meaning fits core's 64-byte trait limit.
func TestMotifDictionary(t *testing.T) {
	uassert.Equal(t, 14, MotifCount())
	names := map[string]bool{}
	for i := 0; i < MotifCount(); i++ {
		name, gloss, meaning := MotifMeaning(i)
		uassert.False(t, names[name], name)
		names[name] = true
		uassert.True(t, gloss != "" && meaning != "")
		uassert.True(t, len(name)+2+len(meaning) <= engine.MaxTraitLen, name)
		bm := motifs[i].bm
		w := len(bm[0])
		uassert.Equal(t, 1, w%2, name)
		uassert.True(t, len(bm) <= 13, name)
		for _, row := range bm {
			uassert.Equal(t, w, len(row), name)
			for j := 0; j < len(row); j++ {
				uassert.True(t, strings.IndexByte(".#+o", row[j]) >= 0, name)
			}
		}
	}
	for i := range borderOpts {
		uassert.True(t, len(borderOpts[i].name)+2+len(borderMeanings[i]) <= engine.MaxTraitLen, borderOpts[i].name)
	}
	// longest Companions value: the two longest names with the two longest glosses
	for i := 0; i < MotifCount(); i++ {
		for j := 0; j < MotifCount(); j++ {
			a, b := motifs[i], motifs[j]
			uassert.True(t, len(a.name+" ("+a.gloss+") + "+b.name+" ("+b.gloss+")") <= engine.MaxTraitLen)
		}
	}
	// every family member is a motif and every motif is in some family
	in := map[int]bool{}
	for _, fam := range families {
		for _, k := range fam {
			in[k] = true
		}
	}
	uassert.Equal(t, 14, len(in))
}

func TestValidateParams(cur realm, t *testing.T) {
	ok := []string{
		"",
		DefaultParams,
		`{"intent":"Protection","layout":"Mihrab","dyes":"Night Indigo"}`,
		`{"intent":"Seeded","layout":"Three Göls","dyes":"Madder & Indigo"}`,
		`{"intent":"Strength","layout":"Seeded","dyes":"Saffron & Plum"}`,
	}
	for _, p := range ok {
		uassert.NoError(t, ValidateParams(p), p)
	}
	bad := []string{
		"{}", " ", "x", "null", `{"intent":"Seeded"}`,
		DefaultParams + " ",
		" " + DefaultParams,
		`{"intent":"Seeded","layout":"Seeded","dyes":"Seeded","x":1}`,
		`{"intent": "Seeded","layout":"Seeded","dyes":"Seeded"}`,
		`{"layout":"Seeded","intent":"Seeded","dyes":"Seeded"}`,
		`{"intent":"seeded","layout":"Seeded","dyes":"Seeded"}`,
		`{"intent":"Love","layout":"Seeded","dyes":"Seeded"}`,
		`{"intent":"Seeded","layout":"Three Gols","dyes":"Seeded"}`,
		`{"intent":"Seeded","layout":"Seeded","dyes":"Indigo"}`,
		`{"intent":"Seeded","layout":"Seeded","dyes":"Madder \u0026 Indigo"}`, // escaped JSON is not canonical
		`{"intent":"Seeded","layout":"Three G\u00f6ls","dyes":"Seeded"}`,
		`{"intent":"Seeded","layout":"Seeded","dyes":"Seeded"}}`,
		`{"intent":"Seeded","layout":"Seeded","dyes":"Seeded"`,
	}
	for _, p := range bad {
		uassert.Error(t, ValidateParams(p), p)
	}
	uassert.PanicsContains(t, cur, "kilimv2: params", func() { Render(engine.Input{Seed: "x", Params: "{}"}) })
	uassert.PanicsContains(t, cur, "kilimv2: params", func() { Traits(engine.Input{Seed: "x", Params: "{}"}) })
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
// untouched, so layout/border/dyes/mark of a seed never move.
func TestParamsOverrideTraits(t *testing.T) {
	cfg, err := ParseParams(`{"intent":"Wish","layout":"Mihrab","dyes":"Sinopia Earth"}`)
	uassert.NoError(t, err)
	wish := map[string]bool{"Saç Bağı": true, "Bukağı": true, "Sandık": true, "Turna": true, "Yıldız": true}
	for i := 0; i < 200; i++ {
		seed := engine.SampleSeed(i)
		got, base := TraitsOf(seed, cfg), TraitsOf(seed, Defaults())
		uassert.Equal(t, "Wish", got.Intent)
		uassert.Equal(t, "Mihrab", got.Layout)
		uassert.Equal(t, "Sinopia Earth", got.Dyes)
		uassert.True(t, wish[strings.Split(got.MainMotif, ":")[0]], got.MainMotif)
		uassert.Equal(t, base.Border+base.Mark, got.Border+got.Mark)
		uassert.True(t, got.Score <= base.Score+1) // the main motif may change (Sandık scores 1)
	}
}

// The token number only moves the künye band and the <desc>; the traits never
// depend on it.
func TestTokenIDOnlyChangesKunye(t *testing.T) {
	in := engine.SampleInput()
	in.Seed = engine.SampleSeed(3)
	in.TokenID = "1"
	a := Render(in)
	ta := traitString(Traits(in))
	in.TokenID = "2"
	b := Render(in)
	uassert.Equal(t, ta, traitString(Traits(in)))
	uassert.NotEqual(t, a, b)
	uassert.True(t, strings.Contains(a, "Künye 1."))
	uassert.True(t, strings.Contains(b, "Künye 2."))
	in.TokenID = "16385"
	uassert.Equal(t, a, Render(in))
}

func TestVisibleLayersMatchTraits(t *testing.T) {
	for i := 0; i < 30; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed, Defaults())
		art := SVG(seed, Defaults(), "5")
		loom := strings.Contains(tr.Mark, "On the Loom")
		uassert.Equal(t, loom, strings.Contains(art, `fill="#3b2f25"`), "loom "+seed)
		uassert.Equal(t, strings.Contains(tr.Mark, "Nazar Bead"), strings.Contains(art, `stroke="#2d6db5"`), "nazar "+seed)
		uassert.True(t, strings.Contains(art, `viewBox="0 0 587 897"`))
		uassert.True(t, strings.Contains(art, "<desc>"+strings.Split(tr.MainMotif, ":")[0]))
	}
}

// The platform allowlist (engine.CheckSVG -> safe.AssertSVG) over 60 default
// seeds plus every layout x 3 seeds x a dark and a light dye.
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
	for i := 0; i < 60; i++ {
		check(engine.SampleSeed(i), "", strconv.Itoa(i*167))
	}
	for _, l := range []string{"Three Göls", "Great Göl", "Lattice", "Bands", "Mihrab"} {
		for _, dy := range []string{"Night Indigo", "Walnut & Fleece"} {
			for i := 0; i < 3; i++ {
				check(engine.SampleSeed(2000+i), `{"intent":"Seeded","layout":"`+l+`","dyes":"`+dy+`"}`, "9999")
			}
		}
	}
	sortInts(sizes)
	n := len(sizes)
	t.Logf("svg bytes over %d renders: min %d median %d p99 %d max %d", n, sizes[0], sizes[n/2], sizes[n*99/100], sizes[n-1])
	uassert.True(t, sizes[n-1] <= 16000, "max "+strconv.Itoa(sizes[n-1]))
}

func sortInts(a []int) {
	for i := 1; i < len(a); i++ {
		for j := i; j > 0 && a[j] < a[j-1]; j-- {
			a[j], a[j-1] = a[j-1], a[j]
		}
	}
}

// Over 1000 sample seeds: every table entry and every motif is drawn and the
// tiers land near the documented split (TS twin over the same seeds: Common
// 369 / Uncommon 380 / Rare 178 / Legendary 58 / Mythic 15).
func TestTraitDistribution(t *testing.T) {
	counts := map[string]int{}
	tiers := map[string]int{}
	dupes := 0
	seen := map[string]bool{}
	for i := 0; i < 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i), Defaults())
		for _, v := range []string{tr.Intent, tr.Layout, tr.Dyes, tr.Mark, strings.Split(tr.Border, ":")[0], strings.Split(tr.MainMotif, ":")[0]} {
			counts[v]++
		}
		tiers[tr.Rarity]++
		if i < 512 {
			k := tr.Intent + tr.MainMotif + tr.Companions + tr.Layout + tr.Border + tr.Dyes + tr.Mark
			if seen[k] {
				dupes++
			}
			seen[k] = true
		}
	}
	for _, table := range [][]option{intentOpts, layoutOpts, dyeOpts, borderOpts} {
		for _, o := range table {
			uassert.True(t, counts[o.name] > 0, "never drawn: "+o.name)
		}
	}
	for _, mk := range marks {
		uassert.True(t, counts[mk] > 0, "never drawn: "+mk)
	}
	for i := 0; i < MotifCount(); i++ {
		uassert.True(t, counts[motifs[i].name] > 0, "never the main motif: "+motifs[i].name)
	}
	t.Logf("tiers over 1000 seeds: Common %d Uncommon %d Rare %d Legendary %d Mythic %d; shared trait sets in 512: %d",
		tiers["Common"], tiers["Uncommon"], tiers["Rare"], tiers["Legendary"], tiers["Mythic"], dupes)
	uassert.Equal(t, 369, tiers["Common"])
	uassert.Equal(t, 380, tiers["Uncommon"])
	uassert.Equal(t, 178, tiers["Rare"])
	uassert.Equal(t, 58, tiers["Legendary"])
	uassert.Equal(t, 15, tiers["Mythic"])
	uassert.True(t, dupes <= 5)
}
