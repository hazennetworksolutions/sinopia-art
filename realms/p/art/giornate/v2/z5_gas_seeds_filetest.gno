// Baseline for z4: building the 100 sample seeds and inputs, without Traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

var _ = art.MaxSVGBytes

func main() {
	seeds := make([]string, 100)
	for i := range seeds {
		seeds[i] = engine.SampleSeed(i)
	}
	in := engine.SampleInput()
	println(len(seeds), len(in.Seed))
}

// Output:
// 100 64

// Gas:
// 14627143
