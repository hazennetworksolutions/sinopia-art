// Package starter is the template engine of the "Write an engine" guide
// (docs/engines/write-an-engine.md): the smallest complete Sinopia engine.
// Copy this package and its adapter (r/…/engines/starter), rename them,
// then replace the drawing. Everything an engine needs is here: a manifest,
// one parameter with its JSON schema, a seeded integer RNG, weighted trait
// tables and an SVG that passes core's allowlist.
//
// The art: rings of dots around a centre mark, "Orbits".
package starter

import (
	"errors"
	"strconv"
	"strings"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

// traitTypes in the order Traits returns them. Static: every collection of
// this engine has the same list (engine/v2 TraitTypes).
var traitTypes = []string{"Palette", "Rings", "Dots", "Centre"}

// MaxSVGBytes is the largest render this engine can produce (measured over
// thousands of seeds in starter_test.gno), with headroom. Core refuses any
// render above it.
const MaxSVGBytes = 8192

// ParamsSchema is the form Studio builds for creators: one optional choice.
// "Seeded" (the default) lets the seed pick the palette.
const ParamsSchema = `{"type":"object","properties":{` +
	`"palette":{"type":"string","title":"Palette","enum":["Seeded","Ember","Tide","Ink"],"default":"Seeded"}}}`

// Manifest describes the engine. Author and FeeBps are set by the adapter.
func Manifest() engine.Manifest {
	return engine.Manifest{
		Name:         "Orbits (starter)",
		Version:      "1.0.0",
		Description:  "The template engine of the Sinopia engine guide: rings of dots around a centre mark.",
		License:      "CC-BY-4.0",
		ParamsSchema: ParamsSchema,
		TraitTypes:   append([]string{}, traitTypes...),
		Living:       false,
		MaxSVGBytes:  MaxSVGBytes,
		Kind:         engine.KindSVG,
	}
}

// --- params -----------------------------------------------------------------

type palette struct {
	name             string
	weight           int
	ground, a, b, cc string
}

var palettes = []palette{
	{"Ember", 50, "#1d1410", "#e0623a", "#f2b04c", "#f6e7d0"},
	{"Tide", 35, "#0e1a24", "#3a9ad9", "#7fd1c7", "#e8f1f2"},
	{"Ink", 15, "#f4efe6", "#1f1f1f", "#8a2f2a", "#6b6b6b"},
}

var errParams = errors.New(`params must be "" or {"palette":"<Seeded|Ember|Tide|Ink>"}`)

// parsePalette returns the forced palette index, or -1 for "Seeded".
// Accepted: "" and exactly the canonical JSON Studio writes (JSON.stringify
// of the values, no spaces). "" and {"palette":"Seeded"} render the same.
func parsePalette(params string) (int, error) {
	if params == "" {
		return -1, nil
	}
	const pre, post = `{"palette":"`, `"}`
	if !strings.HasPrefix(params, pre) || !strings.HasSuffix(params, post) || len(params) < len(pre)+len(post) {
		return 0, errParams
	}
	v := params[len(pre) : len(params)-len(post)]
	if v == "Seeded" {
		return -1, nil
	}
	for i := range palettes {
		if palettes[i].name == v {
			return i, nil
		}
	}
	return 0, errParams
}

// ValidateParams must accept "" (the defaults); core checks that at Register.
func ValidateParams(params string) error {
	_, err := parsePalette(params)
	return err
}

// --- randomness ---------------------------------------------------------------
// FNV-1a over the 64-hex seed, then splitmix64. Integer math only: no floats,
// no time, no block data, so every node and every browser gets the same bytes.

type rng struct{ state uint64 }

func newRNG(seed string) *rng {
	h := uint64(14695981039346656037)
	for i := 0; i < len(seed); i++ {
		h ^= uint64(seed[i])
		h *= 1099511628211
	}
	return &rng{state: h}
}

func (r *rng) next() uint64 {
	r.state += 0x9E3779B97F4A7C15
	z := r.state
	z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
	z = (z ^ (z >> 27)) * 0x94D049BB133111EB
	return z ^ (z >> 31)
}

// intn returns a value in [0, n).
func (r *rng) intn(n int) int { return int(r.next() % uint64(n)) }

// --- traits ---------------------------------------------------------------------

// Look is everything drawn from one seed. Draw order is part of the engine:
// never reorder draws once collections exist.
type Look struct {
	Palette int
	Rings   int // 2..5
	Spokes  int // dots per ring: 4, 8 or 16
	Square  bool
}

// LookOf draws the traits. A forced palette is applied after every draw,
// so the other traits of a seed do not move when a creator picks one.
func LookOf(seed, params string) Look {
	forced, err := parsePalette(params)
	if err != nil {
		panic(err)
	}
	r := newRNG(seed)
	l := Look{}
	roll := r.intn(100)
	for i := range palettes {
		if roll < palettes[i].weight {
			l.Palette = i
			break
		}
		roll -= palettes[i].weight
	}
	l.Rings = 2 + r.intn(4)
	l.Spokes = []int{4, 8, 8, 16}[r.intn(4)]
	l.Square = r.intn(5) == 0 // 20 %
	if forced >= 0 {
		l.Palette = forced
	}
	return l
}

// Traits returns the traits in TraitTypes order.
func Traits(in engine.Input) []engine.Trait {
	l := LookOf(in.Seed, in.Params)
	centre := "Circle"
	if l.Square {
		centre = "Square"
	}
	return []engine.Trait{
		{Type: "Palette", Value: palettes[l.Palette].name},
		{Type: "Rings", Value: strconv.Itoa(l.Rings)},
		{Type: "Dots", Value: strconv.Itoa(l.Rings * l.Spokes)},
		{Type: "Centre", Value: centre},
	}
}

// --- drawing ----------------------------------------------------------------------

// sin16[i] = round(1000 * sin(i * 22.5°)); cos(i) = sin16[(i+4)%16].
var sin16 = []int{0, 383, 707, 924, 1000, 924, 707, 383, 0, -383, -707, -924, -1000, -924, -707, -383}

// Render returns the raw SVG (core base64-encodes it).
func Render(in engine.Input) string {
	l := LookOf(in.Seed, in.Params)
	p := palettes[l.Palette]
	r := newRNG(in.Seed + "|draw") // a separate stream: drawing never shifts traits
	var b strings.Builder
	b.WriteString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`)
	b.WriteString(`<rect width="512" height="512" fill="` + p.ground + `"/>`)
	step := 16 / l.Spokes
	for ring := 1; ring <= l.Rings; ring++ {
		radius := 40 + ring*190/l.Rings
		colour := p.a
		if ring%2 == 0 {
			colour = p.b
		}
		b.WriteString(`<circle cx="256" cy="256" r="` + strconv.Itoa(radius) + `" fill="none" stroke="` + p.cc +
			`" stroke-opacity="0.25" stroke-width="1"/>`)
		turn := r.intn(step + 1) // a little twist per ring
		for k := 0; k < l.Spokes; k++ {
			i := (k*step + turn) % 16
			x := 256 + radius*sin16[(i+4)%16]/1000
			y := 256 + radius*sin16[i]/1000
			size := 4 + r.intn(9)
			b.WriteString(`<circle cx="` + strconv.Itoa(x) + `" cy="` + strconv.Itoa(y) + `" r="` + strconv.Itoa(size) +
				`" fill="` + colour + `"/>`)
		}
	}
	if l.Square {
		b.WriteString(`<rect x="232" y="232" width="48" height="48" fill="` + p.cc + `"/>`)
	} else {
		b.WriteString(`<circle cx="256" cy="256" r="26" fill="` + p.cc + `"/>`)
	}
	b.WriteString(`</svg>`)
	return b.String()
}
