// Package tba is spike K-2 (docs/mainnet-plan.md §2.4, design §9.3): a
// sibling realm that gives every core token a token-bound account (TBA) =
// the sub-address cur.Sub("tba/<cid>/<tid>") of this realm, and lets the
// owner of the anchor token move whatever that account owns through the
// core's ordinary transfer path. Test-only; never deployed.
//
// The question it answers: can a token owned by a cur.Sub-derived address
// be moved via core.TransferFrom (and market-style via
// core.Token(cid).RealmTeller), with core's lock/move hooks still applied,
// and without any TBA-specific hook in core?
package tba

import (
	"chain"

	"gno.land/p/nt/grc721/v0"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var selfPath string

func init(cur realm) { selfPath = cur.PkgPath() }

func slug(cid, tid string) string { return "tba/" + cid + "/" + tid }

// AccountOf is the token-bound account of (cid, tid). Anyone can derive it
// off chain: chain.DerivePkgSubAddr(<this realm>, "tba/<cid>/<tid>").
func AccountOf(cid, tid string) address { return chain.DerivePkgSubAddr(selfPath, slug(cid, tid)) }

// GrcSubTellerAccount is the address grc721's own RealmSubTeller(slug)
// would act as for the same slug. It is NOT AccountOf (different
// derivation), which the test pins.
func GrcSubTellerAccount(cid, tid string) address {
	return chain.PackageAddress(chain.PackageAddress(selfPath).String() + "/" + slug(cid, tid))
}

// assertController: only the current owner of the anchor token controls
// its account. The immediate caller is the actor (same rule as core).
func assertController(cur realm, cid, tid string) {
	owner, err := core.OwnerOf(cid, tid)
	if err != nil {
		panic(err)
	}
	if cur.Previous().Address() != owner {
		panic("only the owner of the anchor token controls its account")
	}
}

// Move: the account of (cid, tid) transfers token (tcid, ttid) to `to`
// through core.TransferFrom, crossing into core AS the sub identity, so
// core's caller(cur) = cur.Previous().Address() = AccountOf(cid, tid).
func Move(cur realm, cid, tid, tcid, ttid string, to address) {
	assertController(cur, cid, tid)
	sub := cur.Sub(slug(cid, tid))
	core.TransferFrom(cross(sub), tcid, sub.Address(), to, ttid)
}

// MoveViaTeller does the same through the published *grc721.Token and a
// RealmTeller bound to the sub identity (market/v1's call shape).
func MoveViaTeller(cur realm, cid, tid, tcid, ttid string, to address) {
	assertController(cur, cid, tid)
	sub := cur.Sub(slug(cid, tid))
	if err := core.Token(tcid).RealmTeller(0, sub).TransferFrom(0, sub, sub.Address(), to, grc721.TokenID(ttid)); err != nil {
		panic(err)
	}
}

// MoveViaGrcSubTeller tries grc721's RealmSubTeller(slug) with the same
// slug. It acts as GrcSubTellerAccount, so it cannot move what AccountOf owns.
func MoveViaGrcSubTeller(cur realm, cid, tid, tcid, ttid string, to address) {
	assertController(cur, cid, tid)
	if err := core.Token(tcid).RealmSubTeller(0, cur, slug(cid, tid)).TransferFrom(0, cur, AccountOf(cid, tid), to, grc721.TokenID(ttid)); err != nil {
		panic(err)
	}
}

// Approve: the account approves an operator (e.g. market/v1) for a token
// it owns, through core.Approve (bumps core's SA-L3 nonce).
func Approve(cur realm, cid, tid, tcid, ttid string, operator address) {
	assertController(cur, cid, tid)
	sub := cur.Sub(slug(cid, tid))
	core.Approve(cross(sub), tcid, operator, ttid)
}

// MoveNested: the account of A owns B; the owner of A moves what B's
// account owns by re-entering this realm as A's sub identity.
func MoveNested(cur realm, cid, tidA, tidB, tcid, ttid string, to address) {
	assertController(cur, cid, tidA)
	subA := cur.Sub(slug(cid, tidA))
	Move(cross(subA), cid, tidB, tcid, ttid, to)
}
