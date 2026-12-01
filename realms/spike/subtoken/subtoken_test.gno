package subtoken

import (
	"chain"
	"chain/banker"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var (
	alice = testutils.TestAddress("alice")
	bob   = testutils.TestAddress("bob")
)

const selfPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/subtoken"

// One test, because the realm holds a single token: create -> locked
// transfer -> reveal -> transfer -> sub-treasury sweep.
//
// revive() does not roll back state in test mode (interrealm v2 §9.1), and
// grc721 runs extension hooks AFTER the ledger write, so a vetoed token is
// left half-moved in memory. Each veto therefore uses its own throwaway
// token; on chain the whole transaction reverts.
func TestSubRealmTokenLockAndTreasury(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(alice))
	id := Create(cross(cur))

	// (b) the sub-realm path is kept in the token id.
	uassert.True(t, strings.HasPrefix(id, selfPath+"#"+tokenSub+".SPK."), "token id: "+id)

	vetoTransfer := Mint(cross(cur))
	vetoBurn := Mint(cross(cur))
	tid := Mint(cross(cur))
	owner, err := OwnerOf(tid)
	uassert.NoError(t, err)
	uassert.Equal(t, alice, owner)

	// (c) locked until reveal: transfer and burn are vetoed, mint is not.
	uassert.AbortsContains(t, cur, "locked until reveal", func() {
		Transfer(cross(cur), vetoTransfer, bob)
	})
	uassert.AbortsContains(t, cur, "locked until reveal", func() {
		Burn(cross(cur), vetoBurn)
	})
	uassert.Equal(t, 0, Moves())

	Reveal(cross(cur))
	Transfer(cross(cur), tid, bob)
	owner, _ = OwnerOf(tid)
	uassert.Equal(t, bob, owner)
	uassert.Equal(t, 1, Moves())

	// royalty receiver is the derived sub-address.
	recv, amt, err := RoyaltyInfo(tid, 10_000)
	uassert.NoError(t, err)
	uassert.Equal(t, RoyaltyAddress(), recv)
	uassert.Equal(t, int64(500), amt)

	// (b) coins on the sub-address are spendable by the host only via cur.Sub.
	testing.IssueCoins(RoyaltyAddress(), chain.Coins{{"ugnot", 1234}})
	before := banker.NewReadonlyBanker().GetCoin(bob, "ugnot")
	uassert.Equal(t, int64(1234), Sweep(cross(cur), bob))
	uassert.Equal(t, before+1234, banker.NewReadonlyBanker().GetCoin(bob, "ugnot"))
	uassert.Equal(t, int64(0), RoyaltyBalance())
}
