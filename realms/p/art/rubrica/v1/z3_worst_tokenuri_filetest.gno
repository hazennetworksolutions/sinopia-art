// Gas of the engine side of the worst TokenURI seen: forced Cursive + Two
// Columns on SampleSeed(690) (19,853 B), render plus the allowlist check core
// runs on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "e3ba8b1458fbdac5698962c3725d18d2437cd9ab1ebb8f7d491f63ab88306259"
	in.Params = `{"script":"Cursive","layout":"Two Columns","vellum":"Any","damage":true}`
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Rubrica 19853

// Gas:
// 151030755
