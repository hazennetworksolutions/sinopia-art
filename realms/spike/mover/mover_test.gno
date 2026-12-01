package mover

import (
	"chain"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/subtoken"
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/mover"

func TestMoveNeedsApprovalAndReveal(cur realm, t *testing.T) {
	alice := testutils.TestAddress("alice")
	bob := testutils.TestAddress("bob")
	self := chain.PackageAddress(selfPath)

	testing.SetRealm(testing.NewUserRealm(alice))
	subtoken.Create(cross(cur))
	tid := subtoken.Mint(cross(cur))
	// revive() keeps the half-applied ledger write of a vetoed move in test
	// mode, so the locked attempt uses its own token.
	vetoed := subtoken.Mint(cross(cur))

	// not approved yet
	uassert.AbortsContains(t, cur, "not token owner or approved", func() {
		Move(cross(cur), tid, alice, bob)
	})

	subtoken.Approve(cross(cur), tid, self)
	subtoken.Approve(cross(cur), vetoed, self)

	// approved, but the collection is still locked
	uassert.AbortsContains(t, cur, "locked until reveal", func() {
		Move(cross(cur), vetoed, alice, bob)
	})

	subtoken.Reveal(cross(cur))
	Move(cross(cur), tid, alice, bob)
	owner, _ := subtoken.OwnerOf(tid)
	uassert.Equal(t, bob, owner)
}
