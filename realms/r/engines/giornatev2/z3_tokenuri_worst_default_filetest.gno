// PKGPATH: gno.land/r/test/giornatev2gas

// Worst-case TokenURI through the adapter: Register (as z1), then core's
// checked render of the largest default render over 50,000 seeds (19,382 B), i.e. Render + CheckSVG + base64 data URI, the
// engine path of core.TokenURI. TokenURI side = this minus z1.
package giornatev2gas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/giornatev2"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	uri := core.RenderWith(id, ``, "580fc5a84fe5eaf19502059c3aa994bfa3427bc7a3a6a01af48a62c40641d89b")
	println(len(uri))
}

// Output:
// 25870

// Gas:
// 286635997
