package starter

import (
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

func TestParams(t *testing.T) {
	for _, ok := range []string{"", `{"palette":"Seeded"}`, `{"palette":"Ember"}`, `{"palette":"Tide"}`, `{"palette":"Ink"}`} {
		uassert.NoError(t, ValidateParams(ok), ok)
	}
	for _, bad := range []string{"x", `{"palette":"ember"}`, `{ "palette":"Ink"}`, `{"palette":"Ink","x":1}`, `{"palette":""}`} {
		uassert.Error(t, ValidateParams(bad), bad)
	}
	in := engine.SampleInput()
	seeded := in
	seeded.Params = `{"palette":"Seeded"}`
	uassert.Equal(t, Render(in), Render(seeded)) // the canonical default renders like ""
}

// A forced palette changes only the palette trait.
func TestForcedPaletteKeepsOtherTraits(t *testing.T) {
	for i := 0; i < 20; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		a := Traits(in)
		in.Params = `{"palette":"Ink"}`
		b := Traits(in)
		uassert.Equal(t, "Ink", b[0].Value)
		for k := 1; k < len(a); k++ {
			uassert.Equal(t, a[k].Value, b[k].Value)
		}
	}
}

// Every render passes core's SVG allowlist and stays under MaxSVGBytes.
func TestRendersAreSafeAndSmall(t *testing.T) {
	max := 0
	for i := 0; i < 200; i++ {
		in := engine.SampleInput()
		in.Seed = engine.SampleSeed(i)
		svg := Render(in)
		uassert.NoError(t, safe.AssertSVG(svg, MaxSVGBytes))
		if len(svg) > max {
			max = len(svg)
		}
	}
	uassert.True(t, max < MaxSVGBytes, "largest render too big")
	println("starter: largest render", max, "bytes")
}
