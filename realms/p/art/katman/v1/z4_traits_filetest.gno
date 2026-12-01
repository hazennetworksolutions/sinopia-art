// Gas of one demo Traits call with canonical params (the reader asks for
// 200-500 per query): params parse plus six weighted draws.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a454a08b8feb768a73216267479d0b65803498c19cf01caa75effe2acb1de247"
	in.Params = `{"store":0,"palette":"Kit Colours"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value)
}

// Output:
// 6 Polka

// Gas:
// 1790497
