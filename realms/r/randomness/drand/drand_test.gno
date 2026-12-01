package drand

// Tests run against the real verifier (gno.land/p/drand/v0 from
// gnolang/gno#6268) and real drand evmnet beacons fetched 2026-11-06 from
// https://api.drand.sh/04f1e906…6ec8c3/public/<round>. Block time is set so
// that Target() lands on those rounds.
//
// Tests share realm state and run in file order; `latest` only grows, so the
// core flows use the lower rounds first.

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

type beacon struct {
	round      int64
	sig        string
	randomness string
}

// Real evmnet beacons (verified independently by the p/drand/v0 review tests).
var (
	b19 = beacon{22159519, "0e437114b4dfd633202aed5239415b8745792990c0bc2b6b689b922cf6f8f3e80bb66f4abb6faeb5d0d9586837552027f19be7731c25a385c54df0324cb1e433", "32ab43b4f96a09ce5f2bc5fa2826dde641208b2920ca222fb38e445a3fe61ac1"}
	b20 = beacon{22159520, "18e3030ce4cd41d1394be6f52f7826c8d897991c1811f8dc4638fbb158468cd225329fedc2d07e7545011d40103318fcd48e81de00fbf7ec33f746393cecd018", "ccd2e5575e5b115117f205f1cda0782ed740f4c0899ed3e56b60d16f4f2c4802"}
	b21 = beacon{22159521, "0c17e346df3390f0f1a969513e63c990959742570f18dab8aa716a767809407e03de7736e3119dafe504959524c0bd83fc3f32a941132d257b41a5ca94539018", "d2a9fc7346f642c01916a64f92af4cea59bd2c04a759048f2fb8de66b9b45adf"}
	b22 = beacon{22159522, "0e44bc64ccf76cf299fe67d4c7097eb5010d943036493a6cd434e5843ac8c34404f361dfc07ba7975e4b6ae7247c2aee2b8ca92f9b04a929feef176530070415", "beffb8f3682cbb9ba86184597e169ec2854d33950240a97091fcbd2d875b4368"}
	b23 = beacon{22159523, "06d8c894624d6aa40aeb1bac8fd27ae902500ff1d1c22fff1fbc9ff11833c538195c68e66b4f5e41d1efb039b5869f06b42c14df0da2baa5aa47139a0eb1d9a9", "e19b51003cb7f571826cf703448a92d8e1ad5419ade18578b70eb789d6515f99"}
	b12345 = beacon{12345, "19c0230e35836db5436a532efd140ed79871955d457ca46517300d275e0845a601ab10c7d4babdae02fb0c958a167b370553890e8f0f5a1681317a262bd29268", "76289e2e2d905f197072e74cdd7e2a7ca008b96d1b1fb92d24b46e9217a7061d"}

	// other drand chains (BLS12-381), round 1000
	quicknetSig = "b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39"
	defaultSig  = "99bf96de133c3d3937293cfca10c8152b18ab2d034ccecf115658db324d2edc00a16a2044cd04a8a38e2a307e5ecff3511315be8d282079faf24098f283e0ed2c199663b334d2e84c55c032fe469b212c5c2087ebb83a5b25155c3283f5b79ac"
)

const (
	self   = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/randomness/drand"
	minter = "gno.land/r/test/drandminter"
	engRlm = "gno.land/r/test/drandengine"
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author  = testutils.TestAddress("dr-author")
	creator = testutils.TestAddress("dr-creator")
	alice   = testutils.TestAddress("dr-alice")
	bob     = testutils.TestAddress("dr-bob") // a stranger: neither creator nor buyer
	engID   string
	ready   bool
)

type eng struct{}

