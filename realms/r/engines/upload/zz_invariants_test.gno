package upload

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Randomized invariant driver for uploaded collections (§15), 3 seeds:
//
//	U-1 a sealed store's records and bytes hash is constant across all steps;
//	U-2 minted tokens map to distinct slots, and every assignment equals
//	    media.Slot + assets.SlotArtwork recomputed from public data;
//	U-3 before Final every upload read is the placeholder / Unrevealed;
//	U-4 the storage badge is a function of the record kinds;
//	U-5 after Final core.TokenURI is the assigned file (data URI / ipfs://)
//	    and core.TokenTraits equals the adapter's real-name traits (I-15);
//	P   Permute is a bijection for random keys and sizes.
//
// Core's I-1..I-18 suites are the regression run of r/core (WP-C), which
// this package does not touch.

type rng struct{ s uint64 }

func (r *rng) next(n int) int {
	r.s = r.s*6364136223846793005 + 1442695040888963407
	return int((r.s >> 33) % uint64(n))
}

// storeHash covers every byte a reader can see of a store.
func storeHash(st string) string {
	si := assets.Info(st)
	all := assets.Store(st) + assets.Composition(st)
	for off := int64(0); off < si.Artworks; off += assets.MaxPage {
		all += assets.Artworks(st, off, assets.MaxPage)
	}
	for i := int64(0); i < si.Artworks; i++ {
		all += assets.ArtworkBytes(st, i)
	}
	return safe.Sha256Hex(all)
}

func TestInvariants(cur realm, t *testing.T) {
	for _, seed := range []uint64{1, 7, 42} {
		runInvariantSeed(cur, t, seed)
	}
}

func runInvariantSeed(cur realm, t *testing.T, seed uint64) {
	r := &rng{s: seed}
	tag := "inv" + strconv.FormatUint(seed, 10)
	for round := 0; round < 3; round++ {
		k := 1 + r.next(6)
		var arts []art
		chainN, ipfsN := int64(0), int64(0)
		for i := 0; i < k; i++ {
			name := tag + "-" + strconv.Itoa(round) + "-" + strconv.Itoa(i)
			ed := 1 + r.next(4)
			tier := []string{"", "Common", "Rare"}[r.next(3)]
			val := []string{"", "Red", "Blue"}[r.next(3)]
			if r.next(2) == 0 {
				arts = append(arts, chainPNG(name, 200+r.next(400), ed, tier, val))
				chainN++
			} else {
				arts = append(arts, ipfsArt(name, ed, tier, val))
				ipfsN++
			}
		}
		st := makeStore(cur, creator, "Color", "Common|Rare", arts, true)
		h0 := storeHash(st)
		slots := slotsOf(arts)
		cid := create(cur, creator, "store:"+st, slots)
		bind(cur, creator, cid)
		launch(cur, creator, cid, 30)
		skip(1)
		minted := int64(1 + r.next(int(slots)))
		for left := minted; left > 0; {
			n := int64(1 + r.next(10))
			if n > left {
				n = left
			}
			mintN(cur, []address{alice, bob}[r.next(2)], cid, n)
			left -= n
			// U-3 after every mint step
			ph, _ := core.TokenURI(cid, "1")
			for tid := int64(1); tid <= minted-left; tid++ {
				s := strconv.FormatInt(tid, 10)
				u, _ := TokenURI(cid, s)
				if u != ph || TokenImage(cid, s) != ph || TokenTraits(cid, s) != `[{"trait_type":"Status","value":"Unrevealed"}]` ||
					!strings.Contains(TokenArtwork(cid, s), `"revealed":false`) {
					t.Fatalf("U-3: token %s of %s leaks before Final", s, cid)
				}
			}
			if strings.Contains(TraitsBatch(cid, 0, 50), "Storage") {
				t.Fatalf("U-3: TraitsBatch leaks before Final")
			}
		}
		if minted < slots {
			skip(31)
		}
		reveal(cur, creator, cid)
		if storeHash(st) != h0 {
			t.Fatalf("U-1: store %s changed", st)
		}
		// U-2
		key := media.PermKey(cid, saltOfCID(cid))
		si := assets.Info(st)
		seen := map[int64]bool{}
		views := map[string]string{}
		for tid := int64(1); tid <= minted; tid++ {
			s := strconv.FormatInt(tid, 10)
			ready, slot, ed, a := Assignment(cid, s)
			want := media.Slot(key, si.Artworks, si.Slots, tid)
			idx, wantEd := assets.SlotArtwork(st, want)
			if !ready || slot != want || a.Index != idx || ed != wantEd || seen[slot] {
				t.Fatalf("U-2: token %s slot %d (want %d) artwork %d (want %d) seen %v", s, slot, want, a.Index, idx, seen[slot])
			}
			seen[slot] = true
			views[s] = TokenArtwork(cid, s)
			// U-5 (I-15): core serves exactly this artwork, with the adapter's traits
			cu, _ := core.TokenURI(cid, s)
			wantURI := a.URI()
			if a.Kind == media.KindChain {
				wantURI = assets.ArtworkDataURI(st, a.Index)
			}
			if cu != wantURI || core.TokenTraits(cid, s) != TokenTraits(cid, s) {
				t.Fatalf("U-5: core reads of token %s differ from the assignment", s)
			}
		}
		// U-4
		if got, want := StorageBadge(cid), media.Badge(chainN, ipfsN); got != want {
			t.Fatalf("U-4: badge %s, want %s", got, want)
		}
		// random Settle and burn: assignments never change
		if r.next(2) == 0 {
			testing.SetRealm(testing.NewUserRealm(bob))
			Settle(cross(cur), cid)
		}
		if minted > 1 && r.next(2) == 0 {
			owner, _ := core.OwnerOf(cid, "1")
			testing.SetRealm(testing.NewUserRealm(owner))
			core.Burn(cross(cur), cid, "1")
			delete(views, "1")
		}
		for s, v := range views {
			if TokenArtwork(cid, s) != v {
				t.Fatalf("assignment of token %s changed after Settle/burn", s)
			}
		}
		if storeHash(st) != h0 {
			t.Fatalf("U-1: store %s changed after the sale", st)
		}
	}
	// P: bijection for random keys and sizes
	for i := 0; i < 12; i++ {
		n := int64(1 + r.next(700))
		key := media.PermKey(strconv.Itoa(r.next(1000)), tag+strconv.Itoa(i))
		hit := make([]bool, n)
		for x := int64(0); x < n; x++ {
			y := media.Permute(key, n, x)
			if y < 0 || y >= n || hit[y] {
				t.Fatalf("P: not a bijection for n=%d", n)
			}
			hit[y] = true
		}
	}
}
