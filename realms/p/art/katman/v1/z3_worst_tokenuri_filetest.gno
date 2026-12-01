// Gas of the engine side of the worst demo TokenURI: SampleSeed(5552)
// (2,586 B), render plus the allowlist check core runs on every TokenURI /
// RenderWith. Store kits: r/…/engines/katman z3_worst_tokenuri.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a454a08b8feb768a73216267479d0b65803498c19cf01caa75effe2acb1de247"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Katman 2586

// Gas:
// 10960475
