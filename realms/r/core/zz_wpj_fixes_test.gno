package core

// WP-J fixes (independent review of core v4, not published): the review's PoCs J-1, J-2 and J-3, inverted
// into regression tests. Every test uses its own art (tag).

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// wpjFeeEngine is tagEngine with a 1% author fee.
type wpjFeeEngine struct{ tagEngine }

func (e wpjFeeEngine) Manifest() engine.Manifest {
	m := e.tagEngine.Manifest()
	m.FeeBps = 100
	return m
}

func wpjFee(tag string, a address) wpjFeeEngine { return wpjFeeEngine{tagEngine{tag: tag, author: a}} }

var (
	wVictim   = testutils.TestAddress("wpj-victim-author")
	wAttacker = testutils.TestAddress("wpj-attacker")
)

func wpjOpen(h int64) types.LaunchSpec { return openSpec(h+2, h+50) }

func wpjReveal(cid string, h int64) types.LaunchSpec {
	return types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: true,
	}
}

// J-1: a Draft made before engine.deprecate cannot launch (either mode),
// nor relaunch after AbortLaunch; a collection already launched keeps its
// sale (it is not touched).
func TestRegress_J1_DeprecatedEngineDraftCannotLaunch(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/wpjsquat/claimed"
	register(cur, id, wAttacker, wpjFee("wpj-squat", wAttacker), "")
	claimOpen(cur, id, wAttacker)
	s := spec(5, 0)
	s.EngineID = id
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	draft := CreateCollection(cross(cur), tCreator, s)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	aborted := CreateCollection(cross(cur), tCreator, s)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	running := CreateCollection(cross(cur), tCreator, s)

	testing.SetRealm(testing.NewUserRealm(tAdmin))
	op := ProposeOp(cross(cur), OpEngineDeprecate, id)
	skip(TimelockBlocks)
	// launched while the op waits
	launch(cur, aborted, true)
	launch(cur, running, true)
	beaconCommit(cur, running)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	ExecuteOp(cross(cur), op)
	uassert.Equal(t, EngineDeprecated, EngineStatus(id))

	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { CreateCollection(cross(cur), tCreator, s) })
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { Launch(cross(cur), draft, wpjReveal(draft, h)) })
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { Launch(cross(cur), draft, wpjOpen(h)) })
	uassert.Equal(t, "draft", Info(draft).State.String())

	// abort + relaunch is refused too
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), aborted)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { Launch(cross(cur), aborted, wpjOpen(h)) })
	uassert.Equal(t, "draft", Info(aborted).State.String())

	// the sale launched before the deprecation runs on, with its snapshot
	skip(10)
	mintTo(cur, running, tAlice, 2)
	author, bps := EngineFee(running)
	uassert.Equal(t, wAttacker, author)
	uassert.Equal(t, int64(100), bps)
	uassert.Equal(t, int64(2), Info(running).Minted)
}

// J-1b: the same for a record superseded by a reserved registration.
func TestRegress_J1_SupersededEngineDraftCannotLaunch(cur realm, t *testing.T) {
	setup(cur)
	const tag = "wpj-sup"
	salt := strings.Repeat("v", 40)
	reserve(cur, wVictim, tagFP(tag), salt)
	skip(1)
	const squat = "gno.land/r/wpjsquat/sup"
	register(cur, squat, wAttacker, wpjFee(tag, wAttacker), "")
	claimOpen(cur, squat, wAttacker)
	s := spec(5, 0)
	s.EngineID = squat
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	cid := CreateCollection(cross(cur), tCreator, s)
	const ours = "gno.land/r/wpjvictim/sup"
	register(cur, ours, wVictim, tagEngine{tag: tag, author: wVictim}, salt)
	uassert.Equal(t, EngineSuperseded, EngineStatus(squat))
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "superseded by "+ours, func() { Launch(cross(cur), cid, wpjReveal(cid, h)) })
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "superseded by "+ours, func() { Launch(cross(cur), cid, wpjOpen(h)) })
	uassert.Equal(t, "draft", Info(cid).State.String())
}

