package market

// Randomized invariant driver (design §8.1, audit §7): seeded and
// deterministic, over core + mint/v1 + market/v1. A model tracks owners,
// approvals, listings and reveals; every step runs only actions the model
// calls valid (revive() does not roll state back in test mode), plus a few
// "must fail" probes that abort before any write. After every step:
//
//	I-3  mint/v1, market and core balances unchanged; the royalty sub-address is 0
//	I-4  every attached ugnot ends at a tracked address (sum of deltas == attached)
//	     and every party's delta is exactly the modelled split: protocol fee,
//	     engine-author fee (waived when the creator is the author), payees /
//	     royalty payees, seller proceeds + deposit return, buyer refund
//	I-5  minted <= maxSupply
//	I-8  chain liveness of every listing == model liveness; a dead listing
//	     never comes back (SA-L3) and cannot be bought
//	I-9  lifetime wallet cap (MintedBy exact before Final, -1 after)
//	I-10 Final at most once, badge == reveal set, VerifyProvenance, FairLaunch
//	     rule, creator reveal refused after a beacon-first reveal (SA-M1)
//	I-11 ownership on chain == model after Final
//	I-17 (sinopia4) open-mode collections are mixed in: no reserve, no
//	     beacon, finalized by anyone once Closed, badge "open", never fair
//	I-2  a trade pause never blocks Cancel
//
// This file runs last in the package; it configures the beacon (timelock)
// and leaves it set. Failures name seed and step.

import (
	"chain"
	"chain/banker"
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/grc721/v0"
	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const (
	driverSteps = 300
	graceBlocks = core.BeaconGraceBlocks
)

var (
	dBeacon  = testutils.TestAddress("driver-beacon")
	dActors  = []address{alice, bob, carol, testutils.TestAddress("dave"), testutils.TestAddress("erin")}
	mintAddr = chain.PackageAddress(mintPath)
)

type rng struct{ s uint64 }

func (r *rng) next() uint64 { // splitmix64
	r.s += 0x9e3779b97f4a7c15
	z := r.s
	z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9
	z = (z ^ (z >> 27)) * 0x94d049bb133111eb
	return z ^ (z >> 31)
}
func (r *rng) n(k int) int { return int(r.next() % uint64(k)) }

type mColl struct {
	cid                   string
	maker                 address // the collection's creator (sometimes the engine author)
	engBps                int64   // engine-author fee snapshot (0 when maker == author)
	supply, minted, price int64
	cap                   int64
	start, end, closeH    int64
	open                  bool // sinopia4 open mode (I-17)
	creatorRev, beaconRev bool
	beaconFirst, final    bool
	badge                 string
	mintedBy              map[address]int64
	owners                map[string]address // tid -> owner ("" = burned)
	tokApproved           map[string]bool    // tid -> market approved for this token
	allApproved           map[address]bool   // owner -> market approved for all
}

type mListing struct {
	id, cid, tid     string
	seller           address
	price, deposit   int64
	tokPath, allPath bool // which approval paths still back it
}

func (l *mListing) live() bool { return l.tokPath || l.allPath }

type driver struct {
	t        *testing.T
	seed     uint64
	step     int
	r        *rng
	colls    []*mColl
	listings map[string]*mListing // id -> listing (removed ones deleted)
	byToken  map[string]string    // cid:tid -> listing id
	tracked  []address
	count    map[string]int // actions actually executed, for the log
}

func TestInvariantDriver(cur realm, t *testing.T) {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	id := core.ProposeOp(cross(cur), core.OpBeacon, dBeacon.String())
	if core.CollectionCount() > 0 {
		skip(core.TimelockBlocks)
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), id)

	for _, seed := range []uint64{1, 2, 3} {
		d := &driver{t: t, seed: seed, r: &rng{s: seed}, listings: map[string]*mListing{}, byToken: map[string]string{}, count: map[string]int{}}
		d.tracked = append([]address{admin, treasury, creator, dBeacon}, dActors...)
		for d.step = 0; d.step < driverSteps; d.step++ {
			if d.step == driverSteps/2 {
				// CV-L2: the admin changes the deposit return mid-run; open
				// listings keep the amount pinned at List, new ones pin the new one
				d.setDeposit(cur, tokenDeposit+int64(seed)*1_000)
			}
			d.do(cur)
			d.checkAll()
		}
		// drain: let every collection reach Final, then check everything once more
		skip(2000)
		for _, c := range d.colls {
			if !c.final && c.minted > 0 && d.closed(c) {
				d.finalize(cur, c)
			}
		}
		d.checkAll()
		d.setDeposit(cur, tokenDeposit)
		keys := []string{"create", "createOpen", "createByAuthor", "mint", "engineFeePaid", "creatorReveal", "beaconAfter", "beaconFirst",
			"graceProbe", "finalize", "approve", "approveAll", "list", "buy", "depositReturn", "depositChange", "deadBuyProbe", "cancel",
			"transfer", "burn", "pauseCancel", "capProbe"}
		line := ""
		for _, k := range keys {
			line += " " + k + "=" + itoa(int64(d.count[k]))
		}
		t.Logf("seed %d: %d collections, %d open listings;%s", seed, len(d.colls), len(d.listings), line)
	}
}

