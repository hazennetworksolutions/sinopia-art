package genesis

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

// Vectors computed with an independent Python port of nftgen1's derive()
// (same FNV-1a/splitmix64 stream and tables). They pin the RNG, the
// tables and the draw order: any edit that changes a token's traits fails.
func TestTraitVectors(t *testing.T) {
	sum := sha256.Sum256([]byte("x"))
	cases := []struct {
		seed string
		want string
	}{
		{"gen1:1", "Emerald Rift Scatter None Glow None 8 6 8 Legendary"},
		{"gen1:2", "Ember Lattice Grid Thin Glow None 7 5 3 Uncommon"},
		{"1:7", "Solar Orbit Flat None Glow None 9 5 2 Uncommon"},
		{"", "Emerald Lattice Halo None Matte None 7 4 0 Common"},
		{hex.EncodeToString(sum[:]), "Bone Bloom Halo None Foil None 6 8 5 Rare"},
	}
	for _, c := range cases {
		tr := TraitsOf(c.seed)
		got := strings.Join([]string{
			tr.Palette, tr.Shape, tr.Ground, tr.Frame, tr.Finish, tr.Aura,
			strconv.Itoa(tr.Elements), strconv.Itoa(tr.Symmetry), strconv.Itoa(tr.Score), tr.Rarity,
		}, " ")
		uassert.Equal(t, c.want, got, "seed "+c.seed)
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
	uassert.NoError(t, engine.Conformance(authored{}, 40))
	uassert.Error(t, ValidateParams("x"))
}

func TestTraitsMatchManifestOrder(t *testing.T) {
	ts := Traits(engine.SampleInput())
	m := Manifest()
	uassert.Equal(t, len(m.TraitTypes), len(ts))
	for i, tr := range ts {
		uassert.Equal(t, m.TraitTypes[i], tr.Type)
	}
}

// gen1's design goal at a 1000-token drop: few shared trait sets.
func TestFullSupplyCollisions(t *testing.T) {
	seen := map[string]int{}
	for i := 1; i <= 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i))
		key := tr.Palette + tr.Shape + tr.Ground + tr.Frame + tr.Finish + tr.Aura +
			strconv.Itoa(tr.Elements) + strconv.Itoa(tr.Symmetry)
		seen[key]++
	}
	dupes := 0
	for _, n := range seen {
		if n > 1 {
			dupes += n - 1
		}
	}
	uassert.True(t, dupes <= 20, "shared trait sets: "+strconv.Itoa(dupes))
}

func TestSVGWellFormedAndBounded(t *testing.T) {
	for i := 1; i <= 40; i++ {
		s := SVG(engine.SampleSeed(i))
		uassert.True(t, strings.HasPrefix(s, "<svg xmlns="))
		uassert.True(t, strings.HasSuffix(s, "</svg>"))
		uassert.Equal(t, strings.Count(s, "<g "), strings.Count(s, "</g>"))
		uassert.True(t, len(s) <= MaxSVGBytes, "svg size "+strconv.Itoa(len(s)))
	}
}

// Metadata and artwork derive from one struct: visible layers must match.
func TestVisibleLayersMatchArt(t *testing.T) {
	for i := 1; i <= 120; i++ {
		seed := engine.SampleSeed(i)
		tr := TraitsOf(seed)
		art := SVG(seed)
		uassert.Equal(t, tr.Aura != "None", strings.Contains(art, `r="230"`), "aura "+seed)
		hasFrame := strings.Contains(art, `height="488"`) ||
			strings.Contains(art, `height="492"`) ||
			strings.Contains(art, `height="496"`)
		uassert.Equal(t, tr.Frame != "None", hasFrame, "frame "+seed)
	}
}

func TestRarityTiers(t *testing.T) {
	counts := map[string]int{}
	for i := 1; i <= 1000; i++ {
		tr := TraitsOf(engine.SampleSeed(i))
		if tr.Rarity == "Common" {
			uassert.True(t, tr.Score < scoreUncommon)
		}
		if tr.Rarity == "Mythic" {
			uassert.True(t, tr.Score >= scoreMythic)
		}
		counts[tr.Rarity]++
	}
	for _, tier := range []string{"Common", "Uncommon", "Rare", "Legendary", "Mythic"} {
		uassert.True(t, counts[tier] > 0, "tier never drawn: "+tier)
	}
	uassert.True(t, counts["Mythic"] <= 40)
	uassert.True(t, counts["Common"] <= 450)
}
