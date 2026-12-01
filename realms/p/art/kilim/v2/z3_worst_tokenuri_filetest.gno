// Gas of the engine side of the worst TokenURI: SampleSeed(6950) (Lattice, the
// largest of 10,000 default seeds), render plus the allowlist check core runs on
// every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "8b313e9fee39e8ac4f67db634996f22c92016fd740303116a4d463f6e4ff976a"
	in.TokenID = "10000"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 14680

// Gas:
// 193979304
