// Gas of the raw render of the largest default seed over 10,000
// (SampleSeed(9101): Desert Dunes, aquifer, fossil bed, vein swarm,
// unconformity; token 10000).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "d0dfa0e91a319a5ec3a2e7eaf1db394e8b4c66322d19dd02d02a86f33e198c68"
	in.TokenID = "10000"
	println(len(art.Render(in)))
}

// Output:
// 16677

// Gas:
// 158563909
