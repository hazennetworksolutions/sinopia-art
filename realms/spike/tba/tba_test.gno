package tba

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"errors"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Fixture: the core (written against sinopia3, ported to the sinopia4 v2
// packages and K-1 argument order by WP-Z), driven from outside like mint/v1
// would. Caveat (same as core's fixture): revive() keeps a half-applied
// ledger write of a vetoed transfer, so veto checks use throwaway tokens.

var (
	tAdmin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	tAuthor  = testutils.TestAddress("author")
	tCreator = testutils.TestAddress("creator")
	alice    = testutils.TestAddress("alice")
	bob      = testutils.TestAddress("bob")
	carol    = testutils.TestAddress("carol")
	dave     = testutils.TestAddress("dave")
)

const (
	tMinter = "gno.land/r/test/minter"
	tEngine = "gno.land/r/test/tbaengine"
	tMarket = "gno.land/r/test/market"
)

type testEngine struct{}

func (testEngine) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "TBA", Version: "1", Author: tAuthor,
		TraitTypes: []string{"Head"}, MaxSVGBytes: 4096, Kind: engine.KindSVG,
	}
}

// engine/v2 methods (sinopia4 core, WP-Z port): static traits, no gate, no media.
func (testEngine) TraitTypes(p string) []string             { return []string{"Head"} }
func (testEngine) CheckLaunch(cid, p string, n int64) error { return nil }
func (testEngine) Media(in engine.Input) engine.Media       { return engine.Media{} }

func (testEngine) ValidateParams(p string) error {
	if p == "" {
		return nil
	}
	return errors.New("bad params")
}

func (testEngine) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Head", Value: in.Seed[:8]}}
}

