// Gas of what Register does with the engine: render the sample, AssertSVG, Traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	// fingerprint seed
	in.Params = ``
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 7861 9

// Gas:
// 63561580