func (eng) Manifest() engine.Manifest {
	return engine.Manifest{Name: "D", Version: "1", Author: author, TraitTypes: []string{"Mood"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}
func (eng) TraitTypes(params string) []string                     { return []string{"Mood"} }
func (eng) CheckLaunch(cid, params string, maxSupply int64) error { return nil }
func (eng) Media(in engine.Input) engine.Media                    { return engine.Media{} }
func (eng) ValidateParams(p string) error        { return nil }
func (eng) Traits(in engine.Input) []engine.Trait { return []engine.Trait{{Type: "Mood", Value: "calm"}} }
func (eng) Render(in engine.Input) string        { return `<svg xmlns="http://www.w3.org/2000/svg"><desc>ok</desc></svg>` }

// setup: minter + provider approval before the first collection (no
// timelock yet), engine registered and claimed. Once per run.
func setup(cur realm) {
	if ready {
		return
	}
	ready = true
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))
	testing.SetRealm(testing.NewUserRealm(bob)) // anyone may send Register
	if id := Register(cross(cur)); id != self {
		panic("registered as " + id)
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpRandomnessAdd, self))
	testing.SetOriginCaller(author) // J-2: the manifest author signs the registration
	testing.SetRealm(testing.NewCodeRealm(engRlm))
	engID = core.RegisterEngine(cross(cur), eng{}, "")
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), engID)
	core.SetEnginePolicy(cross(cur), engID, core.PolicyOpen)
}

// newSale creates and launches a 1-token provider collection and sells it out.
func newSale(cur realm, name string) (cid, secret string) {
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm(minter))
	cid = core.CreateCollection(cross(cur), creator, types.CollectionSpec{
		Name: name, Symbol: "DRD", EngineID: engID, MaxSupply: 1,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	})
	secret = strings.Repeat("c", 40) + "-" + cid
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + 50, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret), UseBeacon: true, BeaconSource: self,
	})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), cid, alice, 1) // sold out: closes now
	return cid, secret
}

// bindAt puts the block time where Target() is round r.
func bindAt(r int64) { setTime(TimeOf(r) - MarginSeconds - 1) }

func setTime(unix int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	ctx.Time = time.Unix(unix, 0)
	testing.SetContext(ctx)
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func now() int64 { return time.Now().Unix() }

func boundRound(cid string) int64 {
	p := core.Provenance(cid)
	i := strings.Index(p, `"round":`) + len(`"round":`)
	j := i
	for j < len(p) && p[j] >= '0' && p[j] <= '9' {
		j++
	}
	n, _ := strconv.ParseInt(p[i:j], 10, 64)
	return n
}

// ---- provider unit tests ----------------------------------------------------

// Target is the first round published strictly after block time + margin,
// whatever the block time inside a round period.
func TestTargetStrictlyFuture(t *testing.T) {
	for _, off := range []int64{0, 1, 2, 3, 4, 5} {
		n := TimeOf(b19.round) + off
		r := TargetAt(n)
		uassert.True(t, TimeOf(r) > n+MarginSeconds, "published after the margin")
		uassert.True(t, TimeOf(r) <= n+MarginSeconds+3, "and within one period of it")
	}
	bindAt(b19.round)
	uassert.Equal(t, b19.round, provider{}.Target())
	uassert.Equal(t, "", provider{}.Randomness(b19.round))
	uassert.Equal(t, "", provider{}.Randomness(0))
	uassert.Equal(t, "", provider{}.Randomness(-5))
	uassert.True(t, len(provider{}.Name()) <= core.MaxProviderNameLen)
}

// A submitter can only deliver the real beacon: every forgery aborts and
// leaves nothing behind.
func TestSubmitRejectsForgeries(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bob))
	r := b12345.round
	uassert.AbortsContains(t, cur, "round must be positive", func() { Submit(cross(cur), 0, b12345.sig) })
	uassert.AbortsContains(t, cur, "round must be positive", func() { Submit(cross(cur), -1, b12345.sig) })
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), r+1, b12345.sig) })    // wrong round
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), r, b19.sig) })         // another round's sig
	uassert.AbortsContains(t, cur, "hex characters", func() { Submit(cross(cur), 1000, quicknetSig) })               // other chain (48 B)
	uassert.AbortsContains(t, cur, "hex characters", func() { Submit(cross(cur), 1000, defaultSig) })                // other chain (96 B)
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), 1000, defaultSig[:128]) }) // truncated
	uassert.AbortsContains(t, cur, "signature is not hex", func() { Submit(cross(cur), r, strings.Repeat("zz", 64)) })
	uassert.AbortsContains(t, cur, "hex characters", func() { Submit(cross(cur), r, "") })
	tampered := []byte(b12345.sig)
	if tampered[100] == '0' {
		tampered[100] = '1'
	} else {
		tampered[100] = '0'
	}
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), r, string(tampered)) })
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), r, strings.Repeat("ff", 64)) })
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), r, strings.Repeat("00", 64)) })
	// a future round (not published at this block time): no signature can pass
	bindAt(b19.round)
	uassert.AbortsContains(t, cur, "invalid drand evmnet signature", func() { Submit(cross(cur), TargetAt(now()), b12345.sig) })
	uassert.False(t, Has(r))
	uassert.Equal(t, int64(0), Latest())
}

