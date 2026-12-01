// Gas of one Traits call (the reader asks for 200-500 per query). The
// canonical-JSON params path is the dearer one: it parses the params.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "d0dfa0e91a319a5ec3a2e7eaf1db394e8b4c66322d19dd02d02a86f33e198c68"
	in.Params = `{"era":"Lapis Vein","folding":"Contorted","surface":"Snow"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[4].Value, ts[6].Value)
}

// Output:
// 8 Lapis Vein Contorted Snow

// Gas:
// 1926068
