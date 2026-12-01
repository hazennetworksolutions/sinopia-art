// Gas of one Traits call (the reader asks for 200-500 per query). The
// canonical-JSON params path is the dearer one: it parses the params.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "8b313e9fee39e8ac4f67db634996f22c92016fd740303116a4d463f6e4ff976a"
	in.Params = `{"intent":"Strength","layout":"Mihrab","dyes":"Saffron & Plum"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[3].Value)
}

// Output:
// 8 Strength Mihrab

// Gas:
// 2125559
