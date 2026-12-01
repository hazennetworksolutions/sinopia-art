// Gas of the raw render of the gas-worst input found: Şal pinned on
// SampleSeed(3959) (searched over 4,000 seeds x 7 patterns by work, the top
// candidates measured here; docs/engines/ebru.md).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/ebru/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2"
	in.Params = `{"pattern":"Şal","palette":"Seeded"}`
	println(len(art.Render(in)))
}

// Output:
// 15356

// Gas:
// 585019300