// ---- CV-M1 flows through core --------------------------------------------

// 2/2: the creator's reveal binds a round nobody knows (no round argument
// anywhere: the creator cannot choose it); a stranger submits it, anyone
// fulfills; the creator cannot withhold the value.
func TestCVM1_RevealBindsFutureRound_StrangerSubmits(cur realm, t *testing.T) {
	cid, secret := newSale(cur, "TwoOfTwo")
	bindAt(b19.round)
	bindTime := now()
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	round := boundRound(cid)
	uassert.Equal(t, b19.round, round)
	uassert.True(t, TimeOf(round) > bindTime+MarginSeconds, "bound round is published after the margin")
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "already requested", func() { core.RequestRandomness(cross(cur), cid) })
	uassert.AbortsContains(t, cur, "bound in this block", func() { core.FulfillRandomness(cross(cur), cid) })
	skip(1)
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "not available from the provider yet", func() { core.FulfillRandomness(cross(cur), cid) })

	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.Equal(t, b19.randomness, Submit(cross(cur), b19.round, b19.sig))
	uassert.Equal(t, b19.randomness, Submit(cross(cur), b19.round, "garbage")) // resubmit: no-op, stored value
	testing.SetRealm(testing.NewUserRealm(alice))
	core.FulfillRandomness(cross(cur), cid)
	info := core.Info(cid)
	uassert.Equal(t, types.StateFinal.String(), info.State.String())
	uassert.Equal(t, core.BadgeBoth, info.Badge)
	uassert.True(t, core.FairLaunch(cid))
	uassert.True(t, core.VerifyProvenance(cid))
	uassert.True(t, strings.Contains(core.Provenance(cid), b19.randomness), "beacon secret = drand's published randomness")
}

// Silent creator: inside the grace period a keeper (anyone) binds; before it
// nobody can (the creator's window); any submitter + any fulfiller finish it.
func TestCVM1_SilentCreator_GraceRequest(cur realm, t *testing.T) {
	cid, _ := newSale(cur, "Grace")
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "after the creator reveals", func() { core.RequestRandomness(cross(cur), cid) })
	deadline := core.Info(cid).RevealDeadline
	skip(deadline - core.BeaconGraceBlocks - runtime.ChainHeight())
	bindAt(b20.round)
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.Equal(t, b20.round, core.RequestRandomness(cross(cur), cid))
	skip(1)
	testing.SetRealm(testing.NewUserRealm(alice))
	Submit(cross(cur), b20.round, b20.sig)
	testing.SetRealm(testing.NewUserRealm(bob))
	core.FulfillRandomness(cross(cur), cid)
	uassert.Equal(t, core.BadgeBeaconOnly, core.Info(cid).Badge)
	uassert.True(t, core.FairLaunch(cid))
}

