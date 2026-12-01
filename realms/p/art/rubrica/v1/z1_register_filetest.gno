// Gas of what core.RegisterEngine asks of the engine: the sample render, the
// allowlist check of it and its traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(art.Manifest().Name, len(svg), len(art.Traits(in)))
}

// Output:
// Rubrica 17249 9

// Gas:
// 122902569