// setDeposit runs the timelocked admin op listing.deposit.
func (d *driver) setDeposit(cur realm, amount int64) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	op := core.ProposeOp(cross(cur), core.OpListingDeposit, itoa(amount))
	skip(core.TimelockBlocks)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), op)
	if core.ListingDeposit() != amount {
		d.fail("listing.deposit did not apply")
	}
	d.count["depositChange"]++
}

func (d *driver) fail(msg string) {
	d.t.Fatalf("seed %d step %d: %s", d.seed, d.step, msg)
}

func hgt() int64 { return runtime.ChainHeight() }

func (d *driver) closed(c *mColl) bool {
	return c.minted == c.supply || hgt() > c.end
}

func (d *driver) deadline(c *mColl) int64 {
	ch := c.closeH
	if ch == 0 {
		ch = c.end
	}
	return ch + core.RevealWindowMin
}

// do picks one action; invalid picks fall through to a small skip.
func (d *driver) do(cur realm) {
	k := d.r.n(20)
	switch {
	case k == 0 && d.openColls() < 2:
		d.create(cur)
	case k <= 4 || (k >= 17 && d.pickColl(d.selling) != nil):
		d.mintSome(cur)
	case k <= 6:
		d.reveal(cur)
	case k == 7:
		d.approve(cur)
	case k == 8:
		d.approveAll(cur)
	case k <= 10:
		d.list(cur)
	case k <= 12:
		d.buy(cur)
	case k == 13:
		d.cancel(cur)
	case k == 14:
		d.transferOrBurn(cur)
	case k == 15:
		d.pauseCancel(cur)
	case k == 16 && d.pickColl(d.selling) == nil:
		skip(int64(200 + d.r.n(900)))
	default:
		skip(int64(1 + d.r.n(30)))
	}
}

func (d *driver) selling(c *mColl) bool {
	return hgt() <= c.end && c.minted < c.supply
}

func (d *driver) openColls() int {
	n := 0
	for _, c := range d.colls {
		// a sale that ended with no mint is abandoned (it can only be aborted)
		if !c.final && !(c.minted == 0 && hgt() > c.end) {
			n++
		}
	}
	return n
}

