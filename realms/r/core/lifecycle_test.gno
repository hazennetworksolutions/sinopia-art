package core

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

func TestCreateValidation(cur realm, t *testing.T) {
	setup(cur)
	good := spec(10, 500)

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/stranger"))
	uassert.AbortsContains(t, cur, "not an approved minter", func() {
		CreateCollection(cross(cur), tCreator, good)
	})

	cases := []struct {
		msg    string
		mutate func(s *types.CollectionSpec)
	}{
		{"name", func(s *types.CollectionSpec) { s.Name = "bad\nname" }},
		{"symbol", func(s *types.CollectionSpec) { s.Symbol = "TOO-LONG-SYMBOL" }},
		{"maxSupply", func(s *types.CollectionSpec) { s.MaxSupply = MaxSupplyCap + 1 }},
		{"royaltyBps", func(s *types.CollectionSpec) { s.RoyaltyBps = RoyaltyCapBps + 1 }},
		{"sum to 10000", func(s *types.CollectionSpec) { s.PrimaryPayees = tCreator.String() + ":9000" }},
		{"unknown engine", func(s *types.CollectionSpec) { s.EngineID = "gno.land/r/test/none" }},
		{"params rejected", func(s *types.CollectionSpec) { s.Params = "nope" }},
		{"description", func(s *types.CollectionSpec) { s.Description = "x\u202ey" }},
		// SA-L5: payees that are platform realms (coins would be stranded)
		{"platform realm", func(s *types.CollectionSpec) { s.PrimaryPayees = SelfAddress().String() + ":10000" }},
		{"minter realm", func(s *types.CollectionSpec) { s.PrimaryPayees = chain.PackageAddress(tMinter).String() + ":10000" }},
		{"platform realm", func(s *types.CollectionSpec) {
			s.RoyaltyPayees = chain.PackageAddress(strings.TrimSuffix(selfPath, "/core")+"/market/v1").String() + ":10000"
		}},
		{"platform realm", func(s *types.CollectionSpec) { s.RoyaltyPayees = royaltyAddress(itoa(collCount+1)).String() + ":10000" }},
		{"platform realm", func(s *types.CollectionSpec) { s.PrimaryPayees = chain.PackageAddress(tEngine).String() + ":10000" }},
	}
	for _, c := range cases {
		s := good
		c.mutate(&s)
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, c.msg, func() { CreateCollection(cross(cur), tCreator, s) })
	}
}

func TestDraftCannotMint(cur realm, t *testing.T) {
	cid := newCollection(cur, 5)
	uassert.Equal(t, types.StateDraft.String(), Info(cid).State.String())
	uassert.AbortsContains(t, cur, "not minting", func() { mintTo(cur, cid, tAlice, 1) })

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/stranger"))
	uassert.AbortsContains(t, cur, "bound minter", func() {
		MintTo(cross(cur), cid, tAlice, 1)
	})
}

func TestLaunchValidation(cur realm, t *testing.T) {
	cid := newCollection(cur, 5)
	h := runtime.ChainHeight()
	base := types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: true,
	}
	cases := []struct {
		msg    string
		mutate func(l *types.LaunchSpec)
	}{
		{"future", func(l *types.LaunchSpec) { l.StartHeight = h }},
		{"sale window", func(l *types.LaunchSpec) { l.EndHeight = l.StartHeight - 1 }},
		{"sale window", func(l *types.LaunchSpec) { l.EndHeight = l.StartHeight + MaxSaleBlocks + 1 }},
		{"revealWindow", func(l *types.LaunchSpec) { l.RevealWindow = RevealWindowMax + 1 }},
		{"hex", func(l *types.LaunchSpec) { l.CreatorCommit = "xyz" }},
		// SA-M2: nobody opts out of a configured beacon
		{"launch with useBeacon", func(l *types.LaunchSpec) { l.UseBeacon = false }},
	}
	for _, c := range cases {
		l := base
		c.mutate(&l)
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, c.msg, func() { Launch(cross(cur), cid, l) })
	}
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), cid, base)
	uassert.Equal(t, types.StateScheduled.String(), Info(cid).State.String())
	uassert.AbortsContains(t, cur, "only a draft", func() { Launch(cross(cur), cid, base) })
	// Commitments are bound to chain, collection and role (safe.Commit), so a
	// commitment copied to another collection can never be revealed there;
	// reuse rules are per collection (SA-L1, zz_audit_provenance_regress_test).
}

