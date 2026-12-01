package core

// Packed per-token state (P1+P3), MintedBy from the balance (P2) and the
// engine-author fee. Runs after the other core tests (file order).

import (
	"strings"
	"testing"

	"gno.land/p/nt/grc721/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

var tCarol = testutils.TestAddress("carol")

// The packed entries reproduce the old records exactly: mint height per
// batch (also across a bucket boundary, tid 128/129), moves and last-move
// height per transfer (H-2), the per-token approval nonce (SA-L3), and 0
// for ids that were never minted.
func TestPackedTokenState(cur realm, t *testing.T) {
	cid := newCollection(cur, 300)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	h1 := height()
	mintTo(cur, cid, tAlice, 10) // 1..10
	for i := 0; i < 11; i++ {
		skip(1)
		mintTo(cur, cid, tAlice, 10) // .. 120
	}
	skip(1)
	mintTo(cur, cid, tAlice, 5) // 121..125
	skip(1)
	hb := height()
	mintTo(cur, cid, tBob, 10) // 126..135: spans buckets 0 and 1
	c := mustCollection(cid)
	uassert.Equal(t, 2, c.st.pack.Size())
	uassert.Equal(t, packSlots*packEntry, len(c.st.pack.Get(packKey(128)).(string)))
	uassert.Equal(t, 7*packEntry, len(c.st.pack.Get(packKey(129)).(string)))
	// first owners (I-20): 13 alice batches are one run, bob's batch a second
	// run in bucket 0 and the first record of bucket 1
	uassert.Equal(t, 2*ownerRec, len(c.st.owners.Get(packKey(1)).(string)))
	uassert.Equal(t, 1*ownerRec, len(c.st.owners.Get(packKey(129)).(string)))
	uassert.Equal(t, h1, c.st.mintHeight(1))
	uassert.Equal(t, h1, c.st.mintHeight(10))
	uassert.Equal(t, h1+1, c.st.mintHeight(11))
	for _, tid := range []int64{126, 128, 129, 135} {
		uassert.Equal(t, hb, c.st.mintHeight(tid))
	}
	uassert.Equal(t, int64(0), c.st.mintHeight(136))
	uassert.Equal(t, int64(0), c.st.field(0, fieldMoves))
	uassert.Equal(t, `{"mintHeight":`+itoa(hb)+`,"lastMoveHeight":`+itoa(hb)+`,"moves":0,"firstOwner":"`+tBob.String()+`"}`, TokenState(cid, "129"))
	uassert.Equal(t, MintedTotal(cid), int64(135))
	uassert.Equal(t, int64(125), MintedBy(cid, tAlice))
	uassert.Equal(t, int64(10), MintedBy(cid, tBob))

	// appends are in tid order only
	uassert.PanicsContains(t, cur, "in order", func() { c.st.appendTokens(137, 137, 1) })
	uassert.PanicsContains(t, cur, "uint32", func() { u32(1 << 32) })
	uassert.PanicsContains(t, cur, "uint32", func() { u32(-1) })
	uassert.PanicsContains(t, cur, "unknown token", func() { c.st.setFields(136, fieldMoves, 1, -1, 0) })

	// Approve bumps only the token's nonce, in place
	testing.SetRealm(testing.NewUserRealm(tBob))
	Approve(cross(cur), cid, tAlice, "129")
	testing.SetRealm(testing.NewUserRealm(tBob))
	Approve(cross(cur), cid, tCarol, "129")
	tn, on := ApprovalNonces(cid, "129", tBob, tCarol)
	uassert.Equal(t, int64(2), tn)
	uassert.Equal(t, int64(0), on)
	tn, _ = ApprovalNonces(cid, "128", tBob, tCarol)
	uassert.Equal(t, int64(0), tn)
	tn, _ = ApprovalNonces(cid, "not-a-tid", tBob, tCarol)
	uassert.Equal(t, int64(0), tn)
	uassert.Equal(t, hb, c.st.mintHeight(129), "the nonce write leaves the other fields")

	// sell out and finalize, then moves are counted per token
	skip(1)
	mintTo(cur, cid, tBob, 10)
	for left := 300 - MintedTotal(cid); left > 0; left = 300 - MintedTotal(cid) {
		if left > MaxMintPerTx {
			left = MaxMintPerTx
		}
		mintTo(cur, cid, tAlice, left)
	}
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	uassert.Equal(t, int64(-1), MintedBy(cid, tAlice), "not tracked after Final")

	skip(3)
	hm := height()
	testing.SetRealm(testing.NewUserRealm(tBob))
	TransferFrom(cross(cur), cid, tBob, tAlice, "129")
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tBob, "129")
	uassert.Equal(t, int64(2), TokenMoves(cid, "129"))
	uassert.Equal(t, `{"mintHeight":`+itoa(hb)+`,"lastMoveHeight":`+itoa(hm)+`,"moves":2,"firstOwner":"`+tBob.String()+`"}`, TokenState(cid, "129"))
	uassert.Equal(t, int64(0), TokenMoves(cid, "128"))
	tn, _ = ApprovalNonces(cid, "129", tBob, tCarol)
	uassert.Equal(t, int64(2), tn, "a transfer keeps the nonce (SA-L3)")
	uassert.Equal(t, int64(0), TokenMoves(cid, "0"))
	uassert.Equal(t, int64(0), TokenMoves(cid, "01"))

	// SetApprovalForAll keeps its own (owner, operator) nonce
	testing.SetRealm(testing.NewUserRealm(tBob))
	SetApprovalForAll(cross(cur), cid, tCarol, true)
	_, on = ApprovalNonces(cid, "129", tBob, tCarol)
	uassert.Equal(t, int64(1), on)

	// a burned token keeps its entry; the id is never minted again (I-5)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Burn(cross(cur), cid, "129")
	uassert.Equal(t, int64(2), TokenMoves(cid, "129"))
	uassert.PanicsContains(t, cur, "invalid", func() { TokenState(cid, "129") })
}

