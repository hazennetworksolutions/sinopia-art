// TokenURI engine side of the largest params render found (SampleSeed(1741)
// under Desert Dunes / Contorted / Forest, token 999999: karst cave, fossil
// bed, dike and sill, two faults).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "c13d8f86086e54a458238cc97fc0ef143b98c378a7b41a9cca22d1dd83e4cae5"
	in.Params = `{"era":"Desert Dunes","folding":"Contorted","surface":"Forest"}`
	in.TokenID = "999999"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 16755

// Gas:
// 211019823
