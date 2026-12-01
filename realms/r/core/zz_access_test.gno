package core

// Engine access policy (I-19, access.gno, docs/mainnet/engine-access-policy.md):
// the policy matrix, licences, policy changes that leave existing
// collections alone, the duplicate-params refusal and the interplay with
// claim, supersede, deprecate and the admin. Every test uses its own art
// (tag) and its own engine paths.

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

var (
	pAuthor   = testutils.TestAddress("pol-author")
	pLicensee = testutils.TestAddress("pol-licensee")
	pStranger = testutils.TestAddress("pol-stranger")
)

// polArt is a 1% fee engine of its own art that accepts any params.
type polArt struct{ wpjFeeEngine }

func (polArt) ValidateParams(p string) error { return nil }

// polEngine registers and claims a polArt of pAuthor at gno.land/r/pol/<tag>
// and sets policy (every engine starts closed).
func polEngine(cur realm, tag, policy string) string {
	id := "gno.land/r/pol/" + tag
	register(cur, id, pAuthor, polArt{wpjFee("pol-"+tag, pAuthor)}, "")
	claim(cur, id, pAuthor)
	if policy != PolicyClosed {
		SetEnginePolicy(cross(cur), id, policy)
	}
	return id
}

func asAuthor(cur realm) { testing.SetRealm(testing.NewUserRealm(pAuthor)) }

func polSpec(id, params string) types.CollectionSpec {
	s := spec(2, 0)
	s.EngineID, s.Params = id, params
	return s
}

func polCreate(cur realm, id string, creator address, params string) string {
	s := polSpec(id, params)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return CreateCollection(cross(cur), creator, s)
}

// polRefused: CreateRefusal names the reason and CreateCollection aborts
// with it.
func polRefused(cur realm, t *testing.T, msg, id string, creator address, params string) {
	why := CreateRefusal(id, creator, params)
	if !strings.Contains(why, msg) {
		t.Fatalf("CreateRefusal(%s, %s, %q) = %q, want %q", id, creator.String(), params, why, msg)
	}
	s := polSpec(id, params)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, msg, func() { CreateCollection(cross(cur), creator, s) })
}

func hasAccess(t *testing.T, cid, access string) {
	if !strings.Contains(Collection(cid), `"access":"`+access+`"`) {
		t.Fatalf("collection %s: access %s expected in %s", cid, access, Collection(cid))
	}
}

func feeOf(cid string) int64 {
	_, bps := EngineFee(cid)
	return bps
}

func TestAccessPolicyMatrix(cur realm, t *testing.T) {
	setup(cur)
	creators := []address{pAuthor, pLicensee, pStranger}
	cases := []struct {
		policy, refusal string
		want            []string // access per creator, "" = refused
	}{
		{PolicyClosed, " is closed: only its author " + pAuthor.String(), []string{AccessAuthor, "", ""}},
		{PolicyLicensed, " holds no licence from its author", []string{AccessAuthor, AccessLicence, ""}},
		{PolicyOpen, "", []string{AccessAuthor, AccessOpen, AccessOpen}},
	}
	for _, c := range cases {
		id := polEngine(cur, "matrix-"+c.policy, c.policy)
		uassert.Equal(t, c.policy, EnginePolicy(id))
		uassert.True(t, strings.Contains(Engine(id), `"policy":"`+c.policy+`","licences":0`))
		// the licensee holds a licence under every policy; only "licensed" reads it
		asAuthor(cur)
		GrantLicence(cross(cur), id, pLicensee, 5, LicenceFeeDefault)
		for i, who := range creators {
			if c.want[i] == "" {
				polRefused(cur, t, c.refusal, id, who, "")
				continue
			}
			uassert.Equal(t, "", CreateRefusal(id, who, ""))
			cid := polCreate(cur, id, who, "")
			hasAccess(t, cid, c.want[i])
			want := int64(100) // the manifest fee
			if who == pAuthor {
				want = 0
			}
			uassert.Equal(t, want, feeOf(cid))
		}
		used := `"used":0`
		if c.policy == PolicyLicensed {
			used = `"used":1`
		}
		uassert.True(t, strings.Contains(Licence(id, pLicensee), `"maxCollections":5,`+used+`,"feeBps":-1`))
		uassert.True(t, strings.Contains(Engine(id), `"licences":1`))
	}
}

