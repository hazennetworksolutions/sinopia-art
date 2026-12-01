// PKGPATH: gno.land/r/test/katmangas

// Gas of the engine-author's Register tx body in the test VM: the sample
// render (demo kit), the allowlist check, the traits, the fingerprint and
// the record write. Register gas = this minus z0_baseline (plan §2.5).
package katmangas

import (
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/katman"
)

func main(cur realm) {
	testing.SetOriginCaller(adapter.Author())
	id := adapter.Register(cross(cur))
	println(core.EngineStatus(id))
}

// Output:
// unclaimed

// Gas:
// 19378233
