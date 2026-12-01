// PKGPATH: gno.land/r/test/paftagas

// Gas baseline for z1_register / z2_worst_renderwith: the same imports and a
// trivial call.
package paftagas

import (
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/pafta"
)

func main(cur realm) {
	println(core.Version(), adapter.Author() != "")
}

// Output:
// sinopia-core/4 true

// Gas:
// 586320
