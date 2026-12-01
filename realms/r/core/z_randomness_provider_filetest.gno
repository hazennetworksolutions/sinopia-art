// PKGPATH: gno.land/r/test/drandmock

// A randomness provider in its own realm, shaped like the drand relay core
// is ready for (realms/r/core/randomness.gno, README "Beacon v2"): rounds
// follow wall-clock time (genesis + period), a relayer publishes a round's
// value into this realm's state, core reads it through the interface. No
// core change or redeploy: register, admin approval, Launch with the path.
package drandmock

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

const (
	self    = "gno.land/r/test/drandmock"
	minter  = "gno.land/r/test/drandminter"
	genesis = 0  // drand quicknet: 1692803367 (unix s); the test clock starts before it
	period  = 3  // seconds per round
	ahead   = 10 // a request binds a round ~30 s in the future
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author  = testutils.TestAddress("dm-author")
	creator = testutils.TestAddress("dm-creator")
	alice   = testutils.TestAddress("dm-alice")
	rounds  = map[int64]string{} // this realm's verified rounds (a real relay checks the BLS signature here)
)

func roundAt(unix int64) int64 { return (unix-genesis)/period + 1 }

type provider struct{}

func (provider) Name() string                  { return "drand quicknet (mock)" }
func (provider) Target() int64                 { return roundAt(time.Now().Unix()) + ahead }
func (provider) Randomness(round int64) string { return rounds[round] }

// Publish is the relayer's entry point (a real one verifies the signature).
func Publish(cur realm, round int64, value string) { rounds[round] = value }

type eng struct{}

func (eng) Manifest() engine.Manifest {
	return engine.Manifest{Name: "E", Version: "1", Author: author, TraitTypes: []string{"Mood"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}

func (eng) TraitTypes(p string) []string             { return []string{"Mood"} }
func (eng) CheckLaunch(cid, p string, n int64) error { return nil }
func (eng) Media(in engine.Input) engine.Media       { return engine.Media{} }
func (eng) ValidateParams(p string) error            { return nil }
func (eng) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}
func (eng) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>ok</desc></svg>`
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))
	testing.SetRealm(testing.NewCodeRealm(self))
	println("registered:", core.RegisterRandomnessProvider(cross(cur), provider{}))
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpRandomnessAdd, self))
	testing.SetOriginCaller(author) // J-2: the manifest author signs the registration
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/drandengine"))
	id := core.RegisterEngine(cross(cur), eng{}, "")
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	testing.SetRealm(testing.NewCodeRealm(minter))
	cid := core.CreateCollection(cross(cur), creator, types.CollectionSpec{
		Name: "Drand", Symbol: "DRD", EngineID: id, MaxSupply: 1,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	})
	secret := strings.Repeat("d", 40)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + 50, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret), UseBeacon: true, BeaconSource: self,
	})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), cid, alice, 1) // sold out
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)

	// the reveal bound the round (CV-M1); read it from the public record
	round := roundOf(core.Provenance(cid))
	println("round ahead of now:", round-roundAt(time.Now().Unix()))
	skip(1)
	testing.SetRealm(testing.NewUserRealm(alice))
	r := revive(func() { core.FulfillRandomness(cross(cur), cid) })
	println("before the relay:", r != nil, core.Info(cid).State.String())

	Publish(cross(cur), round, safe.Sha256Hex("quicknet|"+strconv.FormatInt(round, 10)))
	testing.SetRealm(testing.NewUserRealm(alice))
	core.FulfillRandomness(cross(cur), cid)
	println("after the relay:", core.Info(cid).State.String(), core.Info(cid).Badge,
		core.VerifyProvenance(cid), core.FairLaunch(cid))
}

func roundOf(provenance string) int64 {
	i := strings.Index(provenance, `"round":`) + len(`"round":`)
	j := i + strings.Index(provenance[i:], ",")
	n, _ := strconv.ParseInt(provenance[i:j], 10, 64)
	return n
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

// Output:
// registered: gno.land/r/test/drandmock
// round ahead of now: 10
// before the relay: true closed
// after the relay: final 2/2 true true
