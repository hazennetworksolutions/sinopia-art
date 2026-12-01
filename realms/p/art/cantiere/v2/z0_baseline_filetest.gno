// Gas baseline: package loading plus a trivial call. Subtract it from the
// other z*_filetest.gno numbers to get the engine's own work.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	println(art.Manifest().Version, len(in.Seed))
}

// Output:
// 2.0.0 64

// Gas:
// 1131589
