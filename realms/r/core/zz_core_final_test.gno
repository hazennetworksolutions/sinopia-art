package core

import (
	"errors"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Core-final round (2026-11-12, docs/mainnet/core-final-round.md):
// A first owner, B non-transferable (soulbound) collections, C the engine
// gates (creator at create, mode at launch) and Input.Salt.

const tGateEngine = "gno.land/r/test/gateengine"

// gateEngine implements engine.CreateGate and engine.LaunchGate and shows
// the token input's FirstOwner and Salt as traits. Its gates answer with
// what core told them, so the tests read core's arguments from the error.
type gateEngine struct{}

func (gateEngine) Manifest() engine.Manifest {
	return engine.Manifest{Name: "Gate", Version: "1", Author: tAuthor,
		TraitTypes: []string{"First", "Salt"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}
func (gateEngine) ValidateParams(p string) error            { return nil }
func (gateEngine) TraitTypes(p string) []string             { return []string{"First", "Salt"} }
func (gateEngine) CheckLaunch(cid, p string, n int64) error { return nil }
func (gateEngine) Media(in engine.Input) engine.Media       { return engine.Media{} }
func (gateEngine) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "First", Value: in.FirstOwner.String()}, {Type: "Salt", Value: in.Salt}}
}
func (gateEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>gate ` + in.Seed + `</desc></svg>`
}

func describe(c engine.Collection) string {
	return "id=" + c.ID + " creator=" + c.Creator.String() + " params=" + c.Params + " supply=" +
		strconv.FormatInt(c.MaxSupply, 10) + " mode=" + c.Mode + " soulbound=" + strconv.FormatBool(c.Soulbound)
}

func (gateEngine) GateCreate(c engine.Collection) error {
	if c.Params == "echo-create" {
		return errors.New(describe(c))
	}
	if c.Creator == tBob {
		return errors.New("bob may not create")
	}
	return nil
}

func (gateEngine) GateLaunch(c engine.Collection) error {
	if c.Params == "echo-launch" {
		return errors.New(describe(c))
	}
	if c.Params == "reveal-only" && c.Mode != engine.ModeReveal {
		return errors.New("reveal mode only")
	}
	return nil
}

func gateSetup(cur realm) {
	setup(cur)
	if !engines.Has(tGateEngine) {
		testing.SetOriginCaller(tAuthor)
		testing.SetRealm(testing.NewCodeRealm(tGateEngine))
		RegisterEngine(cross(cur), gateEngine{}, "")
		testing.SetRealm(testing.NewUserRealm(tAuthor))
		ClaimEngine(cross(cur), tGateEngine)
		SetEnginePolicy(cross(cur), tGateEngine, PolicyOpen)
	}
}

func gateSpec(creator address, params string, supply int64, soulbound bool) types.CollectionSpec {
	royalty := int64(500)
	if soulbound {
		royalty = 0
	}
	return types.CollectionSpec{Name: "Gate", Symbol: "GTE", EngineID: tGateEngine, Params: params,
		MaxSupply: supply, RoyaltyBps: royalty, Soulbound: soulbound,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000"}
}

func gateCreate(cur realm, creator address, params string, supply int64, soulbound bool) string {
	gateSetup(cur)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return CreateCollection(cross(cur), creator, gateSpec(creator, params, supply, soulbound))
}

// openFinal launches cid in open mode, mints batches (owner, count) and
// finalizes it.
func openFinal(cur realm, cid string, batches []address, sizes []int64) {
	openLaunch(cur, cid)
	skip(10)
	for i, to := range batches {
		mintTo(cur, cid, to, sizes[i])
	}
	skip(101)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), cid)
}

// --- A: first owner --------------------------------------------------------------

func TestCFFirstOwnerRecordsAndReads(cur realm, t *testing.T) {
	cid := gateCreate(cur, tCreator, "", 300, false)
	// runs: alice 10+10 (one run), bob 10, alice 10, …, crossing bucket 128|129
	var owners []address
	var sizes []int64
	want := map[int64]address{}
	tid := int64(1)
	for i := 0; i < 14; i++ {
		to := tAlice
		if i%2 == 1 && i != 1 {
			to = tBob
		}
		owners = append(owners, to)
		sizes = append(sizes, 10)
		for k := int64(0); k < 10; k++ {
			want[tid] = to
			tid++
		}
	}
	// the sale window covers all 14 batches (open launch: 100 blocks)
	openFinal(cur, cid, owners, sizes)
	c := mustCollection(cid)
	for n := int64(1); n < tid; n++ {
		uassert.Equal(t, want[n].String(), FirstOwner(cid, strconv.FormatInt(n, 10)).String(), strconv.FormatInt(n, 10))
	}
	// run-length: bucket 0 (tids 1..128) holds one record per run that
	// starts in it; batches 0+1 are one run (both alice)
	b0, _ := c.st.owners.Get(packKey(1)).(string)
	b1, _ := c.st.owners.Get(packKey(129)).(string)
	runs := func(from, to int64) int {
		n, prev := 0, address("")
		for k := from; k <= to; k++ {
			if want[k] != prev {
				n++
				prev = want[k]
			}
		}
		return n
	}
	uassert.Equal(t, runs(1, 128)*ownerRec, len(b0))
	uassert.True(t, runs(1, 128) < 13) // 14 batches, two merged, one split off
	uassert.Equal(t, 2*ownerRec, len(b1)) // tids 129-130 continue a run (new record at slot 0), then bob
	uassert.Equal(t, byte(0), b1[0])
	// never minted, invalid ids
	for _, bad := range []string{"0", "141", "300", "x", "01", ""} {
		uassert.PanicsContains(t, cur, "invalid token", func() { FirstOwner(cid, bad) }, bad)
	}
	// TokenState and the engine input carry it; a transfer and a burn do not change it
	uassert.Equal(t, `{"mintHeight":`+itoa(c.st.mintHeight(1))+`,"lastMoveHeight":`+itoa(c.st.mintHeight(1))+
		`,"moves":0,"firstOwner":"`+tAlice.String()+`"}`, TokenState(cid, "1"))
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tCreator, "1")
	uassert.Equal(t, tAlice.String(), FirstOwner(cid, "1").String())
	uassert.True(t, strings.Contains(TokenState(cid, "1"), `"firstOwner":"`+tAlice.String()+`"`))
	ts := TokenTraitList(cid, "1")
	uassert.Equal(t, tAlice.String(), ts[0].Value)
	uassert.Equal(t, Salt(cid), ts[1].Value)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	Burn(cross(cur), cid, "1")
	uassert.Equal(t, tAlice.String(), FirstOwner(cid, "1").String())
}

func TestCFFirstOwnerOfReserveAndStudio(cur realm, t *testing.T) {
	gateSetup(cur)
	cid := gateCreate(cur, tCreator, "", 20, false)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	ReserveTo(cross(cur), cid, tCreator, 2)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	uassert.Equal(t, tCreator.String(), FirstOwner(cid, "2").String())
	uassert.Equal(t, tAlice.String(), FirstOwner(cid, "3").String())
	// before Final the engine never runs on a token; TokenState already has it
	uassert.True(t, strings.Contains(TokenState(cid, "3"), `"firstOwner":"`+tAlice.String()+`"`))
	// studio renders: no salt, no first owner unless RenderWithInput passes one
	in := studioInput("", "ab")
	uassert.Equal(t, "", in.Salt)
	uassert.Equal(t, "", in.FirstOwner.String())
	got := EngineTraits(tGateEngine, "", "ab")
	uassert.Equal(t, "", got[0].Value+got[1].Value)
}

// --- B: non-transferable collections -----------------------------------------------

func TestCFSoulboundCreateRules(cur realm, t *testing.T) {
	gateSetup(cur)
	sp := gateSpec(tCreator, "", 5, true)
	sp.RoyaltyBps = 100
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "royaltyBps must be 0", func() { CreateCollection(cross(cur), tCreator, sp) })
	cid := gateCreate(cur, tCreator, "", 5, true)
	uassert.True(t, Info(cid).Soulbound)
	uassert.True(t, strings.Contains(Collection(cid), `"access":"open","soulbound":true`), Collection(cid))
	other := gateCreate(cur, tCreator, "", 5, false)
	uassert.False(t, Info(other).Soulbound)
	uassert.True(t, strings.Contains(Collection(other), `"soulbound":false`))
}

func TestCFSoulboundNeverMoves(cur realm, t *testing.T) {
	cid := gateCreate(cur, tCreator, "", 6, true)
	openLaunch(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 4)
	// before Final: same refusal text as after
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "non-transferable", func() { TransferFrom(cross(cur), cid, tAlice, tBob, "1") })
	uassert.AbortsContains(t, cur, "non-transferable", func() { Approve(cross(cur), cid, tBob, "1") })
	skip(101)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), cid)
	uassert.Equal(t, "final", Info(cid).State.String())
	uassert.Equal(t, BadgeOpen, Info(cid).Badge)

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "non-transferable", func() { TransferFrom(cross(cur), cid, tAlice, tBob, "1") })
	uassert.AbortsContains(t, cur, "non-transferable", func() { TransferFrom(cross(cur), cid, tAlice, tAlice, "1") })
	uassert.AbortsContains(t, cur, "non-transferable", func() { Approve(cross(cur), cid, tBob, "1") })
	uassert.AbortsContains(t, cur, "non-transferable", func() { SetApprovalForAll(cross(cur), cid, tBob, true) })
	SetApprovalForAll(cross(cur), cid, tBob, false) // revoking stays possible
	// the grc721 hook refuses even a transfer the ledger itself allows
	// (throwaway token 4: a vetoed hook leaves it half-moved in test memory)
	uassert.PanicsContains(t, cur, "non-transferable", func() {
		c := mustCollection(cid)
		c.ledger.TransferFrom(tAlice, tAlice, tBob, "4")
	})
	o, _ := OwnerOf(cid, "1")
	uassert.Equal(t, tAlice.String(), o.String())
	uassert.Equal(t, int64(0), TokenMoves(cid, "1"))
	// burn by the owner only
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "only the owner", func() { Burn(cross(cur), cid, "2") })
	testing.SetRealm(testing.NewUserRealm(tAlice))
	Burn(cross(cur), cid, "2")
	_, err := OwnerOf(cid, "2")
	uassert.Error(t, err)
	uassert.Equal(t, tAlice.String(), FirstOwner(cid, "2").String())
	// MintedBy stays -1 after Final as for every collection
	uassert.Equal(t, int64(-1), MintedBy(cid, tAlice))
}

func TestCFSoulboundRevealMode(cur realm, t *testing.T) {
	cid := gateCreate(cur, tCreator, "", 10, true)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	ReserveTo(cross(cur), cid, tCreator, 1) // a soulbound reserve stays with the creator
	skip(10)
	mintTo(cur, cid, tAlice, 2)
	skip(101)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	uassert.Equal(t, BadgeBoth, Info(cid).Badge)
	uassert.True(t, FairLaunch(cid))
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "non-transferable", func() { TransferFrom(cross(cur), cid, tCreator, tBob, "1") })
	// the royalty sub-treasury still distributes what anyone sends it (bps 0)
	uassert.Equal(t, int64(0), DistributeRoyalties(cross(cur), cid))
}

// --- C: engine gates ---------------------------------------------------------------

func TestCFCreateGateGetsTheCreator(cur realm, t *testing.T) {
	gateSetup(cur)
	next := itoa(collCount + 1)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "create refused by engine: id="+next+" creator="+tAlice.String()+
		" params=echo-create supply=7 mode= soulbound=true", func() {
		CreateCollection(cross(cur), tAlice, gateSpec(tAlice, "echo-create", 7, true))
	})
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "create refused by engine: bob may not create", func() {
		CreateCollection(cross(cur), tBob, gateSpec(tBob, "", 7, false))
	})
	// the signer plays no part: core's creator is what the gate judges
	testing.SetOriginCaller(tBob)
	cid := gateCreate(cur, tAlice, "", 7, false)
	uassert.Equal(t, next, cid)
	// an engine without the gates (testEngine) is unaffected
	_, ok := any(testEngine{}).(engine.CreateGate)
	uassert.False(t, ok)
	uassert.NotEqual(t, "", newCollection(cur, 3))
}

func TestCFLaunchGateGetsTheMode(cur realm, t *testing.T) {
	cid := gateCreate(cur, tCreator, "echo-launch", 9, false)
	uassert.AbortsContains(t, cur, "launch refused by engine: id="+cid+" creator="+tCreator.String()+
		" params=echo-launch supply=9 mode=open soulbound=false", func() { openLaunch(cur, cid) })
	uassert.AbortsContains(t, cur, "launch refused by engine: id="+cid+" creator="+tCreator.String()+
		" params=echo-launch supply=9 mode= soulbound=false", func() { launch(cur, cid, true) })
	uassert.Equal(t, "draft", Info(cid).State.String())

	ro := gateCreate(cur, tCreator, "reveal-only", 9, false)
	uassert.AbortsContains(t, cur, "launch refused by engine: reveal mode only", func() { openLaunch(cur, ro) })
	uassert.Equal(t, "draft", Info(ro).State.String())
	launch(cur, ro, true)
	uassert.Equal(t, types.ModeReveal, Info(ro).Mode)
	uassert.Equal(t, "scheduled", Info(ro).State.String())
}
