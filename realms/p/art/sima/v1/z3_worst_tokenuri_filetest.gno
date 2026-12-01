// Gas of the engine side of the worst TokenURI: SampleSeed(5539) (5,243 B),
// render plus the allowlist check core runs on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/sima/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "9d1c09bad8be1216d9f2e4ed840dc5c248f4d58e2801aad6ce9e5a45114c3d11"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Sima 5243

// Gas:
// 23896756
