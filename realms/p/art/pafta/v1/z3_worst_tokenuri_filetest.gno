// Gas of the engine side of the worst placed TokenURI: the post-reveal
// placement (two sha256 and the Feistel permutation), the largest placed
// sheet over 40 maps x 256 sheets (17,660 B) and core's allowlist check.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	p := art.Placement("1", 200, "234752ee8cc644aec293d3a21b56754db3edb585654278c4ffd6ee80cab975fb")
	m := art.Manifest()
	place := art.Place{MapSeed: "df2b7aa2412a5daf90b7dbb9a15d6566f340e9c20aac78c693e60976515b7406", Tile: 18}
	svg := art.SheetSVG("0a6c4f7913a7bdaa3253ba4d0f19ac31eb8a6d71a9d7be9cfcf8dcc1b3cce9c2", art.Defaults(), place)
	if err := engine.CheckSVG(m, svg); err != nil {
		panic(err)
	}
	println(m.Name, len(svg), p.Tile >= 0)
}

// Output:
// Pafta 17660 true

// Gas:
// 268231671