func (testEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>tba|` + in.Seed + "|" + in.TokenID + `</desc></svg>`
}

var ready bool

func setup(cur realm) {
	if ready {
		return
	}
	ready = true
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, tMinter))
	testing.SetOriginCaller(tAuthor) // core v4 (WP-J J-2): the manifest author signs the registration
	testing.SetRealm(testing.NewCodeRealm(tEngine))
	core.RegisterEngine(cross(cur), testEngine{}, "")
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	core.ClaimEngine(cross(cur), tEngine)
	core.SetEnginePolicy(cross(cur), tEngine, core.PolicyOpen)
}

func secretFor(cid string) string { return strings.Repeat("s", 32) + "-" + cid }

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

// openCollection creates a collection of `supply` and launches it (no
// beacon: creator-only reveal), then skips to the sale start.
func openCollection(cur realm, supply int64) string {
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	cid := core.CreateCollection(cross(cur), tCreator, types.CollectionSpec{
		Name: "TBA", Symbol: "TBA", EngineID: tEngine, MaxSupply: supply, RoyaltyBps: 500,
		PrimaryPayees: tCreator.String() + ":10000", RoyaltyPayees: tCreator.String() + ":10000",
	})
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)),
	})
	skip(10)
	return cid
}

func mintTo(cur realm, cid string, to address, n int64) {
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.MintTo(cross(cur), cid, to, n)
}

// finalCollection: sold out to alice (tokens 1..n), creator revealed → Final.
func finalCollection(cur realm, n int64) string {
	cid := openCollection(cur, n)
	mintTo(cur, cid, alice, n)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	core.RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	return cid
}

func owner(cid, tid string) address {
	o, err := core.OwnerOf(cid, tid)
	if err != nil {
		panic(err)
	}
	return o
}

func userTransfer(cur realm, from address, cid, tid string, to address) {
	testing.SetRealm(testing.NewUserRealm(from))
	core.TransferFrom(cross(cur), cid, from, to, tid)
}

func TestTBA(cur realm, t *testing.T) {
	cid := finalCollection(cur, 6)
	uassert.Equal(t, "final", core.Info(cid).State.String())
	A, B, C, D, E := "1", "2", "3", "4", "5"
	accA := AccountOf(cid, A)

	// K2-1 the account address is the cur.Sub address, derivable off chain,
	// and differs from grc721's RealmSubTeller(slug) account.
	uassert.Equal(t, chain.DerivePkgSubAddr(selfPath, "tba/"+cid+"/"+A), accA)
	uassert.Equal(t, chain.PackageAddress(selfPath+"#tba/"+cid+"/"+A), accA)
	uassert.NotEqual(t, GrcSubTellerAccount(cid, A), accA)
	t.Logf("K2 selfPath=%s accA=%s grcSubTeller=%s", selfPath, accA.String(), GrcSubTellerAccount(cid, A).String())

	// K2-2 a token can be sent to the account by its owner (plain core call).
	userTransfer(cur, alice, cid, B, accA)
	uassert.Equal(t, accA, owner(cid, B))

	// K2-3 only the anchor's owner controls the account.
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "only the owner of the anchor token", func() {
		Move(cross(cur), cid, A, cid, B, bob)
	})

	// K2-4 grc721's RealmSubTeller with the same slug is a different
	// account: it cannot move what the cur.Sub account owns.
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "not token owner or approved", func() {
		MoveViaGrcSubTeller(cross(cur), cid, A, cid, B, bob)
	})
	uassert.Equal(t, accA, owner(cid, B))

	// K2-5 THE QUESTION: the anchor owner moves B out of the account via
	// core.TransferFrom (crossing as the sub identity); core's hook ran
	// (move counter bumped).
	movesBefore := core.TokenMoves(cid, B)
	testing.SetRealm(testing.NewUserRealm(alice))
	Move(cross(cur), cid, A, cid, B, carol)
	uassert.Equal(t, carol, owner(cid, B))
	uassert.Equal(t, movesBefore+1, core.TokenMoves(cid, B))
	t.Logf("K2 Move via core.TransferFrom: owner(B)=carol moves %d->%d", movesBefore, core.TokenMoves(cid, B))

	// K2-6 control follows the anchor token: alice sells A to bob.
	userTransfer(cur, carol, cid, B, accA)
	userTransfer(cur, alice, cid, A, bob)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "only the owner of the anchor token", func() {
		Move(cross(cur), cid, A, cid, B, alice)
	})
	testing.SetRealm(testing.NewUserRealm(bob))
	MoveViaTeller(cross(cur), cid, A, cid, B, bob)
	uassert.Equal(t, bob, owner(cid, B))
	t.Logf("K2 MoveViaTeller (RealmTeller(sub)) ok: owner(B)=bob")

	// K2-7 the account approves a market realm through core.Approve (SA-L3
	// nonce bumps), and the market moves the token as itself.
	userTransfer(cur, bob, cid, B, accA)
	market := chain.PackageAddress(tMarket)
	n0, _ := core.ApprovalNonces(cid, B, accA, market)
	testing.SetRealm(testing.NewUserRealm(bob))
	Approve(cross(cur), cid, A, cid, B, market)
	n1, _ := core.ApprovalNonces(cid, B, accA, market)
	uassert.Equal(t, n0+1, n1)
	testing.SetRealm(testing.NewCodeRealm(tMarket))
	core.TransferFrom(cross(cur), cid, accA, dave, B)
	uassert.Equal(t, dave, owner(cid, B))

	// K2-8 nested: A's account owns C, C's account owns D; bob (owner of A)
	// moves D by re-entering this realm as A's sub identity.
	userTransfer(cur, alice, cid, D, AccountOf(cid, C))
	userTransfer(cur, alice, cid, C, accA)
	testing.SetRealm(testing.NewUserRealm(bob))
	MoveNested(cross(cur), cid, A, C, cid, D, bob)
	uassert.Equal(t, bob, owner(cid, D))
	t.Logf("K2 nested move ok: owner(D)=bob")

	// K2-9 cycle: a token sent to its own account is locked for good
	// (nobody is ever its owner's controller).
	userTransfer(cur, alice, cid, E, AccountOf(cid, E))
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "only the owner of the anchor token", func() {
		Move(cross(cur), cid, E, cid, E, alice)
	})

	// K2-10 core's reveal lock (I-11) still applies to tokens the account
	// owns: mint (allowed while locked) to accA, then the move is vetoed.
	cid2 := openCollection(cur, 5)
	mintTo(cur, cid2, accA, 1)
	uassert.Equal(t, accA, owner(cid2, "1"))
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "locked until the collection is final", func() {
		Move(cross(cur), cid, A, cid2, "1", bob)
	})
}

// K2 x non-transferable (core-final round, I-20): a soulbound token minted
// to a token-bound account never leaves it — not through core.TransferFrom
// as the sub identity, not through a RealmTeller (core's grc721 hook), and
// it cannot be approved. What core cannot see: control of the account
// itself follows the anchor token, so selling the anchor hands the
// account, soulbound token included, to the buyer. Soulbound binds a token
// to an address; for a realm address that is the realm's own rule.
func TestTBASoulbound(cur realm, t *testing.T) {
	cid := finalCollection(cur, 2)
	A := "1"
	accA := AccountOf(cid, A)
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	sb := core.CreateCollection(cross(cur), tCreator, types.CollectionSpec{
		Name: "Badge", Symbol: "BDG", EngineID: tEngine, MaxSupply: 2, Soulbound: true,
		PrimaryPayees: tCreator.String() + ":10000", RoyaltyPayees: tCreator.String() + ":10000",
	})
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), sb, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), sb, "creator", secretFor(sb)),
	})
	skip(10)
	mintTo(cur, sb, accA, 2)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	core.RevealCreatorSecret(cross(cur), sb, secretFor(sb))
	uassert.Equal(t, "final", core.Info(sb).State.String())
	uassert.Equal(t, accA, core.FirstOwner(sb, "1"))

	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "non-transferable", func() { Move(cross(cur), cid, A, sb, "1", bob) })
	uassert.AbortsContains(t, cur, "non-transferable", func() {
		Approve(cross(cur), cid, A, sb, "1", chain.PackageAddress(tMarket))
	})
	// throwaway token 2: a vetoed grc721 hook leaves it half-moved in test memory
	uassert.AbortsContains(t, cur, "non-transferable", func() { MoveViaTeller(cross(cur), cid, A, sb, "2", bob) })
	uassert.Equal(t, accA, owner(sb, "1"))
	uassert.Equal(t, int64(0), core.TokenMoves(sb, "1"))

	// the anchor moves; the account (and its badge) now answers to bob
	userTransfer(cur, alice, cid, A, bob)
	uassert.Equal(t, accA, owner(sb, "1"))
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "non-transferable", func() { Move(cross(cur), cid, A, sb, "1", bob) })
}
