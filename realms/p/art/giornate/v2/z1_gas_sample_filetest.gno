// Gas of what Register does with the engine: render the sample, AssertSVG, Traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "abeba0263fe30fdfb399beaa73b2b05c5149e1862597f3744a72266b95d57675"
	in.Params = ``
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 5433 8

// Gas:
// 41325458
