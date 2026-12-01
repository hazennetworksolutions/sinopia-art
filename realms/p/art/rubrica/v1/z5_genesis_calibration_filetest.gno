// Calibration: the same work as z1 for the Genesis engine, whose on-chain
// Register measured 155M gas (docs/onyx-mvp-results.md). The ratio of the two
// filetests estimates Rubrica's on-chain Register.
package main

import (
	genesis "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/genesis/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	m := genesis.Manifest()
	svg := genesis.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg), len(genesis.Traits(in)))
}

// Output:
// Genesis 3013 10

// Gas:
// 53345711
