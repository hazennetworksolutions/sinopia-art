package core

// Randomized invariant driver over core alone (sinopia4, mainnet plan §3.2
// WP-C acceptance): seeded and deterministic. It mixes fair (2/2 beacon)
// and open collections on an SVG engine and on a media engine, fingerprint
// reservations raced by squatters, and payee.deny ops. revive() does not
// roll state back in test mode, so every step runs only actions the model
// calls valid. After every step, for the touched collection:
//
//	I-5  minted <= maxSupply and == the model
//	I-9  MintedBy exact before Final, -1 after
//	I-10 Final at most once (model == chain), badge == reveal set, VerifyProvenance
//	I-11 ownership on chain == model
//	I-15 every TokenURI is a placeholder/SVG/PNG data URI or an ipfs:// CIDv1
//	I-17 an open collection: no reserve, no commitment, badge "open", never fair
//	I-20 every token's FirstOwner == the model's mint recipient (transfers and
//	     burns do not change it); a soulbound collection's tokens never move
//	     (every TransferFrom/Approve is refused, moves stay 0, owner == first
//	     owner until its owner burns it)
//
// and globally: I-14 (no live record of another author on a reserved
// fingerprint; a reservation-backed registration beats a squat registered
// after its commit and never one registered before it, WP-J J-3), I-18 (the
// deny set never shrinks). A second phase (runAccess) drives the engine
// access policy (I-19) against a model: random policy changes, licence
// grants and revokes, create attempts by the author, licensees and
// strangers with colliding params, and launches of Drafts made under an
// earlier policy. Failures name seed and step.

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

const invSteps = 120

var invActors = []address{tAlice, tBob, tCarol, testutils.TestAddress("dave")}

type invRng struct{ s uint64 }

func (r *invRng) next() uint64 { // splitmix64
	r.s += 0x9e3779b97f4a7c15
	z := r.s
	z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9
	z = (z ^ (z >> 27)) * 0x94d049bb133111eb
	return z ^ (z >> 31)
}

func (r *invRng) n(k int) int { return int(r.next() % uint64(k)) }

type invColl struct {
	cid                   string
	open                  bool
	params                string // "" for the SVG engine, else the media engine's params
	supply, minted        int64
	committed             bool
	creatorRev, beaconRev bool
	final                 bool
	soulbound             bool
	owners                map[int64]address
	first                 map[int64]address
	burned                map[int64]bool
	mints                 map[address]int64
}

type invDriver struct {
	t       *testing.T
	seed    uint64
	step    int
	r       *invRng
	colls   []*invColl
	denied  int64
	engines int
}

func (d *invDriver) fail(msg string) {
	d.t.Fatalf("seed %d step %d: %s", d.seed, d.step, msg)
}

func (d *invDriver) create(cur realm) {
	c := &invColl{supply: int64(1 + d.r.n(6)), owners: map[int64]address{}, mints: map[address]int64{},
		first: map[int64]address{}, burned: map[int64]bool{}}
	s := spec(c.supply, 500)
	if len(d.colls)%3 == 1 { // every third collection, without a draw (seeds keep their paths)
		c.soulbound = true
		s.Soulbound, s.RoyaltyBps = true, 0
	}
	if d.r.n(2) == 0 {
		mediaSetup(cur)
		c.params = []string{"png", "svg", "ipfs", "none", "bad"}[d.r.n(5)]
		s.EngineID, s.Params = tMediaEngine, c.params
	}
	setup(cur)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	c.cid = CreateCollection(cross(cur), tCreator, s)
	c.open = d.r.n(3) == 0
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	if c.open {
		Launch(cross(cur), c.cid, types.LaunchSpec{StartHeight: h + 5, EndHeight: h + 60, Mode: types.ModeOpen})
	} else {
		Launch(cross(cur), c.cid, types.LaunchSpec{
			StartHeight: h + 5, EndHeight: h + 60, RevealWindow: RevealWindowMin,
			CreatorCommit: commitFor(c.cid, roleCreator, secretFor(c.cid)), UseBeacon: true,
		})
	}
	d.colls = append(d.colls, c)
}

