package market

// Core-final round (I-20) seen from the market: a non-transferable
// (soulbound) collection, created through mint/v1 CreateSoulbound as an
// open badge drop, is never listed, whatever approvals exist; its tokens
// stay with their first owner. Sorts before zz_invariants_test.

import (
	"chain"
	"chain/runtime"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

func TestCoreFinal_SoulboundIsNeverListed(cur realm, t *testing.T) {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "royaltyBps must be 0", func() {
		mint.CreateSoulbound(cross(cur), "Badge", "BDG", "", genesisPath, "", 3, 500, "", "", "")
	})
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.CreateSoulbound(cross(cur), "Badge", "BDG", "", genesisPath, "", 3, 0, "", "", "")
	uassert.True(t, core.Info(cid).Soulbound)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.AddPhase(cross(cur), cid, "public", "", h+2, h+100, 0, 0, 0, 0, 0)
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.Launch(cross(cur), cid, "", 0, false, "", "open")
	skip(2)
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, 3, 0, "")
	testing.SetRealm(testing.NewUserRealm(bob))
	core.Finalize(cross(cur), cid)

	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "non-transferable", func() { core.SetApprovalForAll(cross(cur), cid, marketAddr, true) })
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "non-transferable", func() { core.Approve(cross(cur), cid, marketAddr, "1") })
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "non-transferable collection cannot be listed", func() { List(cross(cur), cid, "1", 5_000) })
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "non-transferable collection cannot be listed", func() { List(cross(cur), "c/"+cid, "2", 5_000) })
	uassert.Equal(t, "[]", ListingsByCollection(cid, 0, 0))
	uassert.Equal(t, int64(-1), Floor(cid)) // no live listing
	o, _ := core.OwnerOf(cid, "1")
	uassert.Equal(t, alice, o)
	uassert.Equal(t, alice, core.FirstOwner(cid, "1"))
	// the owner may still burn a badge after Final
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Burn(cross(cur), cid, "3")
	_, err := core.OwnerOf(cid, "3")
	uassert.Error(t, err)
}
