// PKGPATH: gno.land/r/test/cinargas

// Gas of the worst living read through core: Register (as z1) plus one
// core.RenderWithInput of the largest output (SampleSeed(590), 22,524 B):
// ValidateParams, Render, the allowlist check and the base64 data URI, the
// same work as a TokenURI of that token. Worst TokenURI ~= this minus z1.
package cinargas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cinar"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWithInput(id, "", "46e71d56aea8c4429c9ceb2ef773879d133653aa18549288c9c829407d5e764f",
		17605000, 36805000, 30, 46405000, "")
	println(core.EngineStatus(id), len(uri))
}

// Output:
// unclaimed 30058

// Gas:
// 483770367