func (d *invDriver) act(cur realm, c *invColl) {
	h := runtime.ChainHeight()
	info := Info(c.cid)
	st := info.State
	switch {
	case !c.open && !c.committed && c.minted == 0 && (st == types.StateScheduled || st == types.StateMinting):
		beaconCommit(cur, c.cid)
		c.committed = true
	case st == types.StateMinting && (c.open || c.committed) && c.minted < c.supply:
		n := int64(1 + d.r.n(3))
		if n > c.supply-c.minted {
			n = c.supply - c.minted
		}
		to := invActors[d.r.n(len(invActors))]
		first, last := mintTo(cur, c.cid, to, n)
		for tid := first; tid <= last; tid++ {
			c.owners[tid] = to
			c.first[tid] = to
		}
		c.mints[to] += n
		c.minted += n
	case st == types.StateClosed && c.minted > 0 && !c.open && !c.creatorRev && !c.beaconRev &&
		h < info.RevealDeadline-BeaconGraceBlocks && d.r.n(3) > 0:
		testing.SetRealm(testing.NewUserRealm(tCreator))
		RevealCreatorSecret(cross(cur), c.cid, secretFor(c.cid))
		c.creatorRev = true
	case st == types.StateClosed && c.minted > 0 && !c.open && !c.beaconRev && h <= info.RevealDeadline &&
		(c.creatorRev || h >= info.RevealDeadline-BeaconGraceBlocks):
		testing.SetRealm(testing.NewUserRealm(tBeacon))
		RevealBeaconSecret(cross(cur), c.cid, beaconSecretFor(c.cid))
		c.beaconRev = true
		c.final = true
	case st == types.StateClosed && c.minted > 0 && (c.open || h > info.RevealDeadline):
		testing.SetRealm(testing.NewUserRealm(invActors[d.r.n(len(invActors))]))
		Finalize(cross(cur), c.cid)
		c.final = true
	case st == types.StateFinal && c.minted > 0 && c.soulbound:
		tid := int64(1 + d.r.n(int(c.minted)))
		if c.burned[tid] {
			skip(1)
			return
		}
		from := c.owners[tid]
		testing.SetRealm(testing.NewUserRealm(from))
		switch d.r.n(3) {
		case 0:
			uassert.AbortsContains(d.t, cur, "non-transferable", func() {
				TransferFrom(cross(cur), c.cid, from, invActors[d.r.n(len(invActors))], itoa(tid))
			})
		case 1:
			uassert.AbortsContains(d.t, cur, "non-transferable", func() {
				Approve(cross(cur), c.cid, invActors[d.r.n(len(invActors))], itoa(tid))
			})
		default:
			Burn(cross(cur), c.cid, itoa(tid))
			c.burned[tid] = true
			delete(c.owners, tid)
		}
	case st == types.StateFinal && c.minted > 0:
		tid := int64(1 + d.r.n(int(c.minted)))
		from := c.owners[tid]
		to := invActors[d.r.n(len(invActors))]
		if to == from {
			to = tBeacon // never an actor: a fresh owner
		}
		testing.SetRealm(testing.NewUserRealm(from))
		TransferFrom(cross(cur), c.cid, from, to, itoa(tid))
		c.owners[tid] = to
	default:
		skip(int64(1 + d.r.n(40)))
	}
}

