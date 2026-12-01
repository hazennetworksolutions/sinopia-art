// Gas of the largest default-params render found over 20,000 seeds (render + AssertSVG + Traits).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "ba9d07067dd0a0409d8a26647f7f97c1a21b2ed9fae00b40714ad012b49d0af3"
	in.Params = ``
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 14663 9

// Gas:
// 125493570
