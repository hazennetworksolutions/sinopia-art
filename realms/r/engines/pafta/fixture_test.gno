package pafta

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Integration fixtures: real core, this adapter and a test minter realm
// (tMinter, approved by minter.add) that calls core the way mint/v1 does.
// Test-mode rules (realms/README.md): testing.SetRealm sits in the same
// function as the cross call it is meant for; realm state persists across
// the tests of this package.

const (
	ns      = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	tMinter = "gno.land/r/test/paftaminter"
	selfID  = "gno.land/r/" + ns + "/sinopia/engines/pafta"
)

var (
	admin   = address(ns) // core's initial admin and this engine's author
	buyer   = testutils.TestAddress("pafta-buyer")
	isSetup bool
)

func setup(cur realm) {
	if isSetup {
		return
	}
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(admin)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, tMinter))
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewUserRealm(Author()))
	Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), selfID)
	isSetup = true
}

// create opens a Draft as the engine author (a closed signature engine:
// only the author creates collections).
func create(cur realm, params string, supply int64) string {
	setup(cur)
	who := Author()
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return core.CreateCollection(cross(cur), who, types.CollectionSpec{
		Name: "Pafta Atlas", Symbol: "PAF", Description: "one map", EngineID: selfID, Params: params,
		MaxSupply: supply, RoyaltyBps: 500,
		PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	})
}

func secretFor(cid, tag string) string { return strings.Repeat("p", 40) + tag + cid }

// launch schedules a commit-reveal sale h+1 .. h+span without the beacon
// (none is configured in unit tests: creator-only).
func launch(cur realm, cid, tag string, span int64) {
	h := runtime.ChainHeight()
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + span, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid, tag)),
	})
}

func launchOpen(cur realm, cid string, span int64) {
	h := runtime.ChainHeight()
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), cid, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + span, Mode: types.ModeOpen})
}

func mintN(cur realm, cid string, n int64) {
	for n > 0 {
		k := n
		if k > core.MaxMintPerTx {
			k = core.MaxMintPerTx
		}
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		core.MintTo(cross(cur), cid, buyer, k)
		n -= k
	}
}

func reveal(cur realm, cid, tag string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(Author()))
	core.RevealCreatorSecret(cross(cur), cid, secretFor(cid, tag))
}

func finalizeOpen(cur realm, cid string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(buyer))
	core.Finalize(cross(cur), cid)
}

// skip advances n blocks and keeps the rest of the test context.
func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func decodeURI(uri string) string {
	const p = "data:image/svg+xml;base64,"
	if !strings.HasPrefix(uri, p) {
		panic("not an SVG data URI")
	}
	raw, err := base64.StdEncoding.DecodeString(uri[len(p):])
	if err != nil {
		panic(err)
	}
	return string(raw)
}