func (d *driver) create(cur realm) {
	supply := int64(3 + d.r.n(4))
	if d.r.n(3) == 0 {
		supply = 10 // allows a 1-token reserve
	}
	price := int64(0)
	if d.r.n(3) > 0 {
		price = int64(1000 * (1 + d.r.n(5)))
	}
	royalty := int64(d.r.n(11) * 100)
	// engine royalty: most collections are by another creator than the
	// genesis author (fee due), some by the author itself (no double charge)
	maker, engBps := creator, int64(genFeeBps)
	if d.r.n(4) == 0 {
		maker, engBps = admin, 0
		d.count["createByAuthor"]++
	}
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(maker))
	cid := mint.Create(cross(cur), "Driver", "DRV", "", genesisPath, "", supply, royalty,
		maker.String()+":7000,"+dActors[3].String()+":3000", maker.String()+":6000,"+bob.String()+":4000", "")
	c := &mColl{cid: cid, maker: maker, engBps: engBps, supply: supply, price: price, cap: int64(d.r.n(2) * 3),
		mintedBy: map[address]int64{}, owners: map[string]address{}, tokApproved: map[string]bool{}, allApproved: map[address]bool{}}
	c.start, c.end = hgt()+2, hgt()+2+int64(20+d.r.n(40))
	testing.SetRealm(testing.NewUserRealm(maker))
	mint.AddPhase(cross(cur), cid, "public", "", c.start, c.end, price, price, 0, 0, c.cap)
	c.open = d.r.n(4) == 0
	testing.SetRealm(testing.NewUserRealm(maker))
	if c.open {
		// open mode works with the platform beacon configured; it never uses it
		mint.Launch(cross(cur), cid, "", 0, false, "", "open")
	} else {
		mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", dSecret(cid, "c")), core.RevealWindowMin, true, "", "")
	}
	if _, bps := core.EngineFee(cid); bps != engBps {
		d.fail("engine fee snapshot of " + cid + " is " + itoa(bps) + ", model " + itoa(engBps))
	}
	if c.open {
		testing.SetRealm(testing.NewUserRealm(maker))
		uassert.AbortsContains(d.t, cur, "no creator reserve", func() { mint.Reserve(cross(cur), cid, 1) })
		d.colls = append(d.colls, c)
		d.count["create"]++
		d.count["createOpen"]++
		return
	}
	testing.SetRealm(testing.NewUserRealm(dBeacon))
	core.BeaconCommit(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "beacon", dSecret(cid, "b")))
	if supply == 10 {
		testing.SetRealm(testing.NewUserRealm(maker))
		mint.Reserve(cross(cur), cid, 1)
		c.minted, c.owners["1"] = 1, maker
	}
	d.colls = append(d.colls, c)
	d.count["create"]++
}

func dSecret(cid, role string) string { return strings.Repeat(role, 40) + "-driver-" + cid }

func (d *driver) mintSome(cur realm) {
	c := d.pickColl(d.selling)
	if c == nil {
		skip(int64(1 + d.r.n(5)))
		return
	}
	if hgt() < c.start {
		skip(c.start - hgt())
	}
	buyer := dActors[d.r.n(len(dActors))]
	n := int64(1 + d.r.n(3))
	if left := c.supply - c.minted; n > left {
		n = left
	}
	if c.cap > 0 {
		left := c.cap - c.mintedBy[buyer]
		if left <= 0 {
			// I-9 probe: over the cap is refused (no coins issued)
			testing.SetOriginSend(chain.Coins{{"ugnot", c.price}})
			testing.SetRealm(testing.NewUserRealm(buyer))
			uassert.AbortsContains(d.t, cur, "wallet cap", func() { mint.Mint(cross(cur), c.cid, 1, c.price, "") })
			d.count["capProbe"]++
			testing.SetOriginSend(chain.Coins{})
			return
		}
		if n > left {
			n = left
		}
	}
	attached := c.price*n + int64(d.r.n(3))*500
	before := d.snapshot()
	d.attach(mintAddr, attached)
	testing.SetRealm(testing.NewUserRealm(buyer))
	mint.Mint(cross(cur), c.cid, n, c.price, "")
	testing.SetOriginSend(chain.Coins{})
	d.checkConservation(before, attached, "mint")
	// exact primary split: protocol, engine author, payees 7000/3000, refund
	cost := c.price * n
	protocol := safe.BpsOf(cost, core.PrimaryFeeBps(c.cid))
	engine := safe.BpsOf(cost, c.engBps)
	shares := safe.SplitByBps(cost-protocol-engine, []types.Payee{{c.maker, 7000}, {dActors[3], 3000}})
	want := map[address]int64{}
	want[treasury] += protocol
	want[admin] += engine
	want[c.maker] += shares[0]
	want[dActors[3]] += shares[1]
	want[buyer] += attached - cost
	d.checkDeltas(before, want, "mint")
	if engine > 0 {
		d.count["engineFeePaid"]++
	}
	for i := int64(1); i <= n; i++ {
		c.owners[itoa(c.minted+i)] = buyer
	}
	c.minted += n
	d.count["mint"]++
	c.mintedBy[buyer] += n
	if c.minted == c.supply {
		c.closeH = hgt()
	}
}