// P2 guard (I-9): MintedBy = grc721 balance - reserves received, sound only
// because no token moves or burns before Final (I-11). The hooks refuse
// every move in every pre-Final state; if lockExt ever lets one through,
// this test fails and MintedBy must be stored again.
func TestRegress_P2_MintedByNeedsThePreFinalLock(cur realm, t *testing.T) {
	cid := newCollection(cur, 10)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	ReserveTo(cross(cur), cid, tCreator, 1) // reserves never count toward a wallet cap
	c := mustCollection(cid)
	ext := &lockExt{cid: cid, st: c.st}
	probe := func(state string) {
		uassert.Equal(t, state, Info(cid).State.String())
		uassert.PanicsContains(t, cur, "locked until", func() { ext.OnTransfer(tAlice, tBob, grc721.TokenID("1")) })
		uassert.PanicsContains(t, cur, "locked until", func() { ext.OnBurn(grc721.TokenID("1")) })
	}
	probe("scheduled")
	skip(10)
	mintTo(cur, cid, tCreator, 2)
	mintTo(cur, cid, tAlice, 3)
	probe("minting")
	uassert.Equal(t, int64(2), MintedBy(cid, tCreator), "3 held, 1 of them reserved")
	uassert.Equal(t, int64(3), MintedBy(cid, tAlice))
	uassert.Equal(t, int64(0), MintedBy(cid, tBob))
	mintTo(cur, cid, tBob, 4) // sold out
	probe("closed")
	uassert.Equal(t, int64(4), MintedBy(cid, tBob))
	// on the real path (last: a vetoed move leaves test memory half-written)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "locked until", func() { TransferFrom(cross(cur), cid, tAlice, tBob, "5") })
}

// feeEngine charges its author 300 bps.
type feeEngine struct{ testEngine }

func (feeEngine) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.FeeBps = 300
	return m
}

type greedyEngine struct{ testEngine }

func (greedyEngine) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.FeeBps = EngineFeeCapBps + 1
	return m
}

func TestEngineAuthorFee(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/greedy"))
	uassert.AbortsContains(t, cur, "feeBps", func() { RegisterEngine(cross(cur), greedyEngine{}, "") })

	const id = "gno.land/r/test/feeengine"
	testing.SetOriginCaller(tAuthor) // same art as tEngine: only its author may register it again (CV-L3)
	testing.SetRealm(testing.NewCodeRealm(id))
	RegisterEngine(cross(cur), feeEngine{}, "")
	testing.SetRealm(testing.NewUserRealm(tAuthor))
	ClaimEngine(cross(cur), id)
	SetEnginePolicy(cross(cur), id, PolicyOpen)
	uassert.True(t, strings.Contains(Engine(id), `"author":"`+tAuthor.String()+`","feeBps":300,"effectiveFeeBps":300`))
	uassert.True(t, strings.Contains(Fees(), `"engineCapBps":500,"engineFeeCapBps":500`))

	s := spec(5, 0)
	s.EngineID = id
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	other := CreateCollection(cross(cur), tCreator, s)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	own := CreateCollection(cross(cur), tAuthor, s)

	// before Launch: the current quote
	a, bps := EngineFee(other)
	uassert.Equal(t, tAuthor, a)
	uassert.Equal(t, int64(300), bps)
	_, bps = EngineFee(own)
	uassert.Equal(t, int64(0), bps, "no double charge for the author's own collection")
	uassert.True(t, strings.Contains(Collection(other), `"engineAuthor":"`+tAuthor.String()+`","engineFeeBps":300`))

	// Launch snapshots; a lower platform cap applies at once, a higher one
	// never lifts the snapshot
	launch(cur, other, true)
	uassert.Equal(t, int64(300), mustCollection(other).engineBps)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	op := ProposeOp(cross(cur), OpFeeEngine, "120")
	skip(TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	ExecuteOp(cross(cur), op)
	_, bps = EngineFee(other)
	uassert.Equal(t, int64(120), bps)
	uassert.True(t, strings.Contains(Engine(id), `"effectiveFeeBps":120`))
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	op = ProposeOp(cross(cur), OpFeeEngine, itoa(EngineFeeCapBps))
	skip(TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	ExecuteOp(cross(cur), op)
	_, bps = EngineFee(other)
	uassert.Equal(t, int64(300), bps)

	// an abort drops the snapshot with the rest of the launch
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), other)
	uassert.Equal(t, int64(0), mustCollection(other).engineBps)
	uassert.Equal(t, types.StateDraft.String(), Info(other).State.String())
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "bps", func() { ProposeOp(cross(cur), OpFeeEngine, itoa(EngineFeeCapBps+1)) })
}
