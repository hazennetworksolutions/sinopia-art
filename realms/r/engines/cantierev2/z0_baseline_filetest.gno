// PKGPATH: gno.land/r/test/cantierev2gas

// Gas baseline for z1_register: the same imports and a trivial call.
package cantierev2gas

import (
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/cantierev2"
)

func main(cur realm) {
	println(core.Version(), adapter.Author() != "")
}

// Output:
// sinopia-core/4 true

// Gas:
// 573603