func (d *driver) reveal(cur realm) {
	c := d.pickColl(func(c *mColl) bool { return !c.final && c.minted > 0 && d.closed(c) })
	if c == nil {
		skip(int64(1 + d.r.n(20)))
		return
	}
	if c.open {
		// I-17: no secrets; anyone finalizes as soon as the sale is Closed
		testing.SetRealm(testing.NewUserRealm(c.maker))
		uassert.AbortsContains(d.t, cur, "no secrets", func() {
			core.RevealCreatorSecret(cross(cur), c.cid, dSecret(c.cid, "c"))
		})
		d.finalize(cur, c)
		return
	}
	dl := d.deadline(c)
	switch {
	case hgt() > dl:
		d.finalize(cur, c)
	case !c.creatorRev && hgt() < dl-graceBlocks && d.r.n(4) > 0:
		testing.SetRealm(testing.NewUserRealm(c.maker))
		core.RevealCreatorSecret(cross(cur), c.cid, dSecret(c.cid, "c"))
		c.creatorRev = true
		d.count["creatorReveal"]++
	case !c.creatorRev && hgt() >= dl-graceBlocks:
		// SA-M1 probe: the creator may not reveal inside the grace period
		testing.SetRealm(testing.NewUserRealm(c.maker))
		uassert.AbortsContains(d.t, cur, "only the beacon may reveal now", func() {
			core.RevealCreatorSecret(cross(cur), c.cid, dSecret(c.cid, "c"))
		})
		d.count["graceProbe"]++
		if d.r.n(2) == 0 {
			testing.SetRealm(testing.NewUserRealm(dBeacon))
			core.RevealBeaconSecret(cross(cur), c.cid, dSecret(c.cid, "b"))
			c.beaconRev, c.beaconFirst = true, true
			d.count["beaconFirst"]++
			d.markFinal(c, core.BadgeBeaconOnly)
		}
	case c.creatorRev && !c.beaconRev && d.r.n(3) > 0:
		testing.SetRealm(testing.NewUserRealm(dBeacon))
		core.RevealBeaconSecret(cross(cur), c.cid, dSecret(c.cid, "b"))
		c.beaconRev = true
		d.count["beaconAfter"]++
		d.markFinal(c, core.BadgeBoth)
	default:
		skip(int64(graceBlocks / 2))
	}
}

func (d *driver) finalize(cur realm, c *mColl) {
	if c.open && c.minted < c.supply && hgt() <= c.end {
		skip(c.end - hgt() + 1) // drain: an open sale finalizes once it is Closed
	}
	if !c.open && hgt() <= d.deadline(c) {
		skip(d.deadline(c) - hgt() + 1)
	}
	testing.SetRealm(testing.NewUserRealm(dActors[d.r.n(len(dActors))]))
	core.Finalize(cross(cur), c.cid)
	badge := core.BadgeFallback
	if c.creatorRev {
		badge = core.BadgeCreatorOnly
	}
	if c.open {
		badge = core.BadgeOpen
	}
	d.count["finalize"]++
	d.markFinal(c, badge)
}

func (d *driver) markFinal(c *mColl, badge string) {
	if c.final {
		d.fail("I-10: collection " + c.cid + " finalized twice")
	}
	c.final, c.badge = true, badge
}

func (d *driver) pickColl(ok func(*mColl) bool) *mColl {
	var cands []*mColl
	for _, c := range d.colls {
		if ok(c) {
			cands = append(cands, c)
		}
	}
	if len(cands) == 0 {
		return nil
	}
	return cands[d.r.n(len(cands))]
}

// pickToken returns a live token of a Final collection.
func (d *driver) pickToken() (*mColl, string, address) {
	c := d.pickColl(func(c *mColl) bool { return c.final })
	if c == nil {
		return nil, "", ""
	}
	for i := 0; i < 4; i++ {
		tid := itoa(int64(1 + d.r.n(int(c.minted))))
		if o := c.owners[tid]; o != "" {
			return c, tid, o
		}
	}
	return nil, "", ""
}

