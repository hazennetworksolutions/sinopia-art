// Gas of the engine side of the worst TokenURI found: the z2 render plus the
// allowlist check core runs on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a21e2a99ab6a869d289189b53dbbbf5a83a8281709333b72cb2edfc589a47e7b"
	in.Params = `{"hand":"Angular","layout":"Glossed","vellum":"Any","damage":true}`
	in.TokenID = "3255"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Version, len(svg))
}

// Output:
// 2.0.0 25666

// Gas:
// 159125713
