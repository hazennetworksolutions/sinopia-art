package mint

import (
	"chain"
	"chain/runtime"
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// --- Create: fee, refund, validation -------------------------------------------

func TestCreatePaysFeeAndRefunds(cur realm, t *testing.T) {
	setup(cur)
	treasury := core.FeeConfig().Treasury
	tBefore, cBefore, mBefore := balance(treasury), balance(creator), balance(mintAddr)

	attachCoins(1500)
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := Create(cross(cur), "Fee Test", "FEE", "", genesisPath, "", 10, 0, "", "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))

	uassert.Equal(t, tBefore+createFee, balance(treasury))
	uassert.Equal(t, cBefore+500, balance(creator)) // refund of the excess
	uassert.Equal(t, mBefore, balance(mintAddr))    // I-3
	uassert.Equal(t, types.StateDraft.String(), core.Info(cid).State.String())
	uassert.Equal(t, creator, core.Info(cid).Creator)
	uassert.True(t, strings.Contains(core.Collection(cid), `"primaryPayees":"`+creator.String()+`:10000"`))

	testing.SetOriginSend(chain.Coins{{"ugnot", createFee - 1}})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "create fee is", func() {
		Create(cross(cur), "X", "X", "", genesisPath, "", 1, 0, "", "", "")
	})
	testing.SetOriginSend(chain.Coins{{"ugnot", createFee}})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "expected 999999", func() {
		Create(cross(cur), "X", "X", "", genesisPath, "", 1, 0, "", "", "999999")
	})
	testing.SetOriginSend(chain.Coins{{"foo", 5}})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "only ugnot", func() {
		Create(cross(cur), "X", "X", "", genesisPath, "", 1, 0, "", "", "")
	})
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
}

// --- phases ---------------------------------------------------------------------

func TestPhaseRulesAndFreeze(cur realm, t *testing.T) {
	cid := create(cur, 10)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() {
		AddPhase(cross(cur), cid, "public", "", h+5, h+10, 0, 0, 0, 0, 0)
	})
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "fixed-price phase has no steps", func() {
		AddPhase(cross(cur), cid, "public", "", h+5, h+10, 5, 5, 1, 1, 0)
	})
	uassert.AbortsContains(t, cur, "unknown term", func() {
		AddPhase(cross(cur), cid, "allow", "friends", h+5, h+10, 0, 0, 0, 0, 0)
	})
	uassert.AbortsContains(t, cur, "merkle root", func() {
		AddPhase(cross(cur), cid, "allow", "merkle:abc", h+5, h+10, 0, 0, 0, 0, 0)
	})

	AddPhase(cross(cur), cid, "allow", "users,validators", h+5, h+10, 0, 0, 0, 0, 1)
	uassert.AbortsContains(t, cur, "must not overlap", func() {
		AddPhase(cross(cur), cid, "public", "", h+10, h+20, 0, 0, 0, 0, 0)
	})
	AddPhase(cross(cur), cid, "public", "", h+11, h+20, 0, 0, 0, 0, 0)
	AddPhase(cross(cur), cid, "public", "", h+21, h+30, 0, 0, 0, 0, 0)
	uassert.AbortsContains(t, cur, "at most 3", func() {
		AddPhase(cross(cur), cid, "public", "", h+31, h+40, 0, 0, 0, 0, 0)
	})
	uassert.True(t, strings.HasPrefix(Phases(cid), `[{"kind":"allow","set":"users,validators"`))

	ClearPhases(cross(cur), cid)
	uassert.Equal(t, "[]", Phases(cid))
	uassert.AbortsContains(t, cur, "at least one phase", func() { launch(cur, cid) })

	AddPhase(cross(cur), cid, "public", "", h+5, h+10, 0, 0, 0, 0, 0)
	launch(cur, cid)
	info := core.Info(cid)
	uassert.Equal(t, types.StateScheduled.String(), info.State.String())
	uassert.Equal(t, h+5, info.StartHeight)
	uassert.Equal(t, h+10, info.EndHeight)

	// I-6: frozen after launch
	uassert.AbortsContains(t, cur, "frozen", func() {
		AddPhase(cross(cur), cid, "public", "", h+11, h+12, 0, 0, 0, 0, 0)
	})
	uassert.AbortsContains(t, cur, "frozen", func() { ClearPhases(cross(cur), cid) })
}

