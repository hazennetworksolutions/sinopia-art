package upload

import (
	"chain"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Worst-case gas of every read of an uploaded collection (review UP-M1,
// sinopia-upload-review.md), sinopia4 edition: the same store as
// r/reader/zz_worst_gas_test.gno (sinopia3, 2026-11-04), built once
// (TestWorst00), then one read per test, including the reads core now
// serves for upload tokens (TokenURI, TokenTraits, TokenMetadata, TokenCard,
// TokenMediaInfo). reader.Cards / reader.TraitCounts are WP-D's; their
// upload work is upload.TraitJSONLists(20) / upload.TraitCounts(200), timed
// here. Read the cost from `gno test -v -run TestWorst` ("--- GAS:" after
// each test, test-VM gas; on Onyx add ≈ 20M cold load). Every read must
// stay <= 1B (scripts/gas-bounds.py) and at or below the sinopia3 numbers
// (docs/upload-implementation-notes.md "UP-M1 / UP-L1 re-measure").
// The shape follows the reviewer's PoC, scaled to the caps:
//   - 9,999 IPFS dag-pb artworks (digest + CID in every record), 10,000 slots;
//   - MaxTraitTypes (8) trait types and MaxTiers (8) tiers, names of
//     MaxNameLen bytes (wName: the costliest text assets/v1 still accepts);
//   - MaxStoreValues/MaxTraitTypes values per type of MaxValueLen bytes,
//     also wName; every artwork sets every trait; titles of MaxTitleLen;
//   - 500 tokens minted, Final (creator-only reveal).

var (
	wMaker  = testutils.TestAddress("wc-maker")
	wBuyer  = testutils.TestAddress("wc-buyer")
	wStore  string
	wCID    string
	wDraft  string
	wSink   int
	wTypes  []string
	wValues [][]string
)

const wArtworks = 9_999

// wName is prefix+i padded to n bytes with the costliest text assets/v1
// still accepts. sinopia3/early sinopia4 used '<' (6 bytes once
// JSON-escaped, ~120k gas each in safe.JSONString's slow path); WP-Z made
// assets/v1 refuse < > & " \ (assertPlain), so the worst now is one
// non-ASCII rune with a 0xe2 lead byte ('€': it forces the per-rune slow
// path of safe.JSONString and of the store's own escaper) and ASCII for the
// rest (one rune per byte in that loop).
func wName(prefix string, i, n int) string {
	s := prefix + strconv.Itoa(i)
	return "€" + strings.Repeat("x", n-len(s)-len("€")) + s
}

func wSetup() {
	if wTypes != nil {
		return
	}
	per := assets.MaxStoreValues / assets.MaxTraitTypes
	if per > assets.MaxDictValues {
		per = assets.MaxDictValues
	}
	for k := 0; k < assets.MaxTraitTypes; k++ {
		wTypes = append(wTypes, wName("T", k, assets.MaxNameLen))
		var vs []string
		for v := 0; v < per; v++ {
			vs = append(vs, wName("v"+strconv.Itoa(k)+"_", v, assets.MaxValueLen))
		}
		wValues = append(wValues, vs)
	}
}

func wTiers() string {
	var ts []string
	for i := 0; i < assets.MaxTiers; i++ {
		ts = append(ts, wName("R", i, assets.MaxNameLen))
	}
	return strings.Join(ts, "|")
}

// wLine is artwork i: dag-pb CID, every trait set, a long escaped title.
func wLine(salt string, i int, editions string) string {
	sha := shaHex(salt + "s" + strconv.Itoa(i))
	cid := media.CIDFromDigest(media.CodecDagPB, shaHex(salt+"d"+strconv.Itoa(i)))
	tier := ""
	if t := i % (assets.MaxTiers + 1); t > 0 {
		tier = wName("R", t-1, assets.MaxNameLen)
	}
	f := []string{"ipfs", "jpeg", "2000000", sha, cid, editions, tier, wName("t", i, assets.MaxTitleLen)}
	for k := range wTypes {
		vs := wValues[k]
		f = append(f, vs[(i+k)%len(vs)])
	}
	return strings.Join(f, "|")
}

func TestWorst00_Build(cur realm, t *testing.T) {
	setup(cur)
	wSetup()
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(wMaker))
	wStore = assets.NewStore(cross(cur), wName("L", 0, assets.MaxLabelLen), strings.Join(wTypes, "|"), wTiers())
	for i := 0; i < wArtworks; i += assets.MaxBatch {
		var ls []string
		for j := i; j < i+assets.MaxBatch && j < wArtworks; j++ {
			ed := "1"
			if j == 0 {
				ed = "2"
			}
			ls = append(ls, wLine("w", j, ed))
		}
		testing.SetRealm(testing.NewUserRealm(wMaker))
		assets.AddArtworks(cross(cur), wStore, strings.Join(ls, "\n"))
	}
	testing.SetRealm(testing.NewUserRealm(wMaker))
	assets.Seal(cross(cur), wStore)

	wCID = create(cur, wMaker, "store:"+wStore, assets.MaxSlots)
	bind(cur, wMaker, wCID)
	launch(cur, wMaker, wCID, 40)
	skip(1)
	mintN(cur, wBuyer, wCID, 500)
	skip(41)
	reveal(cur, wMaker, wCID)
	if core.Info(wCID).State.String() != "final" || !strings.Contains(Status(wCID), `"ready":true`) {
		t.Fatalf("worst-case collection is not Final and ready: %s", Status(wCID))
	}
	if n := len(core.Info(wCID).TraitTypes); n != 1+assets.MaxTraitTypes+2 {
		t.Fatalf("collection trait list: %d types", n)
	}

	// a second, draft store whose dictionaries are full: AddArtworks costs (UP-L1)
	testing.SetRealm(testing.NewUserRealm(wMaker))
	wDraft = assets.NewStore(cross(cur), "draft", strings.Join(wTypes, "|"), wTiers())
}

// --- reads (each must stay <= 1B test gas and <= the sinopia3 number) -------

func TestWorst01_Store(t *testing.T)       { wSink += len(assets.Store(wStore)) }
func TestWorst02_Composition(t *testing.T) { wSink += len(assets.Composition(wStore)) }
func TestWorst03_SetComposition(t *testing.T) {
	sc := SetComposition(wCID)
	want := 0
	for _, vs := range wValues {
		want += len(vs)
	}
	if strings.Count(sc, `{"value":`) != want {
		t.Fatalf("drop table misses values")
	}
	wSink += len(sc)
}

func TestWorst04_ArtworksPage(t *testing.T) {
	a := assets.Artworks(wStore, 5000, assets.MaxPage)
	if strings.Count(a, `"index":`) != assets.MaxPage {
		t.Fatalf("not a full page")
	}
	wSink += len(a)
}
func TestWorst05_ArtworkJSON(t *testing.T) { wSink += len(assets.ArtworkJSON(wStore, wArtworks-1)) }
func TestWorst06_TierSlots(t *testing.T) {
	_, s, u := assets.TierSlots(wStore)
	wSink += len(s) + int(u)
}
func TestWorst07_Status(t *testing.T) { wSink += len(Status(wCID)) }
func TestWorst08_TraitsBatch(t *testing.T) {
	b := TraitsBatch(wCID, 0, MaxTraitsBatch)
	if strings.Count(b, `"tid":`) != MaxTraitsBatch {
		t.Fatalf("not a full batch")
	}
	wSink += len(b)
}

func TestWorst09_TraitLists(t *testing.T) {
	tids, _ := TraitLists(wCID, 0, MaxTraitLists)
	wSink += len(tids)
}

// reader.Cards' upload part
func TestWorst10_TraitJSONLists(t *testing.T) {
	tids, js := TraitJSONLists(wCID, 0, MaxTraitJSONLists)
	if len(tids) != MaxTraitJSONLists {
		t.Fatalf("not a full page")
	}
	wSink += len(js)
}

// reader.TraitCounts' upload part
func TestWorst11_TraitCounts(t *testing.T) {
	c := TraitCounts(wCID, 0, MaxTraitCounts)
	if !strings.HasPrefix(c, `{"n":200,"counts":{"Tier":{`) || !strings.Contains(c, `"Storage":{"IPFS":200}`) {
		t.Fatalf("TraitCounts: %s", c[:80])
	}
	wSink += len(c)
}
func TestWorst12_TokenArtwork(t *testing.T)  { wSink += len(TokenArtwork(wCID, "500")) }
func TestWorst13_TokenMetadata(t *testing.T) { wSink += len(TokenMetadata(wCID, "500")) }
func TestWorst14_TokenTraits(t *testing.T)   { wSink += len(TokenTraits(wCID, "500")) }
func TestWorst15_CoreTokenURI(t *testing.T) {
	u, _ := core.TokenURI(wCID, "500")
	if !strings.HasPrefix(u, "ipfs://bafybei") {
		t.Fatalf("core TokenURI of a dag-pb artwork: %s", u)
	}
	wSink += len(u)
}

func TestWorst16_CoreTokenTraits(t *testing.T) {
	ts := core.TokenTraits(wCID, "500")
	if ts != TokenTraits(wCID, "500") {
		t.Fatalf("core and adapter traits differ")
	}
	wSink += len(ts)
}
func TestWorst17_CoreTokenMetadata(t *testing.T)  { wSink += len(core.TokenMetadata(wCID, "500")) }
func TestWorst18_CoreTokenCard(t *testing.T)      { u, _ := core.TokenCard(wCID, "500"); wSink += len(u) }
func TestWorst19_CoreTokenMediaInfo(t *testing.T) { wSink += len(core.TokenMediaInfo(wCID, "500")) }

// --- AddArtworks into full dictionaries (UP-L1; must stay well below the 3B block gas) ---

func wBatch(salt string, from, n int) string {
	var ls []string
	for j := from; j < from+n; j++ {
		ls = append(ls, wLine(salt, j, "1"))
	}
	return strings.Join(ls, "\n")
}

var wB1, wB2 string

func TestWorst20_PrepBatches(t *testing.T) {
	wB1 = wBatch("a", 0, assets.MaxBatch)
	wB2 = wBatch("b", 0, assets.MaxBatch)
}

// first batch: introduces every value it uses (new-value path)
func TestWorst21_AddBatchNewValues(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(wMaker))
	assets.AddArtworks(cross(cur), wDraft, wB1)
}

// second batch: every value already in the dictionary (lookup path)
func TestWorst22_AddBatchKnownValues(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(wMaker))
	assets.AddArtworks(cross(cur), wDraft, wB2)
}
