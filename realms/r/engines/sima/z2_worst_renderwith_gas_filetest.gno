// PKGPATH: gno.land/r/test/simagas

// The worst read through the adapter: Register (as z1), then core.RenderWith
// of the largest default seed over 10,000 (SampleSeed(5539), 5,243 B):
// engine Render + core's CheckSVG + base64, i.e. TokenURI's render path.
// RenderWith gas = this minus z1_register_gas.
package simagas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/sima"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWith(id, "", "9d1c09bad8be1216d9f2e4ed840dc5c248f4d58e2801aad6ce9e5a45114c3d11")
	println(core.EngineStatus(id), len(uri))
}

// Output:
// unclaimed 7018

// Gas:
// 72259985