func (d *driver) approve(cur realm) {
	c, tid, owner := d.pickToken()
	if c == nil {
		return
	}
	to := marketAddr
	if d.r.n(3) == 0 {
		to = address("") // revoke
	}
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(owner))
	core.Approve(cross(cur), c.cid, to, tid)
	c.tokApproved[tid] = to == marketAddr
	d.count["approve"]++
	if l := d.listingOf(c.cid, tid); l != nil {
		l.tokPath = false // any Approve of the token ends a per-token listing (SA-L3)
	}
}

func (d *driver) approveAll(cur realm) {
	c, _, owner := d.pickToken()
	if c == nil {
		return
	}
	on := d.r.n(2) == 0
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(owner))
	core.SetApprovalForAll(cross(cur), c.cid, marketAddr, on)
	c.allApproved[owner] = on
	d.count["approveAll"]++
	for _, l := range d.listings {
		if l.cid == c.cid && l.seller == owner {
			l.allPath = false
		}
	}
}

func (d *driver) listingOf(cid, tid string) *mListing {
	if id, ok := d.byToken[cid+":"+tid]; ok {
		return d.listings[id]
	}
	return nil
}

func (d *driver) list(cur realm) {
	c, tid, owner := d.pickToken()
	if c == nil {
		return
	}
	if old := d.listingOf(c.cid, tid); old != nil && old.live() {
		return // List would refuse ("already listed")
	}
	viaTok, viaAll := c.tokApproved[tid], c.allApproved[owner]
	if !viaTok && !viaAll {
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewUserRealm(owner))
		core.Approve(cross(cur), c.cid, marketAddr, tid)
		c.tokApproved[tid], viaTok = true, true
	}
	if old := d.listingOf(c.cid, tid); old != nil {
		d.drop(old) // List replaces a stale listing
	}
	price := int64(100 * (1 + d.r.n(50)))
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(owner))
	id := List(cross(cur), c.cid, tid, price)
	l := &mListing{id: id, cid: c.cid, tid: tid, seller: owner, price: price, tokPath: viaTok, allPath: viaAll,
		deposit: core.ListingDeposit()}
	if !strings.Contains(Listing(c.cid, tid), `"deposit":`+itoa(l.deposit)+`,`) {
		d.fail("deposit return of listing " + c.cid + ":" + tid + " is not " + itoa(l.deposit))
	}
	d.listings[id], d.byToken[c.cid+":"+tid] = l, id
	d.count["list"]++
}

func (d *driver) drop(l *mListing) {
	delete(d.listings, l.id)
	delete(d.byToken, l.cid+":"+l.tid)
}

