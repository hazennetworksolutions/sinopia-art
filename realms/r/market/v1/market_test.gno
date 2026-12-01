package market

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

func TestListRequiresFinalOwnerAndApproval(cur realm, t *testing.T) {
	locked := scheduledDrop(cur, 1)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "locked until it is final", func() { List(cross(cur), locked, "1", 100) })

	cid := finalDrop(cur, 2)
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "only the token owner", func() { List(cross(cur), cid, "1", 100) })
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "approve the market", func() { List(cross(cur), cid, "1", 100) })
	uassert.AbortsContains(t, cur, "price must be", func() { List(cross(cur), cid, "1", 0) })

	id := listed(cur, cid, "1", 100)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "already listed", func() { List(cross(cur), cid, "1", 200) })
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"price":100,"deposit":`+itoa(tokenDeposit)+`,"moves":0`))
	uassert.True(t, strings.Contains(ListingOf(cid, "1"), `"id":"`+id+`"`))
	uassert.Equal(t, "null", ListingOf(cid, "2"))
	uassert.Equal(t, "null", Listing(cid, "2"))
}

// I-3 + I-4: every attached unit leaves the market, split exactly: protocol
// fee, royalty, engine-author fee, seller (+ deposit return), refund.
func TestBuySettlement(cur realm, t *testing.T) {
	cid := finalDrop(cur, 1)
	listed(cur, cid, "1", 10_000)
	fees := core.FeeConfig()
	author := admin
	tBefore, cBefore, aBefore, bBefore, gBefore, mBefore := balance(fees.Treasury), balance(creator), balance(alice),
		balance(bob), balance(author), balance(marketAddr)

	protocol := safe.BpsOf(10_000, fees.SecondaryBps)
	royalty := int64(500)                      // 500 bps, receiver = roy sub-treasury, then pushed to the creator
	engineFee := safe.BpsOf(10_000, genFeeBps) // creator != genesis author
	seller := 10_000 - protocol - royalty - engineFee + tokenDeposit
	q := Quote(cid, "1")
	uassert.True(t, strings.Contains(q, `"price":10000,"deposit":`+itoa(tokenDeposit)+`,"total":`+itoa(10_000+tokenDeposit)+
		`,"protocolFee":`+itoa(protocol)+`,"royalty":500`), q)
	uassert.True(t, strings.Contains(q, `"engineFee":100,"engineAuthor":"`+author.String()+`","sellerProceeds":`+itoa(seller)+`}`), q)

	paid := int64(10_000 + tokenDeposit + 2_000)
	attachCoins(paid)
	testing.SetRealm(testing.NewUserRealm(bob))
	Buy(cross(cur), cid, "1", 10_000)

	uassert.Equal(t, tBefore+protocol, balance(fees.Treasury))
	uassert.Equal(t, cBefore+royalty, balance(creator))
	uassert.Equal(t, gBefore+engineFee, balance(author))
	uassert.Equal(t, aBefore+seller, balance(alice))
	uassert.Equal(t, bBefore+2_000, balance(bob)) // refund of the excess (the deposit return went to alice)
	uassert.Equal(t, mBefore, balance(marketAddr))
	uassert.Equal(t, int64(0), balance(core.RoyaltyAddress(cid)))
	// I-4: fees + seller + refund == attached
	uassert.Equal(t, paid, protocol+royalty+engineFee+seller+2_000)

	owner, _ := core.OwnerOf(cid, "1")
	uassert.Equal(t, bob, owner)
	uassert.Equal(t, int64(1), core.TokenMoves(cid, "1"))
	uassert.Equal(t, "null", Listing(cid, "1"))
	uassert.PanicsContains(t, cur, "not listed", func() { mustListing(cid, "1") })
}

// Listing-deposit fairness: both approval paths return the same deposit
// (the listing's own storage), and the buyer must attach price + deposit.
func TestDepositReturnIsTheListingStorage(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, true)
	testing.SetRealm(testing.NewUserRealm(alice))
	List(cross(cur), cid, "2", 5_000)
	uassert.True(t, strings.Contains(Listing(cid, "2"), `"deposit":`+itoa(tokenDeposit)+`,`))
	uassert.Equal(t, tokenDeposit, core.ListingDeposit())
	uassert.Equal(t, tokenDeposit, int64(ListingBytes*100)) // storage_price 100 ugnot/B (Onyx, gnoland-1)

	testing.SetOriginSend(chain.Coins{{"ugnot", 5_000 + tokenDeposit - 1}}) // no coins issued: aborts
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "deposit return", func() { Buy(cross(cur), cid, "2", 5_000) })

	aBefore := balance(alice)
	attachCoins(5_000 + tokenDeposit)
	testing.SetRealm(testing.NewUserRealm(bob))
	Buy(cross(cur), cid, "2", 5_000)
	testing.SetOriginSend(chain.Coins{})
	proceeds := 5_000 - safe.BpsOf(5_000, core.FeeConfig().SecondaryBps) - 250 - safe.BpsOf(5_000, genFeeBps)
	uassert.Equal(t, aBefore+proceeds+tokenDeposit, balance(alice))
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), cid, marketAddr, false)
}

func TestBuyGuards(cur realm, t *testing.T) {
	cid := finalDrop(cur, 1)
	listed(cur, cid, "1", 1_000)
	total := int64(1_000 + tokenDeposit)

	testing.SetOriginSend(chain.Coins{{"ugnot", total}})
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "expected 900", func() { Buy(cross(cur), cid, "1", 900) }) // RA M-10
	testing.SetOriginSend(chain.Coins{{"ugnot", total - 1}})
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "send "+itoa(total)+"ugnot", func() { Buy(cross(cur), cid, "1", 1_000) })
	testing.SetOriginSend(chain.Coins{{"ugnot", total}})
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "own listing", func() { Buy(cross(cur), cid, "1", 1_000) })
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/proxy"))
	uassert.AbortsContains(t, cur, "directly from a wallet", func() { Buy(cross(cur), cid, "1", 1_000) })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "not listed", func() { Buy(cross(cur), cid, "2", 1_000) })
}

// RA H-2 regression: a listing dies with any transfer and never revives.
func TestStaleListing(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)

	// 1) the token leaves and comes back: the old listing stays dead
	listed(cur, cid, "1", 100)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.TransferFrom(cross(cur), cid, alice, bob, "1")
	testing.SetRealm(testing.NewUserRealm(bob))
	core.TransferFrom(cross(cur), cid, bob, alice, "1")
	owner, _ := core.OwnerOf(cid, "1")
	uassert.Equal(t, alice, owner)
	testing.SetOriginSend(chain.Coins{{"ugnot", 100 + tokenDeposit}})
	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.AbortsContains(t, cur, "stale", func() { Buy(cross(cur), cid, "1", 100) })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(carol))
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"live":false`))
	CancelStale(cross(cur), cid, "1")
	uassert.Equal(t, "null", Listing(cid, "1"))

	// 2) a stale listing never blocks the new owner
	listed(cur, cid, "2", 100)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.TransferFrom(cross(cur), cid, alice, bob, "2")
	testing.SetRealm(testing.NewUserRealm(bob))
	core.Approve(cross(cur), cid, marketAddr, "2")
	fresh := List(cross(cur), cid, "2", 500)
	uassert.True(t, strings.Contains(ListingOf(cid, "2"), `"id":"`+fresh+`","cid":"`+cid+`","tid":"2","seller":"`+bob.String()+`"`))

	// 3) a revoked approval makes a listing stale too
	testing.SetRealm(testing.NewUserRealm(bob))
	core.Approve(cross(cur), cid, address(""), "2")
	uassert.Equal(t, "null", ListingOf(cid, "2"))
	testing.SetRealm(testing.NewUserRealm(carol))
	CancelStale(cross(cur), cid, "2")
	uassert.Equal(t, "null", Listing(cid, "2"))
}

