// Gas of the raw render of the largest default seed over 10,000
// (SampleSeed(5539), 5,243 B).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/sima/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "9d1c09bad8be1216d9f2e4ed840dc5c248f4d58e2801aad6ce9e5a45114c3d11"
	println(len(art.Render(in)))
}

// Output:
// 5243

// Gas:
// 8640210
