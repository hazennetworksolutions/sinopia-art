// PKGPATH: gno.land/r/test/ebrugas

// The worst read through the adapter: Register (as z1), then core.RenderWith
// of the gas-worst input found (Şal pinned on SampleSeed(3959), 15,356 B):
// engine Render + core's CheckSVG + base64, i.e. TokenURI's render path.
// RenderWith gas = this minus z1_register_gas.
package ebrugas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/ebru"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWith(id, `{"pattern":"Şal","palette":"Seeded"}`, "2d6129285f93c914d9b698d218dde629101d299d696be2e88bc0c7eb84def9c2")
	println(core.EngineStatus(id), len(uri))
}

// Output:
// unclaimed 20502

// Gas:
// 878056377
