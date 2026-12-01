// Gas of the largest render found (SampleSeed(3254), forced Angular +
// Glossed, token 3255: Full Illumination, 25,666 B), render only.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "a21e2a99ab6a869d289189b53dbbbf5a83a8281709333b72cb2edfc589a47e7b"
	in.Params = `{"hand":"Angular","layout":"Glossed","vellum":"Any","damage":true}`
	in.TokenID = "3255"
	println(art.Manifest().Version, len(art.Render(in)))
}

// Output:
// 2.0.0 25666

// Gas:
// 83229913
