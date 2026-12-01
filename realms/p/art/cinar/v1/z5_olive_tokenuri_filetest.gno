// Gas of the largest output with params (Olive in a courtyard, SampleSeed(201),
// 22,655 B): render plus the allowlist check.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "6bed2df9adb143385c1631a015c0051dffb357f1875b91c42f94aecc8f49c055"
	in.Params = `{"species":"Olive","setting":"Courtyard"}`
	in.MintHeight, in.LastMoveHeight, in.Moves, in.Height = 15415000, 34615000, 30, 44215000
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Cinar 22655

// Gas:
// 266816515
