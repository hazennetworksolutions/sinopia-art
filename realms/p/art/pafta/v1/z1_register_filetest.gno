// Gas of what core.RegisterEngine asks of the engine: ValidateParams(""),
// the sample render (a standalone sheet), the allowlist check of it and its
// traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	m := art.Manifest()
	if err := art.ValidateParams(""); err != nil {
		panic(err)
	}
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg), len(art.Traits(in)))
}

// Output:
// Pafta 9522 8

// Gas:
// 262455309
