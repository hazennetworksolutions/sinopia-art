// Gas of one Traits call (the reader asks for 200-500 per query). The
// canonical-JSON params path is the dearer one: it parses the params.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "46e71d56aea8c4429c9ceb2ef773879d133653aa18549288c9c829407d5e764f"
	in.MintHeight, in.LastMoveHeight, in.Moves, in.Height = 17605000, 36805000, 30, 46405000
	in.Params = `{"species":"Judas Tree","setting":"Courtyard"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[3].Value, ts[7].Value)
}

// Output:
// 8 Judas Tree Venerable Rare

// Gas:
// 1822154
