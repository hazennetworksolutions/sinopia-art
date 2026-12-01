// Gas of Traits for 100 tokens (reader.TraitCounts batches up to 500); minus z5 (the seed loop) = Traits alone.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

var _ = art.MaxSVGBytes

func main() {
	seeds := make([]string, 100)
	for i := range seeds {
		seeds[i] = engine.SampleSeed(i)
	}
	n := 0
	in := engine.SampleInput()
	for _, s := range seeds {
		in.Seed = s
		n += len(art.Traits(in))
	}
	println(n)
}

// Output:
// 900

// Gas:
// 67167275
