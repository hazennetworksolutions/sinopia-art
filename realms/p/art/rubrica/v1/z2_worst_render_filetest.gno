// Gas of the largest default-params render among SampleSeed(0..999)
// (seed 849, 19,308 B), render only.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "75087d6b15099fec8f82610f16562c0a3179034b756239f8dea534538a82b7db"
	println(art.Manifest().Name, len(art.Render(in)))
}

// Output:
// Rubrica 19308

// Gas:
// 80786301
