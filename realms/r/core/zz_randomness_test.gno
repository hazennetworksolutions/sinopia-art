package core

// Pluggable randomness source (randomness.gno): a test provider stands in
// for a future drand relay. The SA-M1/M2/L1 guarantees must hold on the
// provider path too. Runs last in the package (file order) and deprecates
// its provider at the end, so beaconAvailable() is as the earlier tests
// expect.

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

const tProvider = "gno.land/r/test/rounds"

// roundsProvider: round = a future block height (+ an epoch); a value
// appears when the test publishes it (like a relayer posting a verified
// drand round). Every test starts at the same height but shares realm
// state, so launchWith moves to a new epoch and rounds never repeat.
type roundsProvider struct{}

var (
	published  = map[int64]string{}
	roundEpoch int64
)

func (roundsProvider) Name() string                  { return "test rounds" }
func (roundsProvider) Target() int64                 { return roundEpoch + runtime.ChainHeight() + 2 }
func (roundsProvider) Randomness(round int64) string { return published[round] }

type badProvider struct{ roundsProvider }

func (badProvider) Randomness(round int64) string { return "not hex" }

func roundValue(round int64) string { return safe.Sha256Hex("round|" + itoa(round)) }

func publish(round int64) { published[round] = roundValue(round) }

// providerOp runs a timelocked admin op (core has collections by now).
func providerOp(cur realm, op, arg string) {
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	id := ProposeOp(cross(cur), op, arg)
	skip(TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	ExecuteOp(cross(cur), id)
}

func launchWith(cur realm, cid, source string) {
	roundEpoch += 1_000_000_000
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: true, BeaconSource: source,
	})
}

func TestRandomnessProviderRegistry(cur realm, t *testing.T) {
	setup(cur)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "from its own realm", func() { RegisterRandomnessProvider(cross(cur), roundsProvider{}) })
	testing.SetRealm(testing.NewCodeRealm(tProvider))
	uassert.Equal(t, tProvider, RegisterRandomnessProvider(cross(cur), roundsProvider{}))
	testing.SetRealm(testing.NewCodeRealm(tProvider))
	uassert.AbortsContains(t, cur, "already registered", func() { RegisterRandomnessProvider(cross(cur), roundsProvider{}) })
	uassert.True(t, strings.Contains(RandomnessProviders(0, 10), `{"id":"`+tProvider+`","name":"test rounds","active":false`))

	// registered is not approved: no launch with it yet
	cid := newCollection(cur, 2)
	uassert.AbortsContains(t, cur, "is not approved", func() { launchWith(cur, cid, tProvider) })
	uassert.AbortsContains(t, cur, "unknown randomness provider", func() { launchWith(cur, cid, "gno.land/r/test/nobody") })
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "unknown randomness provider", func() {
		ProposeOp(cross(cur), OpRandomnessAdd, "gno.land/r/test/nobody")
	})
	providerOp(cur, OpRandomnessAdd, tProvider)
	uassert.True(t, strings.Contains(RandomnessProviders(0, 10), `"active":true`))
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "already approved", func() { ProposeOp(cross(cur), OpRandomnessAdd, tProvider) })

	// a beaconSource without useBeacon is meaningless
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "needs useBeacon", func() {
		Launch(cross(cur), cid, types.LaunchSpec{
			StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMin,
			CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), BeaconSource: tProvider,
		})
	})
}

