// PKGPATH: gno.land/r/test/paftagas

// Register (as z1), then core.RenderWith of the largest standalone sheet over
// 10,000 sample seeds (SampleSeed(9885), 18,224 B): engine Render + core's
// CheckSVG + base64. RenderWith gas = this minus z1_register_gas.
package paftagas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/pafta"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWith(id, "", "1b168e54b3a778f39ff7112b30db417e44ad7cea96b104260a3579131c28552b")
	println(core.EngineStatus(id), len(uri))
}

// Output:
// unclaimed 24326

// Gas:
// 617347634