// The full creator-only path (only possible while no beacon is configured,
// SA-M2): no reserve, sale, lock, sell-out, reveal, Final — consistent but
// not a fair launch.
func TestLifecycleCreatorOnly(cur realm, t *testing.T) {
	setBeacon(cur, "")
	defer setBeacon(cur, tBeacon)
	cid := newCollection(cur, 11)
	launch(cur, cid, false)

	// SA-M2: no creator reserve without the beacon
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "needs a beacon launch", func() { ReserveTo(cross(cur), cid, tCreator, 1) })
	uassert.AbortsContains(t, cur, "not minting", func() { mintTo(cur, cid, tAlice, 1) })

	skip(10)
	uassert.Equal(t, types.StateMinting.String(), Info(cid).State.String())
	uassert.AbortsContains(t, cur, "count must be", func() { mintTo(cur, cid, tAlice, MaxMintPerTx+1) })
	f, l := mintTo(cur, cid, tAlice, 10)
	uassert.Equal(t, int64(1), f)
	uassert.Equal(t, int64(10), l)
	uassert.Equal(t, int64(10), MintedBy(cid, tAlice))
	uassert.AbortsContains(t, cur, "only 1 tokens left", func() { mintTo(cur, cid, tBob, 2) })

	// I-11: locked before Final (throwaway token 2; see fixture caveat)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "locked until", func() { TransferFrom(cross(cur), cid, tAlice, tBob, "2") })

	// pre-reveal reads are neutral and leak nothing
	uri, err := TokenURI(cid, "3")
	uassert.NoError(t, err)
	uassert.True(t, strings.HasPrefix(uri, "data:image/svg+xml;base64,"))
	uassert.Equal(t, `[{"trait_type":"Status","value":"Unrevealed"}]`, TokenTraits(cid, "3"))
	uassert.Equal(t, "", TokenSeed(cid, "3"))

	// no secret before Closed
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "after the sale closed", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})

	// sell-out closes immediately
	mintTo(cur, cid, tBob, 1)
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())
	uassert.AbortsContains(t, cur, "not minting", func() { mintTo(cur, cid, tBob, 1) })

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "does not match", func() {
		RevealCreatorSecret(cross(cur), cid, strings.Repeat("x", 40))
	})
	uassert.AbortsContains(t, cur, "secret must be", func() {
		RevealCreatorSecret(cross(cur), cid, "short")
	})
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))

	info := Info(cid)
	uassert.Equal(t, types.StateFinal.String(), info.State.String())
	uassert.Equal(t, BadgeCreatorOnly, info.Badge)
	uassert.True(t, VerifyProvenance(cid))
	uassert.False(t, FairLaunch(cid), "SA-M2: creator-only is never a fair launch")
	uassert.True(t, strings.Contains(Provenance(cid), `"fair":false`))
	uassert.AbortsContains(t, cur, "only a closed collection", func() { Finalize(cross(cur), cid) })

	// I-7: art and traits come from the final seed
	seed := TokenSeed(cid, "3")
	uassert.Equal(t, safe.Seed(cid, "3", saltOf(cid)), seed)
	uassert.Equal(t, `[{"trait_type":"Head","value":"`+seed[:8]+`"}]`, TokenTraits(cid, "3"))
	uri, _ = TokenURI(cid, "3")
	uassert.Equal(t, dataURI(`<svg xmlns="http://www.w3.org/2000/svg"><desc>`+seed+`|3</desc></svg>`), uri)

	// unlocked: transfers move tokens and bump the move counter (H-2)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tBob, "3")
	owner, _ := OwnerOf(cid, "3")
	uassert.Equal(t, tBob, owner)
	uassert.Equal(t, int64(1), TokenMoves(cid, "3"))

	// burn is owner-only and never reopens supply (I-5)
	uassert.AbortsContains(t, cur, "only the owner", func() { Burn(cross(cur), cid, "3") })
	Burn(cross(cur), cid, "4")
	uassert.Equal(t, int64(11), MintedTotal(cid))
	_, err = OwnerOf(cid, "4")
	uassert.Error(t, err)
}

