// TokenURI engine side of the largest Great Göl (SampleSeed(1043)): the main
// motif is stamped at twice its size.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "0a575efa619c7f0491ffce74f19d26dbab94fd7524dca87b09895b7b12fa13a3"
	in.TokenID = "1043"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 11264

// Gas:
// 178985240
