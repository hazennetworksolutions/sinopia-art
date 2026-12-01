// PKGPATH: gno.land/r/test/rubricav2gas

// Gas of the worst read through core: Register (as z1), then core.RenderWith
// of the largest leaf found (SampleSeed(3254), forced Angular + Glossed; core
// passes TokenID "0", so the folio comes from the seed). RenderWith runs what
// TokenURI runs for a token: the adapter's Render, CheckSVG and the base64
// data URI. Worst read gas = this minus z1_register_gas.
package rubricav2gas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/rubricav2"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWith(id, `{"hand":"Angular","layout":"Glossed","vellum":"Any","damage":true}`,
		"a21e2a99ab6a869d289189b53dbbbf5a83a8281709333b72cb2edfc589a47e7b")
	println(core.EngineStatus(id), len(uri))
}

// Output:
// unclaimed 34246

// Gas:
// 394945464