// race: an author reserves new art; a squatter registers the same art (and
// claims it) before the commitment, after it, or not at all. A squat after
// the commit is superseded by the author's reserved registration (I-14); a
// squat registered before it blocks it and stays live (WP-J J-3: a
// reservation never beats an earlier record).
func (d *invDriver) race(cur realm) {
	d.engines++
	tag := "inv-" + itoa(int64(d.seed)) + "-" + itoa(int64(d.engines))
	author := invActors[d.r.n(len(invActors))]
	salt := strings.Repeat("r", 32) + tag
	squat := "gno.land/r/inv/squat/" + tag
	ours := "gno.land/r/inv/ours/" + tag
	when := d.r.n(3) // 0 squat before the commit, 1 after, 2 none
	if when == 0 {
		register(cur, squat, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
		claim(cur, squat, tSquatter)
		skip(1)
	}
	reserve(cur, author, tagFP(tag), salt)
	skip(1)
	if when == 1 {
		register(cur, squat, tSquatter, tagEngine{tag: tag, author: tSquatter}, "")
		claim(cur, squat, tSquatter)
	}
	if when == 0 {
		abortsRegister(cur, d.t, "same art as "+squat, ours, author, tagEngine{tag: tag, author: author}, salt)
		if EngineStatus(squat) != EngineUnverified {
			d.fail("J-3 squat " + squat + " registered before the commit was superseded")
		}
		return
	}
	register(cur, ours, author, tagEngine{tag: tag, author: author}, salt)
	if engines.Has(squat) && EngineStatus(squat) != EngineSuperseded {
		d.fail("squat " + squat + " not superseded")
	}
	if EngineStatus(ours) != EngineUnclaimed {
		d.fail("reserved registration not live")
	}
}

func (d *invDriver) check(c *invColl) {
	info := Info(c.cid)
	if info.Minted != c.minted || info.Minted > info.MaxSupply {
		d.fail("I-5 minted " + itoa(info.Minted) + " model " + itoa(c.minted))
	}
	final := info.State == types.StateFinal
	if final != c.final {
		d.fail("I-10 final on chain " + boolStr(final) + " model " + boolStr(c.final))
	}
	for _, a := range invActors {
		got := MintedBy(c.cid, a)
		want := c.mints[a]
		if final {
			want = -1
		}
		if got != want {
			d.fail("I-9 MintedBy " + a.String() + " " + itoa(got) + " want " + itoa(want))
		}
	}
	if info.Soulbound != c.soulbound {
		d.fail("I-20 soulbound flag")
	}
	for tid, f := range c.first {
		if FirstOwner(c.cid, itoa(tid)) != f {
			d.fail("I-20 first owner of " + itoa(tid))
		}
		if c.soulbound && TokenMoves(c.cid, itoa(tid)) != 0 {
			d.fail("I-20 a soulbound token moved: " + itoa(tid))
		}
		if c.soulbound && !c.burned[tid] && c.owners[tid] != f {
			d.fail("I-20 soulbound owner != first owner: " + itoa(tid))
		}
	}
	for tid, owner := range c.owners {
		got, err := OwnerOf(c.cid, itoa(tid))
		if err != nil || got != owner {
			d.fail("I-11 owner of " + itoa(tid))
		}
		uri, _ := TokenURI(c.cid, itoa(tid))
		if !(strings.HasPrefix(uri, "data:image/svg+xml;base64,") || strings.HasPrefix(uri, "data:image/png;base64,") ||
			strings.HasPrefix(uri, "ipfs://b")) {
			d.fail("I-15 TokenURI " + uri[:20])
		}
		if final && c.params == "png" && !strings.HasPrefix(uri, "data:image/png;base64,") {
			d.fail("media png not served")
		}
	}
	if c.open {
		if info.Reserved != 0 || !strings.Contains(Provenance(c.cid), `"creatorCommit":"","beaconCommit":""`) {
			d.fail("I-17 open collection with reserve or commitment")
		}
		if final && (info.Badge != BadgeOpen || FairLaunch(c.cid) || !VerifyProvenance(c.cid)) {
			d.fail("I-17 open badge/fair")
		}
		return
	}
	if !final {
		return
	}
	want := BadgeFallback
	switch {
	case c.creatorRev && c.beaconRev:
		want = BadgeBoth
	case c.creatorRev:
		want = BadgeCreatorOnly
	case c.beaconRev:
		want = BadgeBeaconOnly
	}
	if info.Badge != want || !VerifyProvenance(c.cid) || FairLaunch(c.cid) != (want == BadgeBoth || want == BadgeBeaconOnly) {
		d.fail("I-10 badge " + info.Badge + " want " + want)
	}
	if Salt(c.cid) == "" || Salt(c.cid) != info.Salt {
		d.fail("typed salt")
	}
}

func (d *invDriver) checkGlobal() {
	for _, r := range reservedFingerprints {
		fp := r.fingerprint
		byFingerprint.Iterate(fp+":", fp+";", func(k string, _ any) bool {
			rec := mustEngine(k[len(fp)+1:])
			if !rec.deprecated && !rec.superseded && rec.manifest.Author != r.author {
				d.fail("I-14 live record of another author on reserved " + r.name)
			}
			return false
		})
	}
	if deniedCount < d.denied {
		d.fail("I-18 deny set shrank")
	}
	d.denied = deniedCount
}

func runInvariants(cur realm, t *testing.T, seed uint64) {
	mediaSetup(cur)
	d := &invDriver{t: t, seed: seed, r: &invRng{s: seed}, denied: deniedCount}
	for d.step = 0; d.step < invSteps; d.step++ {
		k := d.r.n(20)
		switch {
		case k == 0 || len(d.colls) == 0:
			d.create(cur)
		case k == 1:
			d.race(cur)
		case k == 2:
			skip(int64(200 + d.r.n(1200))) // long jumps: grace periods and fallbacks
		default:
			c := d.colls[d.r.n(len(d.colls))]
			d.act(cur, c)
			d.check(c)
		}
		d.checkGlobal()
	}
	finals, opens, media, minted, soul, soulFinal := 0, 0, 0, int64(0), 0, 0
	for _, c := range d.colls {
		d.check(c)
		if c.soulbound {
			soul++
			if c.final {
				soulFinal++
			}
		}
		if c.final {
			finals++
		}
		if c.open {
			opens++
		}
		if c.params != "" {
			media++
		}
		minted += c.minted
	}
	println("driver seed", seed, "collections", len(d.colls), "final", finals, "open", opens, "media", media,
		"minted", minted, "races", d.engines, "soulbound", soul, "soulbound final", soulFinal)
	if finals == 0 || opens == 0 || media == 0 || d.engines == 0 || soulFinal == 0 {
		t.Fatalf("seed %d: driver did not cover every kind", seed)
	}
	runAccess(cur, t, seed)
}

// --- I-19 access policy phase -------------------------------------------------

const accSteps = 160

type accLic struct{ max, used, fee int64 }

type accColl struct {
	cid, creator, params, access string
	fee                          int64 // expected EngineFee before Launch
	launched                     bool
}

type accModel struct {
	id      string
	author  address
	policy  string
	lics    map[address]*accLic
	holder  map[string]address // non-empty params -> creator of the first collection (no creator transfers here)
	colls   []*accColl
	counts  map[string]int // access kind / "refused" / "launched-after-change" -> count
	changes int            // policy changes and revokes so far
}

// accExpect is the model's verdict for creator with params: the access
// kind, or "" and a substring of the refusal.
func (m *accModel) expect(creator address, params string) (string, string) {
	access := ""
	switch {
	case creator == m.author:
		access = AccessAuthor
	case m.policy == PolicyOpen:
		access = AccessOpen
	case m.policy == PolicyLicensed:
		l := m.lics[creator]
		if l == nil {
			return "", "holds no licence"
		}
		if l.used >= l.max {
			return "", "is used up"
		}
		access = AccessLicence
	default:
		return "", "is closed"
	}
	if h, ok := m.holder[params]; ok && params != "" && h != creator {
		return "", "already backs collection"
	}
	return access, ""
}

func runAccess(cur realm, t *testing.T, seed uint64) {
	setup(cur)
	r := &invRng{s: seed ^ 0xACCE55}
	m := &accModel{
		id:     "gno.land/r/inv/access/seed" + itoa(int64(seed)),
		author: testutils.TestAddress("inv-acc-author"),
		policy: PolicyClosed,
		lics:   map[address]*accLic{},
		holder: map[string]address{},
		counts: map[string]int{},
	}
	register(cur, m.id, m.author, polArt{wpjFee("inv-acc-"+itoa(int64(seed)), m.author)}, "")
	claim(cur, m.id, m.author)
	creators := append([]address{m.author}, invActors...)
	params := []string{"", "", "a", "b", "c"}
	fail := func(step int, msg string) { t.Fatalf("access seed %d step %d: %s", seed, step, msg) }
	for step := 0; step < accSteps; step++ {
		testing.SetRealm(testing.NewUserRealm(m.author))
		k := r.n(10)
		switch {
		case k == 0:
			p := []string{PolicyClosed, PolicyLicensed, PolicyOpen}[r.n(3)]
			SetEnginePolicy(cross(cur), m.id, p)
			m.policy = p
			m.changes++
		case k <= 2:
			who := invActors[r.n(len(invActors))]
			max, fee := int64(1+r.n(3)), []int64{LicenceFeeDefault, 0, 300}[r.n(3)]
			if l := m.lics[who]; l != nil && max < l.used {
				uassert.AbortsContains(t, cur, "must be at least the", func() { GrantLicence(cross(cur), m.id, who, max, fee) })
				break
			}
			GrantLicence(cross(cur), m.id, who, max, fee)
			if l := m.lics[who]; l != nil {
				l.max, l.fee = max, fee
			} else {
				m.lics[who] = &accLic{max: max, fee: fee}
			}
		case k == 3:
			who := invActors[r.n(len(invActors))]
			if m.lics[who] == nil {
				uassert.AbortsContains(t, cur, "holds no licence", func() { RevokeLicence(cross(cur), m.id, who) })
				break
			}
			RevokeLicence(cross(cur), m.id, who)
			delete(m.lics, who)
			m.changes++
		case k == 4:
			// a Draft made under an earlier policy still launches (I-19)
			var c *accColl
			for _, x := range m.colls {
				if !x.launched {
					c = x
					break
				}
			}
			if c == nil {
				break
			}
			testing.SetRealm(testing.NewCodeRealm(tMinter))
			Launch(cross(cur), c.cid, openSpec(runtime.ChainHeight()+2, runtime.ChainHeight()+50))
			c.launched = true
			if m.changes > 0 {
				m.counts["launched-after-change"]++
			}
		default:
			who := creators[r.n(len(creators))]
			p := params[r.n(len(params))]
			access, why := m.expect(who, p)
			got := CreateRefusal(m.id, who, p)
			if (got == "") != (access != "") || (why != "" && !strings.Contains(got, why)) {
				fail(step, "CreateRefusal "+who.String()+" "+p+" = "+got+", model: "+access+why)
			}
			if access == "" {
				polRefused(cur, t, why, m.id, who, p)
				m.counts["refused"]++
				break
			}
			cid := polCreate(cur, m.id, who, p)
			fee := int64(100)
			switch {
			case access == AccessAuthor:
				fee = 0
			case access == AccessLicence:
				l := m.lics[who]
				l.used++
				if l.fee != LicenceFeeDefault {
					fee = l.fee
				}
			}
			if _, ok := m.holder[p]; !ok && p != "" {
				m.holder[p] = who
			}
			m.colls = append(m.colls, &accColl{cid: cid, creator: who.String(), params: p, access: access, fee: fee})
			m.counts[access]++
		}
		// after every step: the policy, every licence and every collection
		if EnginePolicy(m.id) != m.policy {
			fail(step, "policy "+EnginePolicy(m.id)+" model "+m.policy)
		}
		for _, who := range invActors {
			l := m.lics[who]
			if l == nil {
				if Licence(m.id, who) != "null" || Licensed(m.id, who) {
					fail(step, "licence of "+who.String()+" should not exist")
				}
				continue
			}
			want := `"maxCollections":` + itoa(l.max) + `,"used":` + itoa(l.used) + `,"feeBps":` + itoa(l.fee)
			if !strings.Contains(Licence(m.id, who), want) || l.used > l.max || Licensed(m.id, who) != (l.used < l.max) {
				fail(step, "licence of "+who.String()+" "+Licence(m.id, who)+" model "+want)
			}
		}
		if !strings.Contains(Engine(m.id), `"licences":`+itoa(int64(len(m.lics)))+"}") {
			fail(step, "licence count")
		}
		for _, c := range m.colls {
			js := Collection(c.cid)
			if !strings.Contains(js, `"access":"`+c.access+`"`) || !strings.Contains(js, `"creator":"`+c.creator+`"`) {
				fail(step, "collection "+c.cid+" changed access/creator")
			}
			if !c.launched && feeOf(c.cid) != c.fee {
				fail(step, "collection "+c.cid+" fee "+itoa(feeOf(c.cid))+" model "+itoa(c.fee))
			}
			if c.params != "" && c.creator != m.holder[c.params].String() {
				fail(step, "params "+c.params+" back collections of two creators")
			}
		}
	}
	println("access seed", seed, "collections", len(m.colls), "author", m.counts[AccessAuthor],
		"licence", m.counts[AccessLicence], "open", m.counts[AccessOpen], "refused", m.counts["refused"],
		"launched after a change", m.counts["launched-after-change"])
	if m.counts[AccessAuthor] == 0 || m.counts[AccessLicence] == 0 || m.counts[AccessOpen] == 0 ||
		m.counts["refused"] == 0 || m.counts["launched-after-change"] == 0 {
		t.Fatalf("access seed %d: phase did not cover every kind", seed)
	}
}

func TestInvariantDriverV4_Seed1(cur realm, t *testing.T) { runInvariants(cur, t, 1) }
func TestInvariantDriverV4_Seed2(cur realm, t *testing.T) { runInvariants(cur, t, 0xC0FFEE) }

var _ = engine.KindSVG
