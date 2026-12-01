// Gas of the largest default-params render over 50,000 sample seeds (SampleSeed(41700)): render + AssertSVG + Traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "580fc5a84fe5eaf19502059c3aa994bfa3427bc7a3a6a01af48a62c40641d89b"
	in.Params = ``
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 19382 8

// Gas:
// 158123129
