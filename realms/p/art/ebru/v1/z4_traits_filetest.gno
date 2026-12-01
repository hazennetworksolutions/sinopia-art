// Gas of one Traits call (the reader asks for 200-500 per query). The
// canonical-JSON params path is the dearer one: it parses the params.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/ebru/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2"
	in.Params = `{"pattern":"Bülbül Yuvası","palette":"Sinopia"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[7].Value)
}

// Output:
// 8 Bülbül Yuvası Legendary

// Gas:
// 2093085
