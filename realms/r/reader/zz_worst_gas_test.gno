package reader

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

// Worst-case gas of every read of an uploaded collection (review UP-M1,
// sinopia-upload-review.md; sinopia4: Cards/TraitCounts read traits per
// token through core, M-30, and TestWorst17-19 add core's media reads): the largest store the asset limits accept,
// built once (TestWorst00), then one read per test. Read the cost from
// `gno test -v -run TestWorst` ("--- GAS:" after each test, test-VM gas;
// on Onyx add ≈ 20M cold load) and check it with
//   python3 ../../scripts/gas-bounds.py <log>     (every read <= 1B)
// The shape follows the reviewer's PoC, scaled to the new caps:
//   - 9,999 IPFS dag-pb artworks (digest + CID in every record), 10,000 slots;
//   - MaxTraitTypes (8) trait types and MaxTiers (8) tiers, names of
//     MaxNameLen bytes (wName: the costliest text assets/v1 still accepts);
//   - MaxStoreValues (255) distinct values of MaxValueLen bytes, also wName;
//     every artwork sets every trait; titles of MaxTitleLen bytes;
//   - 500 tokens minted, Final (creator-only reveal).
// Results 2026-11-04: docs/upload-implementation-notes.md "UP-M1 re-measure".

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
	sha := hexSha(salt + "s" + strconv.Itoa(i))
	cid := media.CIDFromDigest(media.CodecDagPB, hexSha(salt+"d"+strconv.Itoa(i)))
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

func wSkip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func TestWorst00_Build(cur realm, t *testing.T) {
	wSetup()
	testing.SetOriginSend(chain.Coins{})
	if !core.IsMinter(mintPath) {
		testing.SetRealm(testing.NewUserRealm(admin))
		core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
	}
	uploadSetup(cur)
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

	testing.SetOriginCaller(wMaker)
	testing.SetRealm(testing.NewUserRealm(wMaker))
	wCID = mint.Create(cross(cur), "Worst case", "WORST", "", uploadPath, "store:"+wStore, assets.MaxSlots, 0, "", "", "")
	testing.SetRealm(testing.NewUserRealm(wMaker))
	upload.Bind(cross(cur), wCID)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(wMaker))
	mint.AddPhase(cross(cur), wCID, "public", "", h+1, h+40, 0, 0, 0, 0, 0)
	secret := strings.Repeat("w", 40) + wCID
	testing.SetRealm(testing.NewUserRealm(wMaker))
	mint.Launch(cross(cur), wCID, safe.Commit(runtime.ChainID(), wCID, "creator", secret), core.RevealWindowMin, false, "", "")
	wSkip(1)
	for n := 0; n < 500; n += 10 {
		testing.SetRealm(testing.NewUserRealm(wBuyer))
		mint.Mint(cross(cur), wCID, 10, 0, "")
	}
	wSkip(41)
	testing.SetRealm(testing.NewUserRealm(wMaker))
	core.RevealCreatorSecret(cross(cur), wCID, secret)
	rcheck(t, core.Info(wCID).State.String() == "final", "", "worst-case collection is Final")
	rcheck(t, strings.Contains(upload.Status(wCID), `"ready":true`), upload.Status(wCID), "ready")

	// a second, draft store whose dictionaries are full: AddArtworks costs (UP-L1)
	testing.SetRealm(testing.NewUserRealm(wMaker))
	wDraft = assets.NewStore(cross(cur), "draft", strings.Join(wTypes, "|"), wTiers())
}

// --- reads (each must stay <= 1B test gas; scripts/gas-bounds.py) -----------

func TestWorst01_Store(t *testing.T)       { wSink += len(assets.Store(wStore)) }
func TestWorst02_Composition(t *testing.T) { wSink += len(assets.Composition(wStore)) }
func TestWorst03_SetComposition(t *testing.T) {
	sc := upload.SetComposition(wCID)
	want := 0
	for _, vs := range wValues {
		want += len(vs)
	}
	rcheck(t, strings.Count(sc, `{"value":`) == want, "", "every value in the drop table")
	wSink += len(sc)
}
func TestWorst04_ArtworksPage(t *testing.T) {
	a := assets.Artworks(wStore, 5000, assets.MaxPage)
	rcheck(t, strings.Count(a, `"index":`) == assets.MaxPage, "", "a full page")
	wSink += len(a)
}
func TestWorst05_ArtworkJSON(t *testing.T) { wSink += len(assets.ArtworkJSON(wStore, wArtworks-1)) }
func TestWorst06_TierSlots(t *testing.T) {
	_, s, u := assets.TierSlots(wStore)
	wSink += len(s) + int(u)
}
func TestWorst07_Status(t *testing.T) { wSink += len(upload.Status(wCID)) }
func TestWorst08_TraitsBatch(t *testing.T) {
	b := upload.TraitsBatch(wCID, 0, upload.MaxTraitsBatch)
	rcheck(t, strings.Count(b, `"tid":`) == upload.MaxTraitsBatch, "", "a full batch")
	wSink += len(b)
}
func TestWorst09_TraitLists(t *testing.T) {
	tids, _ := upload.TraitLists(wCID, 0, upload.MaxTraitLists)
	wSink += len(tids)
}
func TestWorst10_Cards(t *testing.T) {
	c := Cards(wCID, 0, MaxUploadCards)
	rcheck(t, strings.Count(c, `"tid":`) == MaxUploadCards, "", "a full page of cards")
	wSink += len(c)
}
func TestWorst11_TraitCounts(t *testing.T) {
	c := TraitCounts(wCID, 0, MaxUploadTraitCounts)
	n := strconv.Itoa(MaxUploadTraitCounts)
	rcheck(t, strings.HasPrefix(c, `{"n":`+n+`,"counts":{`) && strings.Contains(c, `"Storage":{"IPFS":`+n+`}`), c, "a full page counted")
	wSink += len(c)
}
func TestWorst12_TokenArtwork(t *testing.T) { wSink += len(upload.TokenArtwork(wCID, "500")) }
func TestWorst13_TokenMetadata(t *testing.T) {
	wSink += len(upload.TokenMetadata(wCID, "500"))
}
func TestWorst14_TokenTraits(t *testing.T) { wSink += len(upload.TokenTraits(wCID, "500")) }
func TestWorst15_CoreTokenURI(t *testing.T) {
	u, _ := core.TokenURI(wCID, "500")
	wSink += len(u)
}
func TestWorst16_CoreTokenTraits(t *testing.T) { wSink += len(core.TokenTraits(wCID, "500")) }

// sinopia4: the reads the reader, the gallery and wallets now make through core
func TestWorst17_CoreTokenMetadata(t *testing.T)  { wSink += len(core.TokenMetadata(wCID, "500")) }
func TestWorst18_CoreTokenMediaInfo(t *testing.T) { wSink += len(core.TokenMediaInfo(wCID, "500")) }
func TestWorst19_CoreTokenCard(t *testing.T) {
	c, _ := core.TokenCard(wCID, "500")
	wSink += len(c)
}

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
