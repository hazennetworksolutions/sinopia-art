// Gas of the raw render of the largest default seed over 10,000
// (SampleSeed(6269), Hill Town in painted plaster, token 10000).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "9ae37b24fdefb7ee7aae24b90fe75e057ed46538cc283e347a09a8b39073b08d"
	in.TokenID = "10000"
	println(len(art.Render(in)))
}

// Output:
// 22131

// Gas:
// 198699418
