// Gas of the raw render of the largest default seed over 10,000
// (SampleSeed(6950), Lattice, token 10000).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "8b313e9fee39e8ac4f67db634996f22c92016fd740303116a4d463f6e4ff976a"
	in.TokenID = "10000"
	println(len(art.Render(in)))
}

// Output:
// 14680

// Gas:
// 186652369