func (d *driver) pickListing(ok func(*mListing) bool) *mListing {
	var ids []string
	for id, l := range d.listings {
		if ok(l) {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	// map order is not deterministic: sort before picking
	return d.listings[sortIDs(ids)[d.r.n(len(ids))]]
}

func sortIDs(ids []string) []string {
	out := append([]string{}, ids...)
	for i := 1; i < len(out); i++ {
		for j := i; j > 0 && (len(out[j]) < len(out[j-1]) || (len(out[j]) == len(out[j-1]) && out[j] < out[j-1])); j-- {
			out[j], out[j-1] = out[j-1], out[j]
		}
	}
	return out
}

func (d *driver) buy(cur realm) {
	l := d.pickListing(func(*mListing) bool { return true })
	if l == nil {
		return
	}
	buyer := dActors[d.r.n(len(dActors))]
	if buyer == l.seller {
		return
	}
	if !l.live() {
		// I-8 / SA-L3 probe: a dead listing cannot be bought (no coins issued)
		testing.SetOriginSend(chain.Coins{{"ugnot", l.price + l.deposit}})
		testing.SetRealm(testing.NewUserRealm(buyer))
		uassert.AbortsContains(d.t, cur, "stale", func() { Buy(cross(cur), l.cid, l.tid, l.price) })
		d.count["deadBuyProbe"]++
		testing.SetOriginSend(chain.Coins{})
		return
	}
	attached := l.price + l.deposit + int64(d.r.n(3))*50
	c := d.coll(l.cid)
	_, royalty, _ := core.Royalty(l.cid).RoyaltyInfo(grc721.TokenID(l.tid), l.price)
	before := d.snapshot()
	d.attach(marketAddr, attached)
	testing.SetRealm(testing.NewUserRealm(buyer))
	Buy(cross(cur), l.cid, l.tid, l.price)
	testing.SetOriginSend(chain.Coins{})
	d.checkConservation(before, attached, "buy")
	// exact secondary split: protocol, royalty payees 6000/4000, engine
	// author, seller proceeds + the listing's deposit return, refund
	protocol := safe.BpsOf(l.price, core.FeeConfig().SecondaryBps)
	engine := safe.BpsOf(l.price, c.engBps)
	roy := safe.SplitByBps(royalty, []types.Payee{{c.maker, 6000}, {bob, 4000}})
	want := map[address]int64{}
	want[treasury] += protocol
	want[c.maker] += roy[0]
	want[bob] += roy[1]
	want[admin] += engine
	want[l.seller] += l.price - protocol - royalty - engine + l.deposit
	want[buyer] += attached - l.price - l.deposit
	d.checkDeltas(before, want, "buy")
	d.count["depositReturn"]++
	c.owners[l.tid] = buyer
	c.tokApproved[l.tid] = false
	d.drop(l)
	d.count["buy"]++
}

func (d *driver) cancel(cur realm) {
	l := d.pickListing(func(*mListing) bool { return true })
	if l == nil {
		return
	}
	testing.SetOriginSend(chain.Coins{})
	if l.live() {
		testing.SetRealm(testing.NewUserRealm(l.seller))
		Cancel(cross(cur), l.cid, l.tid)
	} else {
		testing.SetRealm(testing.NewUserRealm(dActors[d.r.n(len(dActors))]))
		CancelStale(cross(cur), l.cid, l.tid)
	}
	d.drop(l)
	d.count["cancel"]++
}

func (d *driver) transferOrBurn(cur realm) {
	c, tid, owner := d.pickToken()
	if c == nil {
		return
	}
	testing.SetOriginSend(chain.Coins{})
	if d.r.n(4) == 0 {
		testing.SetRealm(testing.NewUserRealm(owner))
		core.Burn(cross(cur), c.cid, tid)
		c.owners[tid] = ""
		d.count["burn"]++
	} else {
		to := dActors[d.r.n(len(dActors))]
		if to == owner {
			return
		}
		testing.SetRealm(testing.NewUserRealm(owner))
		core.TransferFrom(cross(cur), c.cid, owner, to, tid)
		c.owners[tid] = to
		d.count["transfer"]++
	}
	c.tokApproved[tid] = false
	if l := d.listingOf(c.cid, tid); l != nil {
		l.tokPath, l.allPath = false, false // moved: dead for good (H-2)
	}
}

// pauseCancel: under a trade pause, Cancel still works (I-2).
func (d *driver) pauseCancel(cur realm) {
	l := d.pickListing(func(l *mListing) bool { return l.live() })
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	core.Pause(cross(cur), "trade")
	if l != nil {
		testing.SetRealm(testing.NewUserRealm(l.seller))
		Cancel(cross(cur), l.cid, l.tid)
		d.drop(l)
	}
	testing.SetRealm(testing.NewUserRealm(admin))
	core.Unpause(cross(cur), "trade")
	d.count["pauseCancel"]++
}

func (d *driver) coll(cid string) *mColl {
	for _, c := range d.colls {
		if c.cid == cid {
			return c
		}
	}
	d.fail("unknown collection " + cid)
	return nil
}

// --- coins -----------------------------------------------------------------

func (d *driver) attach(realmAddr address, amount int64) {
	coins := chain.Coins{{"ugnot", amount}}
	if amount > 0 {
		testing.IssueCoins(realmAddr, coins)
	}
	testing.SetOriginSend(coins)
}

func bal(a address) int64 { return banker.NewReadonlyBanker().GetCoin(a, "ugnot") }

func (d *driver) snapshot() map[address]int64 {
	m := map[address]int64{mintAddr: bal(mintAddr), marketAddr: bal(marketAddr), core.SelfAddress(): bal(core.SelfAddress())}
	for _, a := range d.tracked {
		m[a] = bal(a)
	}
	return m
}

// checkConservation: the realms end where they started (I-3) and the
// tracked parties received exactly what was attached (I-4).
func (d *driver) checkConservation(before map[address]int64, attached int64, what string) {
	for _, a := range []address{mintAddr, marketAddr, core.SelfAddress()} {
		if bal(a) != before[a] {
			d.fail("I-3 after " + what + ": balance of " + a.String() + " changed by " + itoa(bal(a)-before[a]))
		}
	}
	var got int64
	for _, a := range d.tracked {
		got += bal(a) - before[a]
	}
	if got != attached {
		d.fail("I-4 after " + what + ": parties received " + itoa(got) + ", attached " + itoa(attached))
	}
}

// checkDeltas: every tracked party received exactly its modelled share.
func (d *driver) checkDeltas(before map[address]int64, want map[address]int64, what string) {
	for _, a := range d.tracked {
		if got := bal(a) - before[a]; got != want[a] {
			d.fail("I-4 split after " + what + ": " + a.String() + " received " + itoa(got) + ", model " + itoa(want[a]))
		}
	}
}

// --- per-step invariants ---------------------------------------------------------

func (d *driver) checkAll() {
	for _, c := range d.colls {
		info := core.Info(c.cid)
		if info.Minted != c.minted || info.Minted > info.MaxSupply {
			d.fail("I-5: collection " + c.cid + " minted " + itoa(info.Minted) + ", model " + itoa(c.minted))
		}
		if bal(core.RoyaltyAddress(c.cid)) != 0 {
			d.fail("I-3: royalty sub-address of " + c.cid + " holds coins")
		}
		for a, n := range c.mintedBy {
			want := n
			if c.final {
				want = -1 // derived from the balance, which moves freely after Final
			}
			if core.MintedBy(c.cid, a) != want || (c.cap > 0 && n > c.cap) {
				d.fail("I-9: lifetime counter of " + a.String() + " in " + c.cid)
			}
		}
		if (info.State.String() == "final") != c.final {
			d.fail("I-10: collection " + c.cid + " state " + info.State.String() + ", model final=" + boolS(c.final))
		}
		if !c.final {
			continue
		}
		if info.Badge != c.badge || !core.VerifyProvenance(c.cid) {
			d.fail("I-10: collection " + c.cid + " badge " + info.Badge + ", model " + c.badge)
		}
		fair := c.badge == core.BadgeBoth || c.badge == core.BadgeBeaconOnly
		if core.FairLaunch(c.cid) != fair {
			d.fail("I-10: FairLaunch of " + c.cid)
		}
		if (info.Mode == "open") != c.open || (c.open && (info.Reserved != 0 || fair)) {
			d.fail("I-17: open collection " + c.cid + " mode " + info.Mode + ", reserved " + itoa(info.Reserved))
		}
		for tid, o := range c.owners {
			got, err := core.OwnerOf(c.cid, tid)
			if (o == "") != (err != nil) || (o != "" && got != o) {
				d.fail("I-11: owner of " + c.cid + "/" + tid)
			}
		}
	}
	for _, l := range d.listings {
		chainLive := strings.Contains(Listing(l.cid, l.tid), `"live":true`)
		if chainLive != l.live() {
			d.fail("I-8: listing " + l.id + " live on chain=" + boolS(chainLive) + ", model=" + boolS(l.live()))
		}
	}
	for _, c := range d.colls {
		if c.final && c.beaconFirst {
			// SA-M1: after a beacon-first reveal the creator never gets a say
			revealed := core.Provenance(c.cid)
			if !strings.Contains(revealed, `"creatorSecret":""`) {
				d.fail("SA-M1: creator secret recorded after a beacon-first reveal in " + c.cid)
			}
		}
	}
}

func boolS(b bool) string {
	if b {
		return "true"
	}
	return "false"
}
