// PKGPATH: gno.land/r/test/paftagas

// A real placed TokenURI on core: setup, a commit-reveal collection of 256,
// 3 tokens sold, the creator's reveal (Final), then core.TokenURI of token 1
// (core lookup, the adapter's Input.Salt + seed check + placement, the sheet,
// CheckSVG, base64). TokenURI gas = this minus z4_lifecycle_base.
package paftagas

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/pafta"
)

const minterPath = "gno.land/r/test/paftaminter"

func life(cur realm) string {
	admin := address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	id := "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/pafta"
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minterPath))
	testing.SetOriginCaller(adapter.Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	adapter.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(adapter.Author()))
	core.ClaimEngine(cross(cur), id)
	who := adapter.Author()
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(minterPath))
	cid := core.CreateCollection(cross(cur), who, types.CollectionSpec{
		Name: "Atlas", Symbol: "PAF", EngineID: id, MaxSupply: 256, RoyaltyBps: 500,
		PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	})
	h := runtime.ChainHeight()
	secret := "pafta-gas-secret-0123456789abcdef0123456789"
	testing.SetRealm(testing.NewCodeRealm(minterPath))
	core.Launch(cross(cur), cid, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 20, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret)})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minterPath))
	core.MintTo(cross(cur), cid, testutils.TestAddress("buyer"), 3)
	skip(21)
	testing.SetRealm(testing.NewUserRealm(who))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	return cid
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func main(cur realm) {
	cid := life(cur)
	uri, _ := core.TokenURI(cid, "1")
	println(len(uri))
}

// Output:
// 10058

// Gas:
// 480150659