func TestCancelAndUpdate(cur realm, t *testing.T) {
	cid := finalDrop(cur, 1)
	listed(cur, cid, "1", 100)

	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "only the seller", func() { UpdatePrice(cross(cur), cid, "1", 50) })
	uassert.AbortsContains(t, cur, "only the seller", func() { Cancel(cross(cur), cid, "1") })
	uassert.AbortsContains(t, cur, "still valid", func() { CancelStale(cross(cur), cid, "1") })

	testing.SetRealm(testing.NewUserRealm(alice))
	UpdatePrice(cross(cur), cid, "1", 50)
	uassert.True(t, strings.Contains(Listing(cid, "1"), `"price":50`))
	uassert.Equal(t, int64(50), Floor(cid))
	uassert.Equal(t, 1, strings.Count(ListingsByCollection(cid, 0, 10), `"tid"`), "the old price key is gone")
	Cancel(cross(cur), cid, "1")
	uassert.Equal(t, "null", ListingOf(cid, "1"))
	uassert.Equal(t, int64(-1), Floor(cid))
	uassert.Equal(t, `[]`, ListingsByCollection(cid, 0, 10))
}

// I-2: pausing trade stops List and Buy, never Cancel.
func TestPauseTradeKeepsExits(cur realm, t *testing.T) {
	cid := finalDrop(cur, 2)
	listed(cur, cid, "1", 100)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), cid, marketAddr, "2")

	testing.SetRealm(testing.NewUserRealm(admin))
	core.Pause(cross(cur), "trade")

	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "paused: trade", func() { List(cross(cur), cid, "2", 100) })
	testing.SetOriginSend(chain.Coins{{"ugnot", 100 + tokenDeposit}})
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "paused: trade", func() { Buy(cross(cur), cid, "1", 100) })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	UpdatePrice(cross(cur), cid, "1", 90)
	Cancel(cross(cur), cid, "1")

	testing.SetRealm(testing.NewUserRealm(admin))
	core.Unpause(cross(cur), "trade")
}

