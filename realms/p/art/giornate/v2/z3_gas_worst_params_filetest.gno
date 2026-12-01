// Gas of the largest params render found (Gathering x sky x stage grids, 20,000 seeds each): render + AssertSVG + Traits.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a7e96ba4f303f156d0d7b054d6b3127e8793eb950d472ab2651c8b25b5134957"
	in.Params = `{"palette":"Seeded","scene":"Gathering","sky":"Starry Vault","stage":"Nearly Done"}`
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 19997 8

// Gas:
// 165961502
