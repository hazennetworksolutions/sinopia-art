// Gas of the largest params render found (630 params combinations x 300 seeds).
package main

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
)

func main() {
	in := engine.SampleInput()
	in.Seed = "14fd6428a6c61e9ebb11f64652dbf72bf7b6abdd028ec2831c35e18a8d081ee8"
	in.Params = `{"palette":"Cinnabar","stage":"Nearly Done","patches":"Countless","grain":true}`
	svg := art.Render(in)
	if err := engine.CheckSVG(art.Manifest(), svg); err != nil {
		panic(err)
	}
	println(len(svg), len(art.Traits(in)))
}

// Output:
// 14480 9

// Gas:
// 127345298