// saltOf reads the stored salt for assertions.
func saltOf(cid string) string { return mustCollection(cid).prov.salt }

func TestRevealOrderWithBeacon(cur realm, t *testing.T) {
	cid := newCollection(cur, 2)
	launch(cur, cid, true)
	skip(10)
	uassert.AbortsContains(t, cur, "waiting for the beacon", func() { mintTo(cur, cid, tAlice, 1) })

	beaconSecret := strings.Repeat("b", 40) + cid
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "only the configured beacon", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecret))
	})
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecret))
	uassert.AbortsContains(t, cur, "already committed", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecret+"x"))
	})

	mintTo(cur, cid, tAlice, 2) // sold out -> Closed

	// the beacon waits for the creator until the grace period
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "after the creator", func() {
		RevealBeaconSecret(cross(cur), cid, beaconSecret)
	})

	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String()) // still needs the beacon

	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecret)
	uassert.Equal(t, types.StateFinal.String(), Info(cid).State.String())
	uassert.Equal(t, BadgeBoth, Info(cid).Badge)
	uassert.True(t, VerifyProvenance(cid))
}

// Onyx collection 1: a reserve before the beacon commitment bricked the
// sale (BeaconCommit refuses once a token exists, MintTo waits for it, and
// AbortLaunch refuses once a token exists). The reserve now waits.
func TestReserveWaitsForBeacon(cur realm, t *testing.T) {
	cid := newCollection(cur, 20)
	launch(cur, cid, true)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "waiting for the beacon", func() { ReserveTo(cross(cur), cid, tCreator, 1) })
	uassert.Equal(t, int64(0), MintedTotal(cid))

	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, strings.Repeat("r", 40)+cid))
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	f, l := ReserveTo(cross(cur), cid, tCreator, 2)
	uassert.Equal(t, int64(1), f)
	uassert.Equal(t, int64(2), l)
	// at most 10% of supply (2 of 20), not counted as a wallet mint
	uassert.AbortsContains(t, cur, "exceed", func() { ReserveTo(cross(cur), cid, tCreator, 1) })
	uassert.Equal(t, int64(0), MintedBy(cid, tCreator))
}

func TestBeaconMayRevealFirstInGrace(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launch(cur, cid, true)
	beaconSecret := strings.Repeat("g", 40) + cid
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecret))
	skip(10)
	mintTo(cur, cid, tAlice, 1)

	skip(RevealWindowMin - BeaconGraceBlocks + 1)
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecret)
	// SA-M1: the creator stayed silent, so the beacon's reveal fixes the map
	uassert.Equal(t, types.StateFinal.String(), Info(cid).State.String())
	uassert.Equal(t, BadgeBeaconOnly, Info(cid).Badge)
	uassert.True(t, VerifyProvenance(cid))
	uassert.True(t, FairLaunch(cid))
}

// RA M-6: a lost secret no longer locks a collection forever.
func TestFallbackAfterDeadline(cur realm, t *testing.T) {
	cid := newCollection(cur, 5)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 2)
	skip(101) // past endHeight: closed by time

	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "reveal window is open", func() { Finalize(cross(cur), cid) })

	skip(RevealWindowMin + 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "reveal window closed", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeFallback, Info(cid).Badge)
	uassert.True(t, VerifyProvenance(cid))
	uassert.False(t, FairLaunch(cid))
	uassert.True(t, TokenSeed(cid, "1") != "")
}

func TestAbortLaunch(cur realm, t *testing.T) {
	cid := newCollection(cur, 3)
	launch(cur, cid, true)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), cid)
	uassert.Equal(t, types.StateDraft.String(), Info(cid).State.String())

	// nothing was revealed, so the same (still secret) commitments work again
	// — the beacon's deterministic one included (SA-L1)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "can no longer be aborted", func() { AbortLaunch(cross(cur), cid) })
}

