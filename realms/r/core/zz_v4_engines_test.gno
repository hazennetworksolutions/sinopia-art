package core

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

// ENG-M1 fix (mainnet plan §2.2, I-14): in-source reserved fingerprints,
// commit-reveal reservations, unclaimed records that stop blocking, and the
// timelocked admin op engine.deprecate. Every test uses its own art (tag),
// so the shared registry never mixes fingerprints between tests.

var (
	tSquatter = testutils.TestAddress("squatter")
	tNoKey    = testutils.TestAddress("no-key-for-this") // nobody can claim it
)

// tagEngine renders art of its own (tag) and names any author.
type tagEngine struct {
	tag    string
	author address
}

func (e tagEngine) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.Author = e.author
	return m
}
func (tagEngine) ValidateParams(p string) error            { return testEngine{}.ValidateParams(p) }
func (tagEngine) TraitTypes(p string) []string             { return []string{"Head"} }
func (tagEngine) CheckLaunch(cid, p string, n int64) error { return nil }
func (tagEngine) Traits(in engine.Input) []engine.Trait    { return testEngine{}.Traits(in) }
func (tagEngine) Media(in engine.Input) engine.Media       { return engine.Media{} }
func (e tagEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>` + e.tag + "|" + in.Seed + `</desc></svg>`
}

func tagFP(tag string) string {
	return safe.Sha256Hex(tagEngine{tag: tag}.Render(engine.SampleInput()))
}

// register registers e at path signed by signer (OriginCaller).
func register(cur realm, path string, signer address, e engine.Engine, salt string) string {
	testing.SetOriginCaller(signer)
	testing.SetRealm(testing.NewCodeRealm(path))
	return RegisterEngine(cross(cur), e, salt)
}

func claim(cur realm, id string, who address) {
	testing.SetRealm(testing.NewUserRealm(who))
	ClaimEngine(cross(cur), id)
}

// claimOpen claims id and opens it to every creator (I-19).
func claimOpen(cur realm, id string, who address) {
	claim(cur, id, who)
	SetEnginePolicy(cross(cur), id, PolicyOpen)
}

func reserve(cur realm, author address, fp, salt string) string {
	commit := ReservationCommit(runtime.ChainID(), fp, author, salt)
	testing.SetRealm(testing.NewUserRealm(author))
	ReserveFingerprint(cross(cur), commit)
	return commit
}

func abortsRegister(cur realm, t *testing.T, msg, path string, signer address, e engine.Engine, salt string) {
	testing.SetOriginCaller(signer)
	testing.SetRealm(testing.NewCodeRealm(path))
	uassert.AbortsContains(t, cur, msg, func() { RegisterEngine(cross(cur), e, salt) })
	uassert.False(t, engines.Has(path), "nothing stored for "+path)
}

// The review's PoC (TestReviewSquatUnclaimedBlocksForever) inverted: an
// unclaimable squat blocks for at most UnclaimedHoldBlocks, then our
// Register passes and the squat is superseded for good.
func TestRegress_ENGM1_UnclaimedSquatExpires(cur realm, t *testing.T) {
	setup(cur)
	const squat, ours = "gno.land/r/zzreview/squat", "gno.land/r/test/kilimish"
	art := tagEngine{tag: "kilimish", author: tNoKey}
	// J-2: a registration is signed by its manifest author; tNoKey models an
	// author who never claims (the squat stays unclaimed)
	abortsRegister(cur, t, "signed by the manifest author", squat, tSquatter, art, "")
	register(cur, squat, tNoKey, art, "")
	uassert.Equal(t, EngineUnclaimed, EngineStatus(squat))

	mine := tagEngine{tag: "kilimish", author: tAuthor}
	abortsRegister(cur, t, "same art as "+squat, ours, tAuthor, mine, "")
	skip(UnclaimedHoldBlocks)
	abortsRegister(cur, t, "same art as "+squat, ours, tAuthor, mine, "") // exactly at the limit: still blocks
	skip(1)
	register(cur, ours, tAuthor, mine, "")
	uassert.Equal(t, EngineSuperseded, EngineStatus(squat))
	uassert.True(t, strings.Contains(Engine(squat), `"supersededBy":"`+ours+`"`))

	// a late claim of the squat changes nothing
	claim(cur, squat, tNoKey)
	uassert.Equal(t, EngineSuperseded, EngineStatus(squat))
	s := spec(1, 0)
	s.EngineID = squat
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "superseded", func() { CreateCollection(cross(cur), tCreator, s) })

	// a claimed record is not affected by the hold: it blocks until deprecated
	claim(cur, ours, tAuthor)
	skip(UnclaimedHoldBlocks + 1)
	abortsRegister(cur, t, "same art as "+ours, "gno.land/r/test/kilimish-copy", tSquatter,
		tagEngine{tag: "kilimish", author: tSquatter}, "")
}

func TestReservedFingerprintInSource(cur realm, t *testing.T) {
	setup(cur)
	const tag = "reserved-src"
	fp := tagFP(tag)
	// a squat registered before the table knew the fingerprint (on chain
	// impossible: the table exists from the enable tx)
	const early = "gno.land/r/test/early-squat"
	register(cur, early, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
	claim(cur, early, tSquatter)

	reservedFingerprints = append(reservedFingerprints, reservedFP{"test", fp, tAuthor})
	defer func() { reservedFingerprints = reservedFingerprints[:len(reservedFingerprints)-1] }()
	uassert.Equal(t, tAuthor, ReservedAuthor(fp))
	uassert.True(t, strings.Contains(ReservedFingerprints(), `"fingerprint":"`+fp+`"`))

	const ours = "gno.land/r/test/reserved-src"
	// every signer/author combination except author+author is refused
	abortsRegister(cur, t, "reserved for", ours, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
	abortsRegister(cur, t, "reserved for", ours, tSquatter, tagEngine{tag: tag, author: tAuthor}, "")
	abortsRegister(cur, t, "reserved for", ours, tAuthor, tagEngine{tag: tag, author: tSquatter}, "")
	abortsRegister(cur, t, "reserved for", ours, tAlice, tagEngine{tag: tag, author: tAlice}, "anything-anything-anything-anything")

	register(cur, ours, tAuthor, tagEngine{tag: tag, author: tAuthor}, "")
	uassert.True(t, strings.Contains(Engine(ours), `"reservation":"source","priority":0`))
	uassert.Equal(t, EngineSuperseded, EngineStatus(early))

	// the author may still publish new versions (CV-L3)
	register(cur, ours+"2", tAuthor, tagEngine{tag: tag, author: tAuthor}, "")
	uassert.Equal(t, int64(3), int64(len(strings.Split(EnginesByFingerprint(fp, 0, 10), `"fingerprint"`))-1))
}

func TestReservationCommitReveal(cur realm, t *testing.T) {
	setup(cur)
	const tag = "third-party"
	fp := tagFP(tag)
	salt := strings.Repeat("k", 40)
	art := tagEngine{tag: tag, author: tCarol}

	commit := reserve(cur, tCarol, fp, salt)
	uassert.True(t, strings.Contains(Reservation(tCarol, commit), `"active":false`)) // valid from the next block
	const ours = "gno.land/r/carol/engine"
	abortsRegister(cur, t, "usable from height", ours, tCarol, art, salt)
	skip(1)
	uassert.True(t, strings.Contains(Reservation(tCarol, commit), `"active":true`))

	// a squatter sees the published art and registers first, then even claims
	const squat = "gno.land/r/squat/thirdparty"
	register(cur, squat, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
	claimOpen(cur, squat, tSquatter)
	ss := spec(1, 0)
	ss.EngineID = squat
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	scid := CreateCollection(cross(cur), tCreator, ss)

	// front-running the reveal: copying the salt does not help
	abortsRegister(cur, t, "signed by the manifest author", "gno.land/r/squat/copy1", tSquatter, art, salt)
	abortsRegister(cur, t, "no fingerprint reservation", "gno.land/r/squat/copy2", tSquatter,
		tagEngine{tag: tag, author: tSquatter}, salt)
	abortsRegister(cur, t, "salt must be", ours, tCarol, art, "short")

	register(cur, ours, tCarol, art, salt)
	uassert.Equal(t, EngineSuperseded, EngineStatus(squat))
	uassert.True(t, strings.Contains(Engine(ours), `"reservation":"commit"`))
	uassert.Equal(t, "null", Reservation(tCarol, commit)) // consumed

	// the squat's existing collection keeps working; no new ones
	uassert.Equal(t, int64(1), Info(scid).MaxSupply)
	s := spec(1, 0)
	s.EngineID = squat
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "superseded by "+ours, func() { CreateCollection(cross(cur), tCreator, s) })

	// the reservation is single-use
	abortsRegister(cur, t, "no fingerprint reservation", ours+"2", tCarol, art, salt)
}

func TestReservationExpiryAndCopies(cur realm, t *testing.T) {
	setup(cur)
	const tag = "expiring"
	fp := tagFP(tag)
	salt := strings.Repeat("e", 32)
	art := tagEngine{tag: tag, author: tCarol}
	commit := reserve(cur, tCarol, fp, salt)

	// a copy of the pending commitment lands under the copier's own key
	testing.SetRealm(testing.NewUserRealm(tSquatter))
	ReserveFingerprint(cross(cur), commit)
	uassert.True(t, strings.Contains(Reservation(tSquatter, commit), `"author":"`+tSquatter.String()+`"`))
	testing.SetRealm(testing.NewUserRealm(tCarol))
	uassert.AbortsContains(t, cur, "already reserved", func() { ReserveFingerprint(cross(cur), commit) })

	// guards
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/realm"))
	uassert.AbortsContains(t, cur, "wallet", func() { ReserveFingerprint(cross(cur), commit) })
	testing.SetRealm(testing.NewUserRealm(tCarol))
	uassert.AbortsContains(t, cur, "commit", func() { ReserveFingerprint(cross(cur), "zz") })

	skip(ReservationTTLBlocks + 1)
	abortsRegister(cur, t, "expired", "gno.land/r/carol/late", tCarol, art, salt)
	// an expired key can be reserved again
	testing.SetRealm(testing.NewUserRealm(tCarol))
	ReserveFingerprint(cross(cur), commit)
	skip(1)
	register(cur, "gno.land/r/carol/late", tCarol, art, salt)
}

// Two authors reserve the same art: the earlier reservation wins, in
// either registration order.
func TestTwoReservationsEarlierWins(cur realm, t *testing.T) {
	setup(cur)
	const tag = "contested"
	fp := tagFP(tag)
	sa, sb := strings.Repeat("a", 32), strings.Repeat("b", 32)
	reserve(cur, tAlice, fp, sa)
	skip(5)
	reserve(cur, tBob, fp, sb)
	skip(1)
	// later reservation registers first ...
	register(cur, "gno.land/r/bob/contested", tBob, tagEngine{tag: tag, author: tBob}, sb)
	// ... and loses to the earlier one
	register(cur, "gno.land/r/alice/contested", tAlice, tagEngine{tag: tag, author: tAlice}, sa)
	uassert.Equal(t, EngineSuperseded, EngineStatus("gno.land/r/bob/contested"))

	// reverse order: the earlier one registers first, the later is refused
	const tag2 = "contested2"
	fp2 := tagFP(tag2)
	reserve(cur, tAlice, fp2, sa)
	skip(5)
	reserve(cur, tBob, fp2, sb)
	skip(1)
	register(cur, "gno.land/r/alice/contested2", tAlice, tagEngine{tag: tag2, author: tAlice}, sa)
	abortsRegister(cur, t, "same art as gno.land/r/alice/contested2", "gno.land/r/bob/contested2", tBob,
		tagEngine{tag: tag2, author: tBob}, sb)
}

func TestAdminEngineDeprecate(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/squat/claimed"
	register(cur, id, tSquatter, tagEngine{tag: "claimed-squat", author: tSquatter}, "")
	claimOpen(cur, id, tSquatter)
	s := spec(1, 0)
	s.EngineID = id
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	cid := CreateCollection(cross(cur), tCreator, s)
	uassert.False(t, bootstrapping())

	testing.SetRealm(testing.NewUserRealm(tAlice))
	uassert.AbortsContains(t, cur, "admin only", func() { ProposeOp(cross(cur), OpEngineDeprecate, id) })
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "unknown engine", func() { ProposeOp(cross(cur), OpEngineDeprecate, "gno.land/r/none") })
	op := ProposeOp(cross(cur), OpEngineDeprecate, id)
	uassert.AbortsContains(t, cur, "timelocked", func() { ExecuteOp(cross(cur), op) })
	skip(TimelockBlocks)
	ExecuteOp(cross(cur), op)
	uassert.Equal(t, EngineDeprecated, EngineStatus(id))
	uassert.True(t, strings.Contains(Engine(id), `"deprecatedBy":"admin"`))
	uassert.AbortsContains(t, cur, "already deprecated", func() { ProposeOp(cross(cur), OpEngineDeprecate, id) })

	// existing collections keep their art; no new collections
	uassert.Equal(t, "draft", Info(cid).State.String())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "deprecated", func() { CreateCollection(cross(cur), tCreator, s) })
	// the art is free again (a deprecated record never blocks)
	register(cur, "gno.land/r/test/claimed-squat-free", tCarol, tagEngine{tag: "claimed-squat", author: tCarol}, "")
}
