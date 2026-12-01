package market

// Security audit regressions (2026-10-31, internal security audit).
// SA-L3 / I-8 gap (re-approval) and SA-I5 (fee snapshot at listing).

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// SA-L3 — a listing made stale by revoking the approval used to come back
// to life when the seller later approved the market again (here:
// SetApprovalForAll to list another token). It must stay dead.
func TestRegress_L3_ListingStaysDeadAfterReapproval(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)
	listed(cur, cid, "1", 100) // alice, per-token approval

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), cid, address(""), "1") // alice "withdraws" token 1
	uassert.Equal(t, "null", ListingOf(cid, "1"))

	// weeks later: alice lists token 2 with a collection-wide approval
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, true)
	testing.SetRealm(testing.NewUserRealm(alice))
	List(cross(cur), cid, "2", 900_000)

	// SAFE: the forgotten listing of token 1 stays dead
	uassert.Equal(t, "null", ListingOf(cid, "1"))
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"live":false`))
	testing.SetOriginSend(chain.Coins{{"ugnot", 100 + tokenDeposit}}) // no coins issued: the call aborts
	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.AbortsContains(t, cur, "stale", func() { Buy(cross(cur), cid, "1", 100) })
	testing.SetOriginSend(chain.Coins{})

	// re-approving the very token does not revive it either
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), cid, marketAddr, "1")
	uassert.Equal(t, "null", ListingOf(cid, "1"))
	testing.SetRealm(testing.NewUserRealm(carol))
	CancelStale(cross(cur), cid, "1")
	owner, _ := core.OwnerOf(cid, "1")
	uassert.Equal(t, alice, owner)

	// the token-2 listing (approval-for-all) dies with a revoke and stays
	// dead after approving all again
	mustListingOf(t, cid, "2")
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, false)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, true)
	uassert.Equal(t, "null", ListingOf(cid, "2"))
	uassert.True(t, strings.Contains(Listing(cid, "2"), `"live":false`))

	// a fresh listing after re-approval is live, and approving another
	// operator does not touch it
	testing.SetRealm(testing.NewUserRealm(alice))
	fresh := List(cross(cur), cid, "2", 700)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, bob, true)
	uassert.True(t, strings.Contains(ListingOf(cid, "2"), `"id":"`+fresh+`"`))
	testing.SetRealm(testing.NewUserRealm(alice))
	Cancel(cross(cur), cid, "2")
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, false)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, bob, false)
}

// SA-I5 — the secondary protocol fee is pinned at listing time: a later fee
// rise does not apply to an existing listing.
func TestRegress_I5_SecondaryFeePinnedAtListing(cur realm, t *testing.T) {
	cid := finalDrop(cur, 1)
	listed(cur, cid, "1", 10_000)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	op := core.ProposeOp(cross(cur), core.OpFeeSecondary, "500")
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), op)
	uassert.Equal(t, int64(500), core.FeeConfig().SecondaryBps)

	treasuryBefore := balance(treasury)
	marketBefore := balance(marketAddr)
	attachCoins(10_000 + tokenDeposit)
	testing.SetRealm(testing.NewUserRealm(carol))
	Buy(cross(cur), cid, "1", 10_000)
	testing.SetOriginSend(chain.Coins{})
	uassert.Equal(t, treasuryBefore+250, balance(treasury), "fee at listing: 250 bps")
	uassert.Equal(t, marketBefore, balance(marketAddr), "I-3: the market keeps nothing")

	testing.SetRealm(testing.NewUserRealm(admin))
	op = core.ProposeOp(cross(cur), core.OpFeeSecondary, "250")
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), op)
}

// CV-L2 — the deposit return is core's listing.deposit pinned at List: a
// later change (e.g. after a storage_price change) applies to new listings
// only; Buy charges and pays the pinned amount; the op is capped.
func TestRegress_CVL2_DepositPinnedAtList(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)
	listed(cur, cid, "1", 10_000) // pins tokenDeposit
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	uassert.AbortsContains(t, cur, "above cap", func() {
		core.ProposeOp(cross(cur), core.OpListingDeposit, itoa(core.ListingDepositCap+1))
	})
	testing.SetRealm(testing.NewUserRealm(admin))
	op := core.ProposeOp(cross(cur), core.OpListingDeposit, "4077000") // storage_price x10
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), op)
	uassert.Equal(t, int64(4_077_000), core.ListingDeposit())
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"deposit":`+itoa(tokenDeposit)+`,`), "pinned at List")
	listed(cur, cid, "2", 10_000)
	uassert.True(t, strings.Contains(Listing(cid, "2"), `"deposit":4077000,`), "new listing pins the new value")

	aliceBefore := balance(alice)
	attachCoins(10_000 + tokenDeposit)
	testing.SetRealm(testing.NewUserRealm(carol))
	Buy(cross(cur), cid, "1", 10_000)
	testing.SetOriginSend(chain.Coins{})
	q := 10_000 - safe.BpsOf(10_000, core.FeeConfig().SecondaryBps) - 500 - safe.BpsOf(10_000, genFeeBps)
	uassert.Equal(t, aliceBefore+q+tokenDeposit, balance(alice), "seller gets the pinned deposit")
	testing.SetOriginSend(chain.Coins{{"ugnot", 10_000 + tokenDeposit}}) // no coins issued: aborts
	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.AbortsContains(t, cur, "deposit return 4077000", func() { Buy(cross(cur), cid, "2", 10_000) })
	testing.SetOriginSend(chain.Coins{})

	testing.SetRealm(testing.NewUserRealm(admin))
	op = core.ProposeOp(cross(cur), core.OpListingDeposit, itoa(tokenDeposit))
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), op)
}

func mustListingOf(t *testing.T, cid, tid string) string {
	j := ListingOf(cid, tid)
	i := strings.Index(j, `"id":"`)
	if i < 0 {
		t.Fatalf("no live listing for %s/%s: %s", cid, tid, j)
	}
	rest := j[i+6:]
	return rest[:strings.Index(rest, `"`)]
}
