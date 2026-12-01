// Gas of the largest standalone sheet over 10,000 sample seeds
// (SampleSeed(9885), 18,224 B): what core.RenderWith runs on the engine side, plus the
// allowlist check. A standalone sheet also computes the index map twice
// (its own place, then the drawing).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = engine.SampleSeed(9885)
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Pafta 18224

// Gas:
// 276840012
