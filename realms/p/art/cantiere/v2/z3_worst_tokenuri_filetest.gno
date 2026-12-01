// Gas of the engine side of the worst TokenURI with default params:
// SampleSeed(6269) (the largest of 10,000 default seeds), render plus the
// allowlist check core runs on every TokenURI / RenderWith.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "9ae37b24fdefb7ee7aae24b90fe75e057ed46538cc283e347a09a8b39073b08d"
	in.TokenID = "10000"
	m := art.Manifest()
	svg := art.Render(in)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(len(svg))
}

// Output:
// 22131

// Gas:
// 257105832