func TestLicenceGrantRevokeLimits(cur realm, t *testing.T) {
	setup(cur)
	id := polEngine(cur, "licence", PolicyLicensed)

	testing.SetRealm(testing.NewUserRealm(pStranger))
	uassert.AbortsContains(t, cur, "only the engine's author", func() { GrantLicence(cross(cur), id, pLicensee, 1, -1) })
	asAuthor(cur)
	uassert.AbortsContains(t, cur, "needs no licence", func() { GrantLicence(cross(cur), id, pAuthor, 1, -1) })
	uassert.AbortsContains(t, cur, "maxCollections must be 1..1000", func() { GrantLicence(cross(cur), id, pLicensee, 0, -1) })
	uassert.AbortsContains(t, cur, "maxCollections must be", func() {
		GrantLicence(cross(cur), id, pLicensee, MaxLicenceCollections+1, -1)
	})
	uassert.AbortsContains(t, cur, "licence feeBps", func() { GrantLicence(cross(cur), id, pLicensee, 1, -2) })
	uassert.AbortsContains(t, cur, "licence feeBps", func() { GrantLicence(cross(cur), id, pLicensee, 1, EngineFeeCapBps+1) })
	uassert.AbortsContains(t, cur, "invalid licence holder", func() { GrantLicence(cross(cur), id, address("g1nope"), 1, -1) })
	uassert.Equal(t, "null", Licence(id, pLicensee))
	uassert.False(t, Licensed(id, pLicensee))

	// two collections at a 2.5% licence fee, then used up
	GrantLicence(cross(cur), id, pLicensee, 2, 250)
	uassert.True(t, Licensed(id, pLicensee))
	a := polCreate(cur, id, pLicensee, "")
	b := polCreate(cur, id, pLicensee, "")
	polRefused(cur, t, "is used up (2/2 collections)", id, pLicensee, "")
	uassert.False(t, Licensed(id, pLicensee))
	uassert.Equal(t, int64(250), feeOf(a))

	// a new grant raises the limit and lowers the fee: the used count stays,
	// collections already created keep their fee
	asAuthor(cur)
	uassert.AbortsContains(t, cur, "at least the 2 collections", func() { GrantLicence(cross(cur), id, pLicensee, 1, 0) })
	asAuthor(cur)
	GrantLicence(cross(cur), id, pLicensee, 3, 0)
	uassert.True(t, strings.Contains(Licence(id, pLicensee), `"holder":"`+pLicensee.String()+`","maxCollections":3,"used":2,"feeBps":0`))
	c := polCreate(cur, id, pLicensee, "")
	uassert.Equal(t, int64(250), feeOf(b))
	uassert.Equal(t, int64(0), feeOf(c))

	// a default-fee licence pays the manifest fee
	asAuthor(cur)
	GrantLicence(cross(cur), id, pStranger, 1, LicenceFeeDefault)
	d := polCreate(cur, id, pStranger, "")
	uassert.Equal(t, int64(100), feeOf(d))

	// revoke: no new collections, the licence's collections go on (a Draft
	// still launches and snapshots its licence fee)
	asAuthor(cur)
	RevokeLicence(cross(cur), id, pLicensee)
	uassert.AbortsContains(t, cur, "holds no licence on", func() { RevokeLicence(cross(cur), id, pLicensee) })
	polRefused(cur, t, "holds no licence", id, pLicensee, "")
	hasAccess(t, a, AccessLicence)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), a, wpjOpen(runtime.ChainHeight()))
	uassert.True(t, strings.Contains(Collection(a), `"engineFeeBps":250`))
	testing.SetRealm(testing.NewUserRealm(pStranger))
	uassert.AbortsContains(t, cur, "only the engine's author", func() { RevokeLicence(cross(cur), id, pStranger) })

	// paging in holder order
	asAuthor(cur)
	GrantLicence(cross(cur), id, tAlice, 1, -1)
	GrantLicence(cross(cur), id, tBob, 1, -1)
	uassert.True(t, strings.Contains(Engine(id), `"policy":"licensed","licences":3`))
	uassert.Equal(t, 2, strings.Count(Licences(id, 0, 2), `"holder"`))
	uassert.Equal(t, 1, strings.Count(Licences(id, 2, 2), `"holder"`))
	uassert.Equal(t, "[]", Licences(id, 3, 2))

	// the per-engine bound: a new holder is refused at the cap, an update is not
	rec := mustEngine(id)
	saved := rec.licences
	rec.licences = MaxLicencesPerEngine
	asAuthor(cur)
	uassert.AbortsContains(t, cur, "engine has 1000 licences", func() { GrantLicence(cross(cur), id, tCarol, 1, -1) })
	GrantLicence(cross(cur), id, tAlice, 2, -1)
	rec.licences = saved

	// a deprecated engine takes no new grant; revoking still works
	asAuthor(cur)
	DeprecateEngine(cross(cur), id)
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { GrantLicence(cross(cur), id, tCarol, 1, -1) })
	RevokeLicence(cross(cur), id, tBob)
	uassert.True(t, strings.Contains(Engine(id), `"licences":2`))
}