// --- money paths -----------------------------------------------------------------

// I-4: protocol + payees + refund == attached, to the unit.
func TestFixedPriceSettlement(cur realm, t *testing.T) {
	cid := fixedSale(cur, 20, 1000, 0)
	treasury := core.FeeConfig().Treasury
	bps := core.FeeConfig().PrimaryBps
	tBefore, cBefore, aBefore, gBefore := balance(treasury), balance(creator), balance(alice), balance(admin)

	uassert.Equal(t, "1-3", buy(cur, t, alice, cid, 3, 1000, 3500, ""))

	protocol := safe.BpsOf(3000, bps)
	engineFee := safe.BpsOf(3000, genFeeBps) // creator != genesis author
	uassert.Equal(t, tBefore+protocol, balance(treasury))
	uassert.Equal(t, cBefore+3000-protocol-engineFee, balance(creator))
	uassert.Equal(t, aBefore+500, balance(alice)) // refund
	uassert.Equal(t, gBefore+engineFee, balance(admin))
	uassert.Equal(t, int64(3), core.MintedBy(cid, alice))

	expectMintAbort(cur, t, "send 1000ugnot", bob, cid, 1, 1000, 999, "")
	expectMintAbort(cur, t, "count must be", bob, cid, 0, 1000, 0, "")
	expectMintAbort(cur, t, "count must be", bob, cid, core.MaxMintPerTx+1, 1000, 0, "")
}

func TestPrimarySplitAcrossPayees(cur realm, t *testing.T) {
	setup(cur)
	attachCoins(createFee)
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := Create(cross(cur), "Split", "SPL", "", genesisPath, "", 10, 0,
		creator.String()+":3333,"+bob.String()+":6667", "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+50, 1001, 1001, 0, 0, 0)
	launch(cur, cid)
	skip(5)

	bps := core.FeeConfig().PrimaryBps
	cBefore, bBefore := balance(creator), balance(bob)
	buy(cur, t, alice, cid, 1, 1001, 1001, "")
	rest := 1001 - safe.BpsOf(1001, bps) - safe.BpsOf(1001, genFeeBps)
	shares := safe.SplitByBps(rest, core.PrimaryPayees(cid))
	uassert.Equal(t, cBefore+shares[0], balance(creator))
	uassert.Equal(t, bBefore+shares[1], balance(bob))
	uassert.Equal(t, rest, shares[0]+shares[1])
}

func TestFreeMintPaysNothing(cur realm, t *testing.T) {
	cid := fixedSale(cur, 5, 0, 0)
	tBefore := balance(core.FeeConfig().Treasury)
	uassert.Equal(t, "1-1", buy(cur, t, alice, cid, 1, 0, 0, ""))
	uassert.Equal(t, tBefore, balance(core.FeeConfig().Treasury))
}

func TestDutchAuction(cur realm, t *testing.T) {
	cid := create(cur, 50)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	start := h + 5
	AddPhase(cross(cur), cid, "public", "", start, start+1000, 3000, 1000, 10, 500, 0)
	launch(cur, cid)

	uassert.Equal(t, int64(-1), Price(cid, start-1))
	uassert.Equal(t, int64(3000), Price(cid, start))
	uassert.Equal(t, int64(2500), Price(cid, start+10))
	uassert.Equal(t, int64(1000), Price(cid, start+999))

	skip(5 + 20) // step 2: 2000
	expectMintAbort(cur, t, "above maxUnitPrice", alice, cid, 1, 1999, 2000, "")
	aBefore := balance(alice)
	buy(cur, t, alice, cid, 2, 2000, 5000, "")
	uassert.Equal(t, aBefore+1000, balance(alice)) // paid 4000, refunded 1000
}

// I-9: the cap counts lifetime mints across phases.
func TestWalletCapIsLifetime(cur realm, t *testing.T) {
	cid := create(cur, 50)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+10, 0, 0, 0, 0, 2)
	AddPhase(cross(cur), cid, "public", "", h+11, h+20, 0, 0, 0, 0, 3)
	launch(cur, cid)
	skip(5)

	buy(cur, t, alice, cid, 2, 0, 0, "")
	expectMintAbort(cur, t, "wallet cap", alice, cid, 1, 0, 0, "")
	uassert.True(t, strings.Contains(Eligible(cid, alice, ""), `"eligible":false,"reason":"wallet cap reached","remainingCap":0`))

	skip(6)
	buy(cur, t, alice, cid, 1, 0, 0, "")
	expectMintAbort(cur, t, "wallet cap", alice, cid, 1, 0, 0, "")
	buy(cur, t, bob, cid, 3, 0, 0, "")
}

