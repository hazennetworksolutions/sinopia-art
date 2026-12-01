package mint

// sinopia4 core API through this minter (mainnet plan §3.2 row D): open
// mode (I-17), the engine's launch gate (T14 / I-16) and the "c/<cid>"
// collection key (K-1). Runs after zz_engine_fee_test: core is past
// bootstrap and has no beacon, so reveal launches go without useBeacon.

import (
	"chain"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// expectLaunchAbort calls Launch as the creator and expects core's refusal.
func expectLaunchAbort(cur realm, t *testing.T, msg, cid, commit string, window int64, useBeacon bool, source, mode string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, msg, func() { Launch(cross(cur), cid, commit, window, useBeacon, source, mode) })
}

// Open mode end to end through mint/v1: core's refusals reach the caller
// unchanged, no reserve, no secrets, anyone finalizes after the sell-out,
// badge "open", never a fair launch, payments exact (I-4).
func TestV4_OpenModeThroughMint(cur realm, t *testing.T) {
	cid := create(cur, 3)
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+40, 1000, 1000, 0, 0, 0)
	commit := safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid))

	expectLaunchAbort(cur, t, "no creatorCommit", cid, commit, 0, false, "", types.ModeOpen)
	expectLaunchAbort(cur, t, "no creatorCommit, useBeacon", cid, "", 0, true, "", types.ModeOpen)
	expectLaunchAbort(cur, t, "useBeacon or beaconSource", cid, "", 0, false, "committed", types.ModeOpen)
	expectLaunchAbort(cur, t, "revealWindow 0", cid, "", core.RevealWindowMin, false, "", types.ModeOpen)
	expectLaunchAbort(cur, t, "mode must be", cid, "", 0, false, "", "edition")
	expectLaunchAbort(cur, t, "mode must be", cid, commit, core.RevealWindowMin, false, "", "OPEN")
	uassert.Equal(t, types.StateDraft.String(), core.Info(cid).State.String())

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	Launch(cross(cur), cid, "", 0, false, "", types.ModeOpen)
	info := core.Info(cid)
	uassert.Equal(t, types.ModeOpen, info.Mode)
	uassert.Equal(t, types.StateScheduled.String(), info.State.String())
	uassert.True(t, strings.Contains(core.Collection(cid), `"mode":"open"`), core.Collection(cid))

	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "an open collection has no creator reserve", func() { Reserve(cross(cur), cid, 1) })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "frozen", func() { ClearPhases(cross(cur), cid) })

	skip(5)
	tB, aB, cB, bB := balance(treasury), balance(admin), balance(creator), balance(bob)
	uassert.Equal(t, "1-3", buy(cur, t, bob, cid, 3, 1000, 3000+11, ""))
	protocol, engineFee := safe.BpsOf(3000, core.PrimaryFeeBps(cid)), safe.BpsOf(3000, genFeeBps)
	uassert.Equal(t, tB+protocol, balance(treasury))
	uassert.Equal(t, aB+engineFee, balance(admin))
	uassert.Equal(t, cB+3000-protocol-engineFee, balance(creator))
	uassert.Equal(t, bB+11, balance(bob))
	uassert.Equal(t, types.StateClosed.String(), core.Info(cid).State.String())

	// no secrets to reveal; anyone finalizes once Closed with mints
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "an open collection has no secrets", func() {
		core.RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(carol))
	core.Finalize(cross(cur), cid)
	info = core.Info(cid)
	uassert.Equal(t, types.StateFinal.String(), info.State.String())
	uassert.Equal(t, core.BadgeOpen, info.Badge)
	uassert.False(t, core.FairLaunch(cid), "I-17: never a fair launch")
	uassert.True(t, core.VerifyProvenance(cid))
	uassert.Equal(t, info.Salt, core.Salt(cid))
	uassert.Equal(t, 64, len(core.Salt(cid)))
	uri, err := core.TokenURI(cid, "2")
	uassert.NoError(t, err)
	uassert.Equal(t, "data:image/svg+xml;base64,", uri[:26])
}

// T14 / I-16: the engine's CheckLaunch gate aborts mint.Launch in both
// modes; the collection stays a Draft and can be fixed or abandoned.
func TestV4_EngineLaunchGate(cur realm, t *testing.T) {
	setup(cur)
	attachCoins(createFee)
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := Create(cross(cur), "Gated", "GAT", "", genesisPath, "gate", 5, 0, "", "", "")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	AddPhase(cross(cur), cid, "public", "", h+5, h+40, 0, 0, 0, 0, 0)
	commit := safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid))
	expectLaunchAbort(cur, t, "launch refused by engine: store not bound", cid, commit, core.RevealWindowMin, false, "", "")
	expectLaunchAbort(cur, t, "launch refused by engine: store not bound", cid, "", 0, false, "", types.ModeOpen)
	uassert.Equal(t, types.StateDraft.String(), core.Info(cid).State.String())

	// params the engine refuses never reach a Draft
	testing.SetOriginSend(chain.Coins{{"ugnot", createFee}}) // no coins issued: the call aborts
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "bad params", func() {
		Create(cross(cur), "Bad", "BAD", "", genesisPath, "nope", 5, 0, "", "", "")
	})
	testing.SetOriginSend(chain.Coins{})
}

// K-1: every cid argument also takes the token sub-path "c/<cid>"; this
// minter keys everything by the bare id, so both spellings reach the same
// sale, phases, merkle leaves and caps. Other spellings are refused.
func TestV4_TokenSubPathKey(cur realm, t *testing.T) {
	cid := create(cur, 6)
	k := "c/" + cid
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	h := runtime.ChainHeight()
	root := safe.MerkleParent(safe.AllowlistLeaf(cid, alice), safe.AllowlistLeaf(cid, bob))
	AddPhase(cross(cur), k, "allow", "merkle:"+root, h+5, h+20, 0, 0, 0, 0, 2)
	uassert.Equal(t, Phases(cid), Phases(k))
	testing.SetRealm(testing.NewUserRealm(creator))
	Launch(cross(cur), k, safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)), core.RevealWindowMin, false, "", "")
	uassert.Equal(t, types.StateScheduled.String(), core.Info(cid).State.String())
	skip(5)

	uassert.Equal(t, Price(cid, runtime.ChainHeight()), Price(k, runtime.ChainHeight()))
	uassert.Equal(t, Eligible(cid, alice, safe.AllowlistLeaf(cid, bob)), Eligible(k, alice, safe.AllowlistLeaf(cid, bob)))
	uassert.Equal(t, Quote(cid, 2, runtime.ChainHeight()), Quote(k, 2, runtime.ChainHeight()))
	uassert.Equal(t, "1-1", buy(cur, t, alice, k, 1, 0, 0, safe.AllowlistLeaf(cid, bob)))
	uassert.Equal(t, "2-2", buy(cur, t, alice, cid, 1, 0, 0, safe.AllowlistLeaf(cid, bob)))
	expectMintAbort(cur, t, "wallet cap", alice, k, 1, 0, 0, safe.AllowlistLeaf(cid, bob)) // one cap for both spellings
	uassert.Equal(t, int64(2), core.MintedBy(cid, alice))

	expectMintAbort(cur, t, "was not created by this minter", bob, "c/"+k, 1, 0, 0, safe.AllowlistLeaf(cid, alice))
	expectMintAbort(cur, t, "was not created by this minter", bob, "0"+cid, 1, 0, 0, safe.AllowlistLeaf(cid, alice))
	uassert.True(t, strings.HasPrefix(Render(k), "# Sale of collection "+cid+"\n"), Render(k))
}
