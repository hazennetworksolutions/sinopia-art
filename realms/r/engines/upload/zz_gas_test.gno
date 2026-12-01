package upload

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Per-operation gas (and, with -print-runtime-metrics, storage) for
// docs/uploaded-collections.md §11 / §0a. Read "--- GAS:" of each
// TestGasNN from `gno test -v`; the marginal cost is the test minus
// TestGas01_Empty. TestGas00_Setup builds every fixture first. Test-VM gas;
// on chain add the ~20M cold-load offset measured in WP0 (hypothesis).

var gs struct {
	png64, png256, svg16, set500, bindCID     string
	appendStore, svgStore, recStore, sealable string
	body256, body16                           string
}

var sink int

func declareOnly(cur realm, kind, mime, body string) string {
	testing.SetRealm(testing.NewUserRealm(creator))
	id := assets.NewStore(cross(cur), "gas", "", "")
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.AddArtworks(cross(cur), id, strings.Join([]string{kind, mime, strconv.Itoa(len(body)), shaHex(body), "", "1", "", ""}, "|"))
	return id
}

func TestGas00_Setup(cur realm, t *testing.T) {
	setup(cur)
	gs.png64, _ = finalDrop(cur, "", "", []art{{kind: "chain", mime: "png", body: pngFile(512, 512, 65536, "g64"), editions: 1}}, 1)
	gs.png256, _ = finalDrop(cur, "", "", []art{{kind: "chain", mime: "png", body: pngFile(512, 512, 262144, "g256"), editions: 1}}, 1)
	gs.svg16, _ = finalDrop(cur, "", "", []art{{kind: "chain", mime: "svg", body: bigSVG(16384), editions: 1}}, 1)
	var set []art
	for i := 0; i < 100; i++ {
		set = append(set, ipfsArt("gas"+strconv.Itoa(i), 5, []string{"Common", "Rare", "Epic"}[i%3],
			"C"+strconv.Itoa(i%7), "M"+strconv.Itoa(i%5)))
	}
	gs.set500, _ = finalDrop(cur, "Color|Mood", "Common|Rare|Epic", set, 500)

	gs.body256 = pngFile(512, 512, 262144, "app")
	gs.appendStore = declareOnly(cur, "chain", "png", gs.body256)
	gs.body16 = bigSVG(16384)
	gs.svgStore = declareOnly(cur, "chain", "svg", gs.body16)
	testing.SetRealm(testing.NewUserRealm(creator))
	gs.recStore = assets.NewStore(cross(cur), "gas", "Color|Mood", "Common|Rare|Epic")
	st := makeStore(cur, creator, "", "", []art{ipfsArt("bind", 2, "")}, true)
	gs.bindCID = create(cur, creator, "store:"+st, 2)
	gs.sealable = makeStore(cur, creator, "", "", []art{ipfsArt("seal", 1, "")}, false)
	if core.Info(gs.set500).Minted != 500 || core.Info(gs.png256).State.String() != "final" {
		t.Fatal("setup")
	}
}

func TestGas01_Empty(t *testing.T) {}

func TestGas10_NewStore(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.NewStore(cross(cur), "gas", "Color|Mood", "Common|Rare|Epic")
}

func TestGas11_AddArtworks100(cur realm, t *testing.T) {
	var ls []string
	for i := 0; i < 100; i++ {
		ls = append(ls, ipfsArt("rec"+strconv.Itoa(i), 1, "Rare", "C"+strconv.Itoa(i%7), "M"+strconv.Itoa(i%5)).line())
	}
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.AddArtworks(cross(cur), gs.recStore, strings.Join(ls, "\n"))
}

func TestGas12_AppendBytes256K(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.AppendBytes(cross(cur), gs.appendStore, 0, 0, []byte(gs.body256))
}

func TestGas13_AppendSVG16K_Completes(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.AppendBytes(cross(cur), gs.svgStore, 0, 0, []byte(gs.body16)) // sha256 + AssertSVG(16 KiB)
}

func TestGas14_SealSVG16Store(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.Seal(cross(cur), gs.svgStore)
}

func TestGas15_Bind(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	Bind(cross(cur), gs.bindCID)
}

func TestGas16_SealIPFSStore(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.Seal(cross(cur), gs.sealable)
}

// sinopia4: TokenURI is core's (Media through CheckMedia); the adapter's
// TokenURI is a wrapper. §2.5 budgets: TokenURI 256 KiB PNG <= 1.3B,
// TokenMetadata 256 KiB PNG <= 1.4B (core); was ~1.0B / out of gas.
func TestGas20_TokenURI_PNG64(t *testing.T) {
	u, _ := core.TokenURI(gs.png64, "1")
	sink = len(u)
}