// 2/2 with a provider: no commitment before the sale (so a reserve and the
// sale open at once), the creator's reveal binds a future round in the same
// tx (CV-M1), anyone fulfills it once published (not in the binding block).
func TestRandomnessProviderTwoOfTwo(cur realm, t *testing.T) {
	cid := newCollection(cur, 10)
	launchWith(cur, cid, tProvider)
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "not waiting for a beacon", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecretFor(cid)))
	})
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	ReserveTo(cross(cur), cid, tCreator, 1) // SA-M2: a reserve needs an unsteerable source; the provider is one
	skip(10)
	mintTo(cur, cid, tAlice, 9) // sold out -> Closed

	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "after the creator reveals", func() { RequestRandomness(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "not requested yet", func() { FulfillRandomness(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "no beacon commitment", func() {
		RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	})

	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())
	round := mustCollection(cid).prov.round
	uassert.Equal(t, roundsProvider{}.Target(), round, "the reveal bound the round")
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "already requested", func() { RequestRandomness(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "bound in this block", func() { FulfillRandomness(cross(cur), cid) })
	skip(1)
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "not available", func() { FulfillRandomness(cross(cur), cid) })

	skip(1)
	publish(round)
	testing.SetRealm(testing.NewUserRealm(tAlice))
	FulfillRandomness(cross(cur), cid)
	p := mustCollection(cid).prov
	uassert.Equal(t, types.StateFinal.String(), Info(cid).State.String())
	uassert.Equal(t, BadgeBoth, p.badge)
	uassert.Equal(t, roundValue(round), p.beaconSecret)
	uassert.Equal(t, safe.Salt(cid, secretFor(cid), roundValue(round), p.acc), p.salt)
	uassert.True(t, VerifyProvenance(cid))
	uassert.True(t, FairLaunch(cid))
	j := Provenance(cid)
	uassert.True(t, strings.Contains(j, `"beaconSource":"`+tProvider+`","round":`+itoa(round)+`,`), j)
	uassert.True(t, strings.Contains(Collection(cid), `"beaconSource":"`+tProvider+`"`))
	uassert.Equal(t, safe.Seed(cid, "3", p.salt), TokenSeed(cid, "3"))
}

// SA-M1 on the provider path: the creator stays silent; inside the grace
// period the creator may not reveal, a request binds a future round, and
// its value finalizes at once as beacon-only. Late requests are refused.
func TestRandomnessProviderGraceAndDeadline(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launchWith(cur, cid, tProvider)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	dl := revealDeadline(mustCollection(cid))

	skip(dl - BeaconGraceBlocks - height())
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "only the beacon may reveal now", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(tBob))
	round := RequestRandomness(cross(cur), cid)
	skip(2)
	publish(round)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "only the beacon may reveal now", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})
	testing.SetRealm(testing.NewUserRealm(tBob))
	FulfillRandomness(cross(cur), cid)
	uassert.Equal(t, BadgeBeaconOnly, Info(cid).Badge)
	uassert.True(t, FairLaunch(cid))
	uassert.True(t, strings.Contains(Provenance(cid), `"creatorSecret":""`))
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "only after the sale closed", func() {
		RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	})

	// a provider that never delivers: after the deadline Finalize waits
	// ProviderWaitBlocks for the bound round, then falls back (creator-only,
	// never a FairLaunch)
	late := newCollection(cur, 1)
	launchWith(cur, late, tProvider)
	skip(10)
	mintTo(cur, late, tAlice, 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), late, secretFor(late))
	lc := mustCollection(late)
	dl = revealDeadline(lc)
	skip(dl + 1 - height())
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { Finalize(cross(cur), late) })
	skip(dl + ProviderWaitBlocks - height())
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { Finalize(cross(cur), late) })
	skip(1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	Finalize(cross(cur), late)
	uassert.Equal(t, BadgeCreatorOnly, Info(late).Badge)
	uassert.False(t, FairLaunch(late))
}

// CV-M1 regression — the reviewer's PoC, which used to PASS (the creator
// had a choice): the creator reveals, the round is published, the creator
// dislikes the 2/2 map and nobody fulfills; Finalize after the deadline
// gave creator-only. Now the reveal binds the round itself and Finalize
// takes the published value whoever calls, so the outcome is the 2/2 map:
// not fulfilling is no longer a choice.
func TestRandomnessZCVPoC_L1_CreatorSkipsFulfillAfterSeeingRound(cur realm, t *testing.T) {
	cid := newCollection(cur, 2)
	launchWith(cur, cid, tProvider)
	skip(10)
	mintTo(cur, cid, tAlice, 2)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	p := mustCollection(cid).prov
	round := p.round
	uassert.True(t, round > 0, "the reveal binds the round; no creator-timed request")
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "already requested", func() { RequestRandomness(cross(cur), cid) })
	skip(2)
	publish(round)
	seed2of2 := safe.Seed(cid, "1", safe.Salt(cid, secretFor(cid), roundValue(round), p.acc))
	seedOnly := safe.Seed(cid, "1", safe.Salt(cid, secretFor(cid), "", p.acc))
	uassert.NotEqual(t, seed2of2, seedOnly)

	// nobody fulfills; the creator finalizes after the deadline
	skip(revealDeadline(mustCollection(cid)) + 1 - height())
	testing.SetRealm(testing.NewUserRealm(tCreator))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeBoth, Info(cid).Badge)
	uassert.Equal(t, seed2of2, TokenSeed(cid, "1"), "exploit closed: the 2/2 map, not the creator-only one")
	uassert.True(t, VerifyProvenance(cid))
	uassert.True(t, FairLaunch(cid))
}

// CV-M1, silent creator and no keeper: nobody requests in the grace period;
// the first Finalize after the deadline binds a fresh round instead of
// giving the fallback map everyone knew since Close; a later call (anyone)
// takes its value as beacon-only.
func TestRegress_CVM1_SilentCreatorNoKeeper(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	launchWith(cur, cid, tProvider)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	c := mustCollection(cid)
	skip(revealDeadline(c) + 1 - height())
	testing.SetRealm(testing.NewUserRealm(tCreator))
	Finalize(cross(cur), cid) // binds, does not finalize
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())
	round := c.prov.round
	uassert.Equal(t, roundsProvider{}.Target(), round)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { Finalize(cross(cur), cid) })
	skip(2)
	publish(round)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeBeaconOnly, Info(cid).Badge)
	uassert.True(t, FairLaunch(cid))
	uassert.Equal(t, safe.Salt(cid, "", roundValue(round), c.prov.acc), c.prov.salt)
}

// flakyProvider misbehaves on demand: "published" = every target's value is
// already out (CV-I6), "panic" = every value read aborts.
type flakyProvider struct{}

var flakyMode = "ok"

