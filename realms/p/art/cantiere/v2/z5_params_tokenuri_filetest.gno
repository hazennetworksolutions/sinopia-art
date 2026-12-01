// TokenURI engine side of the largest render found with params (a collection
// may pin plan, material and light): SampleSeed(356) as Terraces in painted
// plaster at night, 9,600 renders over every plan x light in painted plaster.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "7d7a6f01751dd64c702f739b8776912ffe9525b3ce0956c918bfaa8020559f14"
	in.Params = `{"plan":"Terraces","material":"Painted Plaster","light":"Night"}`
	in.TokenID = "10000"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 22345

// Gas:
// 257119444
