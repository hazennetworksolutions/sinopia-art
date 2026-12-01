// Gas of the engine side of the worst TokenURI: render plus the allowlist
// check core runs on every TokenURI / RenderWith / RenderWithInput.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "46e71d56aea8c4429c9ceb2ef773879d133653aa18549288c9c829407d5e764f"
	in.MintHeight, in.LastMoveHeight, in.Moves, in.Height = 17605000, 36805000, 30, 46405000
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg))
}

// Output:
// Cinar 22524

// Gas:
// 298672637