func TestGas21_TokenURI_PNG256(t *testing.T) {
	u, _ := core.TokenURI(gs.png256, "1")
	sink = len(u)
}

func TestGas22_CoreTokenURI_SVG16(t *testing.T) {
	u, _ := core.TokenURI(gs.svg16, "1")
	sink = len(u)
}

func TestGas23_CoreTokenCard_PNGCertificate(t *testing.T) {
	u, _ := core.TokenCard(gs.png64, "1")
	sink = len(u)
}

func TestGas50_CoreTokenMetadata_PNG256(t *testing.T) { sink = len(core.TokenMetadata(gs.png256, "1")) }

func TestGas51_AdapterTokenMetadata_PNG256(t *testing.T) { sink = len(TokenMetadata(gs.png256, "1")) }

func TestGas52_CoreTokenMediaInfo_PNG256(t *testing.T) { sink = len(core.TokenMediaInfo(gs.png256, "1")) }

func TestGas53_AdapterTokenURI_PNG256(t *testing.T) {
	u, _ := TokenURI(gs.png256, "1")
	sink = len(u)
}

func TestGas54_CoreTokenCard_SVG16(t *testing.T) {
	u, _ := core.TokenCard(gs.svg16, "1")
	sink = len(u)
}

func TestGas55_CoreTokenTraits_Set500(t *testing.T) { sink = len(core.TokenTraits(gs.set500, "9")) }

// The 256 KiB PNG through core: metadata image == TokenURI == the stored file.
func TestGas56_PNG256Correct(t *testing.T) {
	u, _ := core.TokenURI(gs.png256, "1")
	md := core.TokenMetadata(gs.png256, "1")
	if !strings.Contains(md, `"image":"`+u+`"`) || u != assets.ArtworkDataURI(StoreOf(gs.png256), 0) ||
		!strings.Contains(TokenMetadata(gs.png256, "1"), `"image":"`+u+`"`) || len(u) != 22+349528 {
		t.Fatalf("256 KiB PNG: core TokenURI/TokenMetadata differ from the stored file (len %d)", len(u))
	}
}

func TestGas24_CoreTokenTraits(t *testing.T) { sink = len(core.TokenTraits(gs.set500, "7")) }

func TestGas25_TraitsBatch50_Lazy(t *testing.T) { sink = len(TraitsBatch(gs.set500, 100, 50)) }

func TestGas26_TraitLists500_Lazy(t *testing.T) {
	tids, _ := TraitLists(gs.set500, 0, 500)
	sink = len(tids)
}

func TestGas27_TokenArtwork(t *testing.T) { sink = len(TokenArtwork(gs.set500, "9")) }

func TestGas28_TokenMetadataIPFS(t *testing.T) { sink = len(TokenMetadata(gs.set500, "9")) }

func TestGas29_SetComposition(t *testing.T) { sink = len(SetComposition(gs.set500)) }

func TestGas30_Settle(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(bob))
	Settle(cross(cur), gs.set500)
}

func TestGas31_TraitsBatch50_Settled(t *testing.T) { sink = len(TraitsBatch(gs.set500, 100, 50)) }

func TestGas32_TraitLists500_Settled(t *testing.T) {
	tids, _ := TraitLists(gs.set500, 0, 500)
	sink = len(tids)
}

func TestGas33_TokenArtwork_Settled(t *testing.T) { sink = len(TokenArtwork(gs.set500, "9")) }

// --- component microbenchmarks (marginal = test - TestGas01_Empty) -------------

func TestGas40_CoreInfo(t *testing.T) { sink = int(core.Info(gs.set500).Minted) }

func TestGas41_CoreOwnerOf(t *testing.T) {
	_, err := core.OwnerOf(gs.set500, "9")
	if err == nil {
		sink++
	}
}

func TestGas42_StoreInfo(t *testing.T) { sink = int(assets.Info(StoreOf(gs.set500)).Slots) }

func TestGas43_Permute500(t *testing.T) { sink = int(Slot0()) }

func Slot0() int64 { return media.Slot("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", 100, 500, 9) }

func TestGas44_SlotArtwork(t *testing.T) {
	idx, _ := assets.SlotArtwork(StoreOf(gs.set500), 257)
	sink = int(idx)
}

func TestGas45_ArtworkAt(t *testing.T) { sink = len(assets.ArtworkAt(StoreOf(gs.set500), 51).CID) }

func TestGas46_ArtworkAt10(t *testing.T) {
	st := StoreOf(gs.set500)
	for i := int64(0); i < 10; i++ {
		sink += len(assets.ArtworkAt(st, 60+i).Title)
	}
}

func TestGas47_Provenance(t *testing.T) { sink = len(core.Provenance(gs.set500)) }

func TestGas48_CoreSalt(t *testing.T) { sink = len(core.Salt(gs.set500)) }