// Nobody requested in the grace period: the first Finalize after the
// deadline only binds; Finalize then waits for the round (no fallback while
// it may still arrive); once submitted, Finalize takes it.
func TestCVM1_DeadlineFinalizeBindsThenWaits(cur realm, t *testing.T) {
	cid, _ := newSale(cur, "Deadline")
	skip(core.Info(cid).RevealDeadline + 1 - runtime.ChainHeight())
	bindAt(b21.round)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.Finalize(cross(cur), cid)
	uassert.Equal(t, types.StateClosed.String(), core.Info(cid).State.String())
	uassert.Equal(t, b21.round, boundRound(cid))
	skip(1)
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { core.Finalize(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(bob))
	Submit(cross(cur), b21.round, b21.sig)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.Finalize(cross(cur), cid)
	uassert.Equal(t, core.BadgeBeaconOnly, core.Info(cid).Badge)
	uassert.True(t, core.FairLaunch(cid))
}

// Never submitted: Finalize refuses until ProviderWaitBlocks after the
// deadline, then falls back (creator-only, never a FairLaunch).
func TestCVM1_NeverSubmitted_FallbackAfterWait(cur realm, t *testing.T) {
	cid, secret := newSale(cur, "Never")
	far := int64(22160000) // a round nobody submits in this test
	bindAt(far)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	uassert.Equal(t, far, boundRound(cid))
	deadline := core.Info(cid).RevealDeadline
	skip(deadline + 1 - runtime.ChainHeight())
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { core.Finalize(cross(cur), cid) })
	skip(deadline + core.ProviderWaitBlocks - runtime.ChainHeight()) // = wait end: still waiting
	testing.SetRealm(testing.NewUserRealm(alice))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { core.Finalize(cross(cur), cid) })
	skip(1)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Finalize(cross(cur), cid)
	uassert.Equal(t, core.BadgeCreatorOnly, core.Info(cid).Badge)
	uassert.False(t, core.FairLaunch(cid))
}

// Stale block time (e.g. the first block after a halt): a bind whose round
// is not newer than an already verified round is refused (Target 0); the
// creator's reveal still goes through unbound and anyone binds later.
func TestStaleBlockTime_BindRefusedThenLater(cur realm, t *testing.T) {
	uassert.Equal(t, b21.round, Latest())
	cid, secret := newSale(cur, "Stale")
	setTime(TimeOf(b21.round) - MarginSeconds - 20) // block time ~20 s behind the newest verified round
	uassert.True(t, TargetAt(now()) <= Latest())
	uassert.Equal(t, int64(0), provider{}.Target())
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	uassert.Equal(t, int64(0), boundRound(cid))
	skip(1)
	bindAt(b23.round)
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.Equal(t, b23.round, core.RequestRandomness(cross(cur), cid))
	skip(1)
	testing.SetRealm(testing.NewUserRealm(bob))
	Submit(cross(cur), b23.round, b23.sig)
	testing.SetRealm(testing.NewUserRealm(alice))
	core.FulfillRandomness(cross(cur), cid)
	uassert.Equal(t, core.BadgeBoth, core.Info(cid).Badge)
	uassert.True(t, core.FairLaunch(cid))
}

// Reads used by the keeper and gnoweb.
func TestReads(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bob))
	Submit(cross(cur), b12345.round, b12345.sig) // an old round: harmless, submitter pays its storage
	uassert.Equal(t, b23.round, Latest())        // latest never goes down
	uassert.True(t, Has(b19.round) && Has(b12345.round) && !Has(b22.round))
	rs := Rounds(0, 2)
	uassert.Equal(t, "22159523:"+b23.randomness+"\n22159521:"+b21.randomness+"\n", rs)
	uassert.True(t, strings.HasSuffix(strings.TrimSpace(Rounds(0, 100)), "12345:"+b12345.randomness))
	uassert.True(t, strings.Contains(Info(), `"latest":22159523`))
	uassert.True(t, strings.Contains(Render(""), "| 22159523 |"))
	uassert.True(t, strings.Contains(core.RandomnessProviders(0, 50), `"id":"`+self+`","name":"drand evmnet (BN254, 3 s)","active":true`))
}

// ---- gas probes (read "--- GAS:" with gno test -v) ------------------------

func TestGasSubmitNewRound(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bob))
	Submit(cross(cur), b22.round, b22.sig)
}

func TestGasSubmitDuplicate(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bob))
	Submit(cross(cur), b22.round, b22.sig)
}

func TestGasTargetAndRandomness(t *testing.T) {
	_ = provider{}.Target()
	_ = provider{}.Randomness(b22.round)
}
