// Gas of the engine side of the worst TokenURI: the z2 input, render plus
// the allowlist check core runs on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/ebru/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2"
	in.Params = `{"pattern":"Şal","palette":"Seeded"}`
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Ebru 15356

// Gas:
// 592548732
