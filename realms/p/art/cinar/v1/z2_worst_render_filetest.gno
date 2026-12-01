// Gas of the raw render of the largest default output found (SampleSeed(590):
// a venerable Wish Tree cypress in a winter courtyard, 30 transfers,
// 22,524 B; the largest of an offline scan of 24,000 full-grown renders).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "46e71d56aea8c4429c9ceb2ef773879d133653aa18549288c9c829407d5e764f"
	in.MintHeight, in.LastMoveHeight, in.Moves, in.Height = 17605000, 36805000, 30, 46405000
	println(len(art.Render(in)))
}

// Output:
// 22524

// Gas:
// 278120891