func TestDistributeRoyalties(cur realm, t *testing.T) {
	cid := finalCollection(cur, 1)
	recv, amt, err := Royalty(cid).RoyaltyInfo("1", 10_000)
	uassert.NoError(t, err)
	uassert.Equal(t, RoyaltyAddress(cid), recv)
	uassert.Equal(t, int64(500), amt)

	bk := banker.NewReadonlyBanker()
	creatorBefore := bk.GetCoin(tCreator, "ugnot")
	bobBefore := bk.GetCoin(tBob, "ugnot")
	testing.IssueCoins(RoyaltyAddress(cid), chain.Coins{{"ugnot", 1001}})

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.Equal(t, int64(1001), DistributeRoyalties(cross(cur), cid))
	uassert.Equal(t, creatorBefore+701, bk.GetCoin(tCreator, "ugnot")) // 7000 bps + rounding remainder
	uassert.Equal(t, bobBefore+300, bk.GetCoin(tBob, "ugnot"))
	uassert.Equal(t, int64(0), bk.GetCoin(RoyaltyAddress(cid), "ugnot"))
	uassert.Equal(t, int64(0), DistributeRoyalties(cross(cur), cid))
}

func TestCreatorHandoverAndPayees(cur realm, t *testing.T) {
	cid := finalCollection(cur, 1)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() {
		TransferCreator(cross(cur), cid, tAlice)
	})
	testing.SetRealm(testing.NewUserRealm(tCreator))
	TransferCreator(cross(cur), cid, tAlice)
	uassert.Equal(t, tCreator, Info(cid).Creator) // two-step
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "no pending creator", func() { AcceptCreator(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tAlice))
	AcceptCreator(cross(cur), cid)
	uassert.Equal(t, tAlice, Info(cid).Creator)
	uassert.True(t, strings.Contains(CollectionsByCreator(tAlice, 0, 10), `"cid":"`+cid+`"`))

	// SA-L5: no platform realm as payee
	uassert.AbortsContains(t, cur, "platform realm", func() {
		SetPayees(cross(cur), cid, RoyaltyAddress(cid).String()+":10000")
	})
	// SA-I4: royalties earned so far go to the old split first
	testing.IssueCoins(RoyaltyAddress(cid), chain.Coins{{"ugnot", 1000}})
	bobBefore := banker.NewReadonlyBanker().GetCoin(tBob, "ugnot")
	testing.SetRealm(testing.NewUserRealm(tAlice))
	SetPayees(cross(cur), cid, tAlice.String()+":10000")
	uassert.True(t, strings.Contains(Collection(cid), `"royaltyPayees":"`+tAlice.String()+`:10000"`))
	uassert.Equal(t, bobBefore+300, banker.NewReadonlyBanker().GetCoin(tBob, "ugnot"))
	uassert.Equal(t, int64(0), banker.NewReadonlyBanker().GetCoin(RoyaltyAddress(cid), "ugnot"))
}

// RA L-1: coins sent to a function that takes none are refused.
func TestNoDepositGuard(cur realm, t *testing.T) {
	cid := finalCollection(cur, 1)
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "does not accept coins", func() {
		Approve(cross(cur), cid, tBob, "1")
	})
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(tAlice))
	Approve(cross(cur), cid, tBob, "1")
}

func TestReadsArePaginatedJSON(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	j := Collection(cid)
	uassert.True(t, strings.HasPrefix(j, `{"cid":"`+cid+`","name":"Test"`))
	uassert.True(t, strings.HasPrefix(Collections(0, 1000), "["))
	uassert.Equal(t, `[]`, Collections(1_000_000, 10))
	uassert.True(t, strings.Contains(Fees(), `"protocolFeeCapBps":500`))
	uassert.PanicsContains(t, cur, "unknown collection", func() { Collection("999999") })
	uassert.PanicsContains(t, cur, "invalid id", func() { Collection("01") })
}
