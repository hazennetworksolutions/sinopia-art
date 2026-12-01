// Gas of 100 Traits() calls (what reader.TraitCounts / StudioTraits do per
// token): (gas - baseline) / 100 is the per-token cost.
package main

import (
	"strconv"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	base := in.Seed[:60]
	n := 0
	for i := 0; i < 100; i++ {
		in.Seed = base + strconv.Itoa(1000+i)
		n += len(art.Traits(in))
	}
	println(art.Manifest().Version, n)
}

// Output:
// 2.0.0 800

// Gas:
// 55850576
