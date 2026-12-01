// Gas of one Traits call (the reader asks for 200-500 per query): params
// parsing, six draws and the 36-parcel town plan; no render.
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "9ae37b24fdefb7ee7aae24b90fe75e057ed46538cc283e347a09a8b39073b08d"
	in.Params = `{"plan":"Citadel","material":"Painted Plaster","light":"Night"}`
	ts := art.Traits(in)
	println(len(ts), ts[0].Value, ts[4].Value)
}

// Output:
// 8 Citadel Tower

// Gas:
// 4426159
