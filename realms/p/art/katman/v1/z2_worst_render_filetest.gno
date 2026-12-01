// Gas of the raw render of the largest demo token over 10,000 sample seeds
// (SampleSeed(5552), Terracotta, 2,586 B).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a454a08b8feb768a73216267479d0b65803498c19cf01caa75effe2acb1de247"
	println(len(art.Render(in)))
}

// Output:
// 2586

// Gas:
// 2684771
