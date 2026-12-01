// TokenURI engine side of the largest Mihrab (SampleSeed(9441)): the niche
// test runs through a closure per cell, the dearest compute of the layouts.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "0f957d1a4954d7c4426a4f941570951f5c16208e638c5c6bd424ccdc4b90a6b5"
	in.TokenID = "9441"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 11100

// Gas:
// 187338861
