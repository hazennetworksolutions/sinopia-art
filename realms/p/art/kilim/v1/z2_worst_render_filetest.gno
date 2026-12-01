// Gas of the raw render of the largest default seed over 10,000
// (SampleSeed(2341), 8,514 B).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "af91047b67181c81a0656517e3f703f6eb363e6368ef5af21f52d14d1430f566"
	println(len(art.Render(in)))
}

// Output:
// 8514

// Gas:
// 375922626
