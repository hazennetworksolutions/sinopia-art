package market

// sinopia4 core API seen from the market (mainnet plan §3.2 row D): the
// "c/<cid>" collection key (K-1) must not create a second listing for one
// token, and an open-mode collection (I-17) trades like any other. Sorts
// before zz_invariants_test (which leaves a beacon configured).

import (
	"chain"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

// openDrop is a Final open-mode drop of n tokens owned by alice; royalty
// 500 bps to the creator.
func openDrop(cur realm, n int64) string {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.Create(cross(cur), "Open", "OPN", "", genesisPath, "", n, 500, "", "", "")
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.AddPhase(cross(cur), cid, "public", "", h+2, h+100, 0, 0, 0, 0, 0)
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.Launch(cross(cur), cid, "", 0, false, "", "open")
	skip(2)
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, n, 0, "")
	testing.SetRealm(testing.NewUserRealm(bob)) // anyone
	core.Finalize(cross(cur), cid)
	return cid
}

// K-1: both spellings of a collection reach one listing per token; the
// listing key, events and JSON carry the bare id.
func TestCore4_SubPathKeyOneListing(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)
	k := "c/" + cid
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), k, marketAddr, true)
	testing.SetRealm(testing.NewUserRealm(alice))
	id := List(cross(cur), k, "1", 5_000)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "already listed as #"+id, func() { List(cross(cur), cid, "1", 6_000) })
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"cid":"`+cid+`","tid":"1"`), Listing(cid, "1"))
	uassert.Equal(t, Listing(cid, "1"), Listing(k, "1"))
	uassert.Equal(t, ListingOf(cid, "1"), ListingOf(k, "1"))
	uassert.Equal(t, Quote(cid, "1"), Quote(k, "1"))
	uassert.Equal(t, ListingsByCollection(cid, 0, 0), ListingsByCollection(k, 0, 0))
	uassert.Equal(t, 1, strings.Count(ListingsByCollection(cid, 0, 0), `"id":`))
	uassert.Equal(t, int64(5_000), Floor(k))
	lid, price, ok := ActiveListing(k, "1")
	uassert.True(t, ok && lid == id && price == 5_000)
	uassert.Equal(t, "null", Listing("c/"+k, "1"))

	testing.SetRealm(testing.NewUserRealm(alice))
	UpdatePrice(cross(cur), k, "1", 4_000)
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"price":4000`))

	// buy through the sub-path: I-4 exact, deposit back to the seller
	sellerProceeds := 4_000 - safe.BpsOf(4_000, core.FeeConfig().SecondaryBps) - 200 - safe.BpsOf(4_000, genFeeBps)
	aB, bB, mB := balance(alice), balance(bob), balance(marketAddr)
	attachCoins(4_000 + tokenDeposit + 3)
	testing.SetRealm(testing.NewUserRealm(bob))
	Buy(cross(cur), k, "1", 4_000)
	testing.SetOriginSend(chain.Coins{})
	uassert.Equal(t, aB+sellerProceeds+tokenDeposit, balance(alice))
	uassert.Equal(t, bB+3, balance(bob))
	uassert.Equal(t, mB, balance(marketAddr))
	uassert.Equal(t, "null", Listing(cid, "1"))
	uassert.Equal(t, "[]", ListingsByCollection(cid, 0, 0))

	// a spelling core refuses never reaches a listing
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "invalid id", func() { List(cross(cur), "c/"+k, "2", 1_000) })
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, false)
}

// I-17: an open collection is Final after its sale and trades like any
// other (deposit return and royalty exact).
func TestCore4_OpenCollectionTrades(cur realm, t *testing.T) {
	cid := openDrop(cur, 2)
	uassert.Equal(t, core.BadgeOpen, core.Info(cid).Badge)
	uassert.False(t, core.FairLaunch(cid))
	listed(cur, cid, "2", 20_000)
	fees := core.FeeConfig()
	protocol := safe.BpsOf(20_000, fees.SecondaryBps)
	engineFee := safe.BpsOf(20_000, genFeeBps)
	seller := 20_000 - protocol - 1_000 - engineFee + tokenDeposit
	tB, cB, aB, gB := balance(fees.Treasury), balance(creator), balance(alice), balance(admin)
	attachCoins(20_000 + tokenDeposit)
	testing.SetRealm(testing.NewUserRealm(carol))
	Buy(cross(cur), cid, "2", 20_000)
	testing.SetOriginSend(chain.Coins{})
	uassert.Equal(t, tB+protocol, balance(fees.Treasury))
	uassert.Equal(t, cB+1_000, balance(creator)) // royalty 500 bps
	uassert.Equal(t, gB+engineFee, balance(admin))
	uassert.Equal(t, aB+seller, balance(alice))
	owner, _ := core.OwnerOf(cid, "2")
	uassert.Equal(t, carol, owner)
}