// J-2: a transaction the author V of a live engine signs that crosses into
// an attacker's adapter can no longer register V's art under another
// author: every registration must be signed by its manifest author.
func TestRegress_J2_RewrapViaVictimSignedTxRefused(cur realm, t *testing.T) {
	setup(cur)
	const tag = "wpj-cvl3"
	const orig = "gno.land/r/wpjvictim/art"
	register(cur, orig, wVictim, tagEngine{tag: tag, author: wVictim}, "")
	claim(cur, orig, wVictim)

	const copyPath = "gno.land/r/wpjattacker/adapter"
	copyArt := wpjFee(tag, wAttacker)
	// the attacker signing himself: CV-L3
	abortsRegister(cur, t, "same art as "+orig, copyPath, wAttacker, copyArt, "")
	// the victim's tx reaching the attacker's realm (OriginCaller = victim)
	abortsRegister(cur, t, "must be signed by the manifest author "+wAttacker.String(), copyPath, wVictim, copyArt, "")
	// also for art nobody has registered yet, and with a salt
	abortsRegister(cur, t, "signed by the manifest author", "gno.land/r/wpjattacker/fresh", wVictim,
		wpjFee("wpj-fresh", wAttacker), "")
	abortsRegister(cur, t, "signed by the manifest author", "gno.land/r/wpjattacker/fresh", wVictim,
		wpjFee("wpj-fresh", wAttacker), strings.Repeat("s", 32))
	uassert.Equal(t, int64(1), int64(len(strings.Split(EnginesByFingerprint(tagFP(tag), 0, 10), `"fingerprint"`))-1))
	// the victim's own new version is still fine (CV-L3 exemption = the new manifest's author)
	register(cur, orig+"2", wVictim, tagEngine{tag: tag, author: wVictim}, "")
}

// J-3: a reservation supersedes only records registered after its commit
// height. A record registered before (or in the same block) — claimed or
// not — is never superseded by it; the unclaimed hold still applies.
func TestRegress_J3_ReservationNeverBeatsEarlierRecord(cur realm, t *testing.T) {
	setup(cur)
	// claimed record registered before the commit
	const tag = "wpj-before-claimed"
	const honest = "gno.land/r/wpjvictim/before"
	register(cur, honest, wVictim, tagEngine{tag: tag, author: wVictim}, "")
	claim(cur, honest, wVictim)
	skip(1)
	salt := strings.Repeat("x", 32)
	reserve(cur, wAttacker, tagFP(tag), salt)
	skip(1)
	abortsRegister(cur, t, "same art as "+honest, "gno.land/r/wpjattacker/before", wAttacker,
		tagEngine{tag: tag, author: wAttacker}, salt)
	uassert.Equal(t, EngineUnverified, EngineStatus(honest))

	// same block: the record is not after the commit either
	const tag2 = "wpj-same-block"
	const honest2 = "gno.land/r/wpjvictim/sameblock"
	reserve(cur, wAttacker, tagFP(tag2), salt)
	register(cur, honest2, wVictim, tagEngine{tag: tag2, author: wVictim}, "")
	skip(1)
	abortsRegister(cur, t, "same art as "+honest2, "gno.land/r/wpjattacker/sameblock", wAttacker,
		tagEngine{tag: tag2, author: wAttacker}, salt)

	// unclaimed record registered before the commit: blocked during the
	// hold, then free for everyone through the unclaimed rule (unchanged)
	const tag3 = "wpj-before-unclaimed"
	const slow = "gno.land/r/wpjvictim/slow"
	register(cur, slow, wVictim, tagEngine{tag: tag3, author: wVictim}, "")
	skip(1)
	reserve(cur, wAttacker, tagFP(tag3), salt)
	skip(1)
	abortsRegister(cur, t, "same art as "+slow, "gno.land/r/wpjattacker/slow", wAttacker,
		tagEngine{tag: tag3, author: wAttacker}, salt)
	skip(UnclaimedHoldBlocks)
	register(cur, "gno.land/r/wpjattacker/slow", wAttacker, tagEngine{tag: tag3, author: wAttacker}, salt)
	uassert.Equal(t, EngineSuperseded, EngineStatus(slow))
}

// J-3, the review's PoC (TestWPJ_LateReservationSupersedesClaimedAuthor):
// a commitment made after the art became public but BEFORE the author's
// plain registration still wins — that record was registered after the
// commit, which is all the chain can see. Kept as the documented residual:
// third-party authors reserve before they publish the p/ art package
// (docs/mainnet/wp-c-api.md §engines, realms/README.md).
func TestRegress_J3_ReservationBeforeRegistrationWins(cur realm, t *testing.T) {
	setup(cur)
	const tag = "wpj-thirdparty"
	salt := strings.Repeat("x", 32)
	reserve(cur, wAttacker, tagFP(tag), salt)
	skip(3)
	const honest = "gno.land/r/wpjvictim/thirdparty"
	register(cur, honest, wVictim, tagEngine{tag: tag, author: wVictim}, "")
	claim(cur, honest, wVictim)
	skip(100)
	register(cur, "gno.land/r/wpjattacker/thirdparty", wAttacker, tagEngine{tag: tag, author: wAttacker}, salt)
	uassert.Equal(t, EngineSuperseded, EngineStatus(honest))
}
