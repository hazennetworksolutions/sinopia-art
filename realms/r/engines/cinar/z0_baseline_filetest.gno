// PKGPATH: gno.land/r/test/cinargas

// Gas baseline for z1_register and z2_render_input: the same imports and a
// trivial call.
package cinargas

import (
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cinar"
)

func main(cur realm) {
	println(core.Version(), adapter.Author() != "")
}

// Output:
// sinopia-core/4 true

// Gas:
// 572607
