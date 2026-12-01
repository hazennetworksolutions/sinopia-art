// PKGPATH: gno.land/r/test/giornatev2gas

// Worst-case TokenURI through the adapter: Register (as z1), then core's
// checked render of the largest params render found (19,997 B), i.e. Render + CheckSVG + base64 data URI, the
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
	uri := core.RenderWith(id, `{"palette":"Seeded","scene":"Gathering","sky":"Starry Vault","stage":"Nearly Done"}`, "a7e96ba4f303f156d0d7b054d6b3127e8793eb950d472ab2651c8b25b5134957")
	println(len(uri))
}

// Output:
// 26690

// Gas:
// 296836112