// I-19: the policy is judged at creation only.
func TestPolicyChangeKeepsExistingCollections(cur realm, t *testing.T) {
	setup(cur)
	id := polEngine(cur, "change", PolicyOpen)
	draft := polCreate(cur, id, pStranger, "")
	running := polCreate(cur, id, pStranger, "")
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), running, wpjOpen(h))

	asAuthor(cur)
	SetEnginePolicy(cross(cur), id, PolicyClosed)
	polRefused(cur, t, "is closed", id, pStranger, "")
	// the Draft made while open still launches, the running sale mints
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), draft, wpjOpen(runtime.ChainHeight()))
	skip(2)
	mintTo(cur, running, tAlice, 1)
	hasAccess(t, draft, AccessOpen)
	hasAccess(t, running, AccessOpen)
	uassert.Equal(t, int64(100), feeOf(draft))

	// the author never needs a licence; bad values and strangers are refused
	asAuthor(cur)
	SetEnginePolicy(cross(cur), id, PolicyLicensed)
	hasAccess(t, polCreate(cur, id, pAuthor, ""), AccessAuthor)
	asAuthor(cur)
	uassert.AbortsContains(t, cur, "policy must be", func() { SetEnginePolicy(cross(cur), id, "public") })
	uassert.AbortsContains(t, cur, "policy must be", func() { SetEnginePolicy(cross(cur), id, "") })
	testing.SetRealm(testing.NewUserRealm(pStranger))
	uassert.AbortsContains(t, cur, "only the engine's author", func() { SetEnginePolicy(cross(cur), id, PolicyOpen) })
	// the admin has no policy power: not the author, and no op for it
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "only the engine's author", func() { SetEnginePolicy(cross(cur), id, PolicyOpen) })
	uassert.AbortsContains(t, cur, "only the engine's author", func() { GrantLicence(cross(cur), id, tAdmin, 1, -1) })
	uassert.AbortsContains(t, cur, "unknown op", func() { ProposeOp(cross(cur), "engine.policy", id) })
	uassert.Equal(t, PolicyLicensed, EnginePolicy(id))
}

func TestDuplicateParamsRefused(cur realm, t *testing.T) {
	setup(cur)
	id := polEngine(cur, "dup", PolicyOpen)
	first := polCreate(cur, id, pStranger, "v=1")
	uassert.Equal(t, first, ParamsTaken(id, "v=1"))
	uassert.Equal(t, "", ParamsTaken(id, "v=2"))
	held := "with these params already backs collection " + first + " of another creator"
	polRefused(cur, t, held, id, pLicensee, "v=1")
	polRefused(cur, t, held, id, pAuthor, "v=1") // the engine's author too

	// the same creator may use them again (a corrected Draft, a second edition)
	polCreate(cur, id, pStranger, "v=1")
	uassert.Equal(t, first, ParamsTaken(id, "v=1"))
	// byte-identical only: another spelling is other params
	polCreate(cur, id, pLicensee, "v=01")
	// empty params (the engine's defaults) are never held
	polCreate(cur, id, pLicensee, "")
	polCreate(cur, id, pAuthor, "")
	uassert.Equal(t, "", ParamsTaken(id, ""))
	// the same params on another engine are free
	polCreate(cur, polEngine(cur, "dup2", PolicyOpen), pLicensee, "v=1")

	// the hold follows the first collection's current creator
	testing.SetRealm(testing.NewUserRealm(pStranger))
	TransferCreator(cross(cur), first, pLicensee)
	testing.SetRealm(testing.NewUserRealm(pLicensee))
	AcceptCreator(cross(cur), first)
	polCreate(cur, id, pLicensee, "v=1")
	polRefused(cur, t, "already backs collection "+first, id, pStranger, "v=1")

	// a closed engine: the author reuses its own params freely; the policy
	// refusal comes before the params check
	cl := polEngine(cur, "dup-closed", PolicyClosed)
	polCreate(cur, cl, pAuthor, "v=1")
	polCreate(cur, cl, pAuthor, "v=1")
	polRefused(cur, t, "is closed", cl, pStranger, "v=1")
}