func (flakyProvider) Name() string  { return "flaky" }
func (flakyProvider) Target() int64 { return runtime.ChainHeight() + 2 }
func (flakyProvider) Randomness(round int64) string {
	switch flakyMode {
	case "published":
		return roundValue(round)
	case "panic":
		panic("flaky provider is broken")
	}
	return ""
}

// CV-M1 / CV-I6 — a round whose value is already out is never bound (the
// creator's reveal goes through unbound and anyone binds later); a provider
// that aborts every read blocks Finalize only until the admin deprecates it
// and the wait is over; then the fallback (never a FairLaunch).
func TestRegress_CVM1_UnavailableProvider(cur realm, t *testing.T) {
	const flaky = "gno.land/r/test/flaky"
	testing.SetRealm(testing.NewCodeRealm(flaky))
	RegisterRandomnessProvider(cross(cur), flakyProvider{})
	providerOp(cur, OpRandomnessAdd, flaky)
	a := newCollection(cur, 1)
	launchWith(cur, a, flaky)
	b := newCollection(cur, 1)
	launchWith(cur, b, flaky)
	skip(10)
	mintTo(cur, a, tAlice, 1)
	mintTo(cur, b, tAlice, 1)

	flakyMode = "published"
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), a, secretFor(a))
	uassert.Equal(t, int64(0), mustCollection(a).prov.round, "a published target is not bound")
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "already published", func() { RequestRandomness(cross(cur), a) })
	flakyMode = "ok"
	testing.SetRealm(testing.NewUserRealm(tBob))
	RequestRandomness(cross(cur), a)
	uassert.True(t, mustCollection(a).prov.round > 0, "anyone binds after the creator's reveal")
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), b, secretFor(b))

	flakyMode = "panic"
	dl := revealDeadline(mustCollection(b))
	skip(dl + 1 - height())
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "flaky provider is broken", func() { Finalize(cross(cur), b) })
	providerOp(cur, OpRandomnessDepr, flaky) // TimelockBlocks > ProviderWaitBlocks
	uassert.True(t, height() > providerWaitEnd(mustCollection(b)))
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), b) // deprecated and waited: the provider is not called
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), a)
	flakyMode = "ok"
	uassert.Equal(t, BadgeCreatorOnly, Info(b).Badge)
	uassert.Equal(t, BadgeCreatorOnly, Info(a).Badge)
	uassert.False(t, FairLaunch(a) || FairLaunch(b))
}

// A provider that returns garbage cannot finalize anything; SA-M2: while a
// provider is approved nobody may opt out of a beacon, even with no
// committed beacon configured. Deprecation stops new launches only.
func TestRandomnessProviderGuards(cur realm, t *testing.T) {
	const bad = "gno.land/r/test/badrounds"
	testing.SetRealm(testing.NewCodeRealm(bad))
	RegisterRandomnessProvider(cross(cur), badProvider{})
	providerOp(cur, OpRandomnessAdd, bad)
	cid := newCollection(cur, 1)
	launchWith(cur, cid, bad)
	skip(10)
	mintTo(cur, cid, tAlice, 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid)) // binds a round: garbage is not a published value
	uassert.True(t, mustCollection(cid).prov.round > 0)
	skip(2)
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "must be 64 hex", func() { FulfillRandomness(cross(cur), cid) })
	uassert.Equal(t, types.StateClosed.String(), Info(cid).State.String())
	// garbage never counts as delivered: Finalize waits, then falls back
	skip(revealDeadline(mustCollection(cid)) + 1 - height())
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "waiting for randomness round", func() { Finalize(cross(cur), cid) })
	skip(ProviderWaitBlocks)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeCreatorOnly, Info(cid).Badge)
	uassert.False(t, FairLaunch(cid))

	setBeacon(cur, "")
	other := newCollection(cur, 1)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "launch with useBeacon", func() {
		Launch(cross(cur), other, types.LaunchSpec{
			StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMin,
			CreatorCommit: commitFor(other, roleCreator, secretFor(other)),
		})
	})
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "no beacon is configured", func() { launch(cur, other, true) })

	// deprecate both: new launches refused, the running collection still
	// works (long reveal window: each op waits the timelock)
	running := newCollection(cur, 1)
	h = runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), running, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 20, RevealWindow: RevealWindowMax,
		CreatorCommit: commitFor(running, roleCreator, secretFor(running)), UseBeacon: true, BeaconSource: tProvider,
	})
	skip(10)
	mintTo(cur, running, tAlice, 1)
	providerOp(cur, OpRandomnessDepr, tProvider)
	providerOp(cur, OpRandomnessDepr, bad)
	uassert.AbortsContains(t, cur, "is not approved", func() { launchWith(cur, other, tProvider) })
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "not approved", func() { ProposeOp(cross(cur), OpRandomnessDepr, tProvider) })
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), running, secretFor(running))
	round := mustCollection(running).prov.round
	skip(2)
	publish(round)
	testing.SetRealm(testing.NewUserRealm(tBob))
	FulfillRandomness(cross(cur), running)
	uassert.Equal(t, BadgeBoth, Info(running).Badge)

	// no beacon and no provider: creator-only is possible again (SA-M2 b)
	launch(cur, other, false)
	setBeacon(cur, tBeacon)
}
