// Gas of the engine side of the worst TokenURI: SampleSeed(9101) (the
// largest of 10,000 default seeds), render plus the allowlist check core runs
// on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "d0dfa0e91a319a5ec3a2e7eaf1db394e8b4c66322d19dd02d02a86f33e198c68"
	in.TokenID = "10000"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 16677

// Gas:
// 201786488
