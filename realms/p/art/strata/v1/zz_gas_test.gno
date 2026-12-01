package strata

import (
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

// Gas probes: run with `gno test -print-runtime-metrics`; each test's cycle
// count (CPU gas) is one measurement. Seeds are the largest outputs found
// over 3,000 seeds (default) and 3,000 seeds x the heaviest params.

const (
	worstDefault       = "d0eec2ff8183f3eb15aa31358101102b8b8f57b6d207a56637b19f6e03fe5753" // SampleSeed(1007), 15,657 B
	worstParamsSeed    = "714ad8ca7824609eae0d18602002e6b3bbfaae7b195ea8f04859c059b832cc41" // SampleSeed(1894)
	worstParams        = `{"era":"Any","section":"Cores","bedding":"Laminated","folding":"Contorted"}` // 17,083 B
	forcedTraitsParams = `{"era":"Lapis Vein","section":"Outcrop","bedding":"Laminated","folding":"Contorted"}`
)

func TestGas0Baseline(t *testing.T) {
	uassert.True(t, true)
}

func TestGas1RenderWorstDefault(t *testing.T) {
	uassert.Equal(t, 15657, len(SVG(worstDefault)))
}

func TestGas2RenderWorstParams(t *testing.T) {
	uassert.Equal(t, 17083, len(SVGWith(worstParamsSeed, worstParams)))
}

func TestGas3RenderAndCheckWorstParams(t *testing.T) {
	s := SVGWith(worstParamsSeed, worstParams)
	uassert.NoError(t, engine.CheckSVG(Manifest(), s))
}

func TestGas4Traits100(t *testing.T) {
	in := engine.SampleInput()
	for i := 0; i < 100; i++ {
		in.Seed = golden[i%len(golden)].seed
		uassert.Equal(t, 9, len(Traits(in)))
	}
}

func TestGas5Traits100Params(t *testing.T) {
	in := engine.SampleInput()
	in.Params = forcedTraitsParams
	for i := 0; i < 100; i++ {
		in.Seed = golden[i%len(golden)].seed
		uassert.Equal(t, 9, len(Traits(in)))
	}
}

// The engine side of core.RegisterEngine: manifest, default params, the
// sample render, the allowlist check, traits and the fingerprint.
func TestGas6RegisterEngineWork(t *testing.T) {
	e := authored{}
	m := e.Manifest()
	uassert.NoError(t, engine.ValidateManifest(m))
	uassert.NoError(t, e.ValidateParams(""))
	svg := e.Render(engine.SampleInput())
	uassert.NoError(t, engine.CheckSVG(m, svg))
	uassert.NoError(t, engine.ValidateTraits(m, e.Traits(engine.SampleInput())))
	uassert.Equal(t, golden[0].hash, sha(svg))
}