func TestPolicyClaimSupersedeDeprecate(cur realm, t *testing.T) {
	setup(cur)
	// a registration starts closed and unclaimed; nothing changes before the claim
	const id = "gno.land/r/pol/unclaimed"
	register(cur, id, pAuthor, polArt{wpjFee("pol-unclaimed", pAuthor)}, "")
	uassert.Equal(t, PolicyClosed, EnginePolicy(id))
	uassert.True(t, strings.Contains(Engine(id), `"collections":0,"policy":"closed","licences":0}`))
	asAuthor(cur)
	uassert.AbortsContains(t, cur, "not claimed", func() { SetEnginePolicy(cross(cur), id, PolicyOpen) })
	uassert.AbortsContains(t, cur, "not claimed", func() { GrantLicence(cross(cur), id, pLicensee, 1, -1) })
	uassert.Equal(t, "engine is not claimed by its author yet", CreateRefusal(id, pAuthor, ""))
	uassert.Equal(t, "unknown engine gno.land/r/pol/none", CreateRefusal("gno.land/r/pol/none", pAuthor, ""))
	uassert.PanicsContains(t, cur, "unknown engine", func() { EnginePolicy("gno.land/r/pol/none") })
	uassert.PanicsContains(t, cur, "unknown engine", func() { Licences("gno.land/r/pol/none", 0, 1) })

	// an open squat superseded by the author's reservation-backed registration:
	// it backs nothing and can no longer be configured; the winner starts closed
	const tag = "pol-sup"
	salt := strings.Repeat("p", 40)
	reserve(cur, pAuthor, tagFP(tag), salt)
	skip(1)
	const squat = "gno.land/r/polsquat/sup"
	register(cur, squat, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
	claimOpen(cur, squat, tSquatter)
	cid := polCreate(cur, squat, pStranger, "")
	const ours = "gno.land/r/pol/sup"
	register(cur, ours, pAuthor, tagEngine{tag: tag, author: pAuthor}, salt)
	uassert.Equal(t, EngineSuperseded, EngineStatus(squat))
	uassert.Equal(t, PolicyOpen, EnginePolicy(squat))
	testing.SetRealm(testing.NewUserRealm(tSquatter))
	uassert.AbortsContains(t, cur, "superseded by "+ours, func() { SetEnginePolicy(cross(cur), squat, PolicyClosed) })
	uassert.AbortsContains(t, cur, "superseded by "+ours, func() { GrantLicence(cross(cur), squat, pLicensee, 1, -1) })
	polRefused(cur, t, "superseded by "+ours, squat, pStranger, "")
	claim(cur, ours, pAuthor)
	uassert.Equal(t, PolicyClosed, EnginePolicy(ours))
	polRefused(cur, t, "is closed", ours, pStranger, "")
	hasAccess(t, cid, AccessOpen)

	// deprecated: refused for everyone, the author included; no policy change
	dep := polEngine(cur, "deprecated", PolicyOpen)
	asAuthor(cur)
	DeprecateEngine(cross(cur), dep)
	uassert.AbortsContains(t, cur, "engine is deprecated", func() { SetEnginePolicy(cross(cur), dep, PolicyClosed) })
	polRefused(cur, t, "engine is deprecated", dep, pAuthor, "")
	polRefused(cur, t, "engine is deprecated", dep, pStranger, "")

	// a paused create scope shows in CreateRefusal (the pause record is set
	// directly: other tests already spent the scope's budget)
	open := polEngine(cur, "paused", PolicyOpen)
	saved := pauses.Get("create")
	pauses.Set("create", &pauseRecord{until: runtime.ChainHeight() + 1})
	uassert.Equal(t, "paused: create", CreateRefusal(open, pStranger, ""))
	if saved != nil {
		pauses.Set("create", saved)
	} else {
		pauses.Remove("create")
	}
	uassert.Equal(t, "", CreateRefusal(open, pStranger, ""))
}
