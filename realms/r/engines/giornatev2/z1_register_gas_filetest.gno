// PKGPATH: gno.land/r/test/giornatev2gas

// Gas of the engine-author's Register tx body in the test VM: the sample
// render, the allowlist check, the traits, the fingerprint and the record
// write. Register gas = this minus z0_baseline (plan §2.5).
package giornatev2gas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/giornatev2"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	println(core.EngineStatus(id))
}

// Output:
// unclaimed

// Gas:
// 56787689