func TestOutsidePhasesNoMint(cur realm, t *testing.T) {
	cid := create(cur, 5)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+6, 0, 0, 0, 0, 0)
	launch(cur, cid)
	expectMintAbort(cur, t, "no sale phase", alice, cid, 1, 0, 0, "")
	skip(10)
	expectMintAbort(cur, t, "no sale phase", alice, cid, 1, 0, 0, "")
	uassert.True(t, strings.Contains(Eligible(cid, alice, ""), `"phase":-1`))
}

// Payment-taking functions refuse calls relayed by another realm.
func TestRealmCannotPay(cur realm, t *testing.T) {
	cid := fixedSale(cur, 5, 0, 0)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/proxy"))
	uassert.AbortsContains(t, cur, "directly from a wallet", func() { Mint(cross(cur), cid, 1, 0, "") })
}

// --- allowlists -----------------------------------------------------------------

func TestMerkleAllowlist(cur realm, t *testing.T) {
	cid := create(cur, 20)
	testing.SetRealm(testing.NewUserRealm(creator))
	la := safe.AllowlistLeaf(cid, alice)
	lb := safe.AllowlistLeaf(cid, bob)
	root := safe.MerkleParent(la, lb)
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "allow", "merkle:"+root+"|src:test|data:test", h+5, h+50, 0, 0, 0, 0, 0)
	launch(cur, cid)
	skip(5)

	buy(cur, t, alice, cid, 1, 0, 0, lb)
	buy(cur, t, bob, cid, 1, 0, 0, la)
	expectMintAbort(cur, t, "allowlist", carol, cid, 1, 0, 0, la)
	expectMintAbort(cur, t, "allowlist", alice, cid, 1, 0, 0, "")
	expectMintAbort(cur, t, "allowlist", alice, cid, 1, 0, 0, la) // wrong sibling

	uassert.True(t, strings.Contains(Eligible(cid, bob, la), `"eligible":true`))
	uassert.True(t, strings.Contains(Eligible(cid, carol, la), `"eligible":false`))
}

func TestHoldersAllowlist(cur realm, t *testing.T) {
	gate := fixedSale(cur, 5, 0, 0)
	buy(cur, t, alice, gate, 1, 0, 0, "")

	cid := create(cur, 5)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "allow", "holders:"+gate+",users", h+5, h+50, 0, 0, 0, 0, 0)
	launch(cur, cid)
	skip(5)
	buy(cur, t, alice, cid, 1, 0, 0, "")
	expectMintAbort(cur, t, "allowlist", bob, cid, 1, 0, 0, "") // no token, no registered name
}

// --- reserve rule and the full path to verified art (I-7) ------------------------

func TestReserveAndRevealedArt(cur realm, t *testing.T) {
	cid := create(cur, 10)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+50, 0, 0, 0, 0, 0)
	launch(cur, cid)

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() { Reserve(cross(cur), cid, 1) })
	// SA-M2: without the beacon (none configured here) there is no reserve;
	// the positive reserve path is core's TestReserveWaitsForBeacon and the
	// Onyx e2e run
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "needs a beacon launch", func() { Reserve(cross(cur), cid, 1) })

	skip(5)
	buy(cur, t, alice, cid, 10, 0, 0, "")
	uassert.Equal(t, types.StateClosed.String(), core.Info(cid).State.String())

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	uassert.Equal(t, types.StateFinal.String(), core.Info(cid).State.String())
	uassert.True(t, core.VerifyProvenance(cid))

	seed := core.TokenSeed(cid, "5")
	uri, err := core.TokenURI(cid, "5")
	uassert.NoError(t, err)
	uassert.Equal(t, "data:image/svg+xml;base64,"+base64.StdEncoding.EncodeToString([]byte(genSVG(seed))), uri)
	uassert.True(t, strings.Contains(core.TokenTraits(cid, "5"), `"trait_type":"Rarity"`))
}
