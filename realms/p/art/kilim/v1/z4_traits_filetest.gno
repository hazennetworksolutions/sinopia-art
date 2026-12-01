// Gas of one Traits call (the reader asks for 200-500 per query). The
// canonical-JSON params path is the dearer one: it parses the params.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "af91047b67181c81a0656517e3f703f6eb363e6368ef5af21f52d14d1430f566"
	in.Params = `{"dyes":"Sinopia Earth","field":"Ladder","loom":"Coarse","abrash":false}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[7].Value)
}

// Output:
// 8 Sinopia Earth Common

// Gas:
// 1722103