func TestFloorAndIndexes(cur realm, t *testing.T) {
	cid := finalDrop(cur, 3)
	listed(cur, cid, "1", 300)
	listed(cur, cid, "2", 100)
	listed(cur, cid, "3", 200)

	uassert.Equal(t, int64(100), Floor(cid))
	byPrice := ListingsByCollection(cid, 0, 10)
	i1 := strings.Index(byPrice, `"tid":"2"`)
	i2 := strings.Index(byPrice, `"tid":"3"`)
	i3 := strings.Index(byPrice, `"tid":"1"`)
	uassert.True(t, i1 >= 0 && i1 < i2 && i2 < i3, byPrice)
	uassert.Equal(t, 2, strings.Count(ListingsByCollection(cid, 1, 10), `"tid"`))
	// the cheapest listing goes stale: the floor skips it
	testing.SetRealm(testing.NewUserRealm(alice))
	core.TransferFrom(cross(cur), cid, alice, bob, "2")
	uassert.Equal(t, int64(200), Floor(cid))
}

// The packed listing (M1) round-trips every field.
func TestListingEncoding(cur realm, t *testing.T) {
	l := &listing{
		cid: "12", tid: "345", id: 99, seller: alice, price: 1_000_000_000_000_000, moves: 7, height: 123456,
		feeBps: 250, engBps: 100, deposit: tokenDeposit, viaToken: true, viaAll: true, tokenNonce: 3, operatorNonce: 4,
	}
	got := decode("12", "345", encode(l))
	uassert.Equal(t, encode(l), encode(got))
	uassert.Equal(t, alice, got.seller)
	uassert.True(t, got.viaToken && got.viaAll)
	l.viaAll = false
	uassert.False(t, decode("12", "345", encode(l)).viaAll)
	uassert.PanicsContains(t, cur, "corrupt listing", func() { decode("1", "1", "1,2,3") })
}
