// Gas of one placed Traits call (core.TokenTraits; the reader asks for many
// per query): placement plus the sheet survey, no rendering.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
)

func main() {
	p := art.Placement("1", 200, "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb")
	cfg, _ := art.ParseParams(art.DefaultParams)
	ts := art.SheetTraits("0a6c4f7913a7bdaa3253ba4d0f19ac31eb8a6d71a9d7be9cfcf8dcc1b3cce9c2", cfg, p)
	println(len(ts), ts[0].Value)
}

// Output:
// 8 D3

// Gas:
// 42832868
