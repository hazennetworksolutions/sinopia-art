package reader

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	katman "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/katman"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

// A Katman store-kit collection reads each token's traits from its assets/v1
// store (docs/engines/katman.md: up to ~17.3M per token on the largest kit),
// so the reader serves it with the media page sizes: Cards 20, TraitCounts 50,
// StudioTraits 50 (TraitCounts 500 would be ~8.7B, over the 3B query cap).

const katmanPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/katman"

func kitSha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// kitDrop: a Final 60-token collection over a sealed two-layer kit store
// owned by creator (the Katman owner rule), minted by alice.
func kitDrop(cur realm) (cid, params string) {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(katman.Author()) // reserved fingerprint: the engine-author key registers (I-14)
	testing.SetRealm(testing.NewUserRealm(katman.Author()))
	katman.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(katman.Author()))
	core.ClaimEngine(cross(cur), katmanPath)
	testing.SetRealm(testing.NewUserRealm(katman.Author()))
	core.SetEnginePolicy(cross(cur), katmanPath, core.PolicyOpen)

	// the kit: layers Back (Sky, Glow) and Head (Round, Square); one on-chain SVG per part
	type part struct{ layer, name, inner string }
	parts := []part{
		{"Back", "Sky", `<rect width="64" height="64" fill="currentColor"/>`},
		{"Back", "Glow", `<circle cx="32" cy="32" r="30" fill="currentColor"/>`},
		{"Head", "Round", `<circle cx="32" cy="34" r="18" fill="#eee" stroke="#111"/>`},
		{"Head", "Square", `<rect x="14" y="16" width="36" height="36" fill="#eee" stroke="#111"/>`},
	}
	var lines, files []string
	for _, p := range parts {
		file := art.Root(64, 64) + p.inner + "</svg>"
		vals := []string{"", ""}
		if p.layer == "Back" {
			vals[0] = p.name
		} else {
			vals[1] = p.name
		}
		lines = append(lines, strings.Join([]string{"chain", "svg", strconv.Itoa(len(file)), kitSha(file), "", "1",
			p.layer, "part", vals[0], vals[1]}, "|"))
		files = append(files, file)
	}
	testing.SetRealm(testing.NewUserRealm(creator))
	store := assets.NewStore(cross(cur), "kit", "Back|Head", "Back|Head")
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.AddArtworks(cross(cur), store, strings.Join(lines, "\n"))
	for i, f := range files {
		testing.SetRealm(testing.NewUserRealm(creator))
		assets.AppendBytes(cross(cur), store, int64(i), 0, []byte(f))
	}
	testing.SetRealm(testing.NewUserRealm(creator))
	assets.Seal(cross(cur), store)
	params = `{"store":` + store + `,"palette":"Riso"}`

	// Create is signed by the store's owner (art-theft rule); 60 tokens in 6 mints
	testing.SetOriginCaller(creator)
	testing.SetRealm(testing.NewUserRealm(creator))
	cid = mint.Create(cross(cur), "Kit Drop", "KIT", "", katmanPath, params, 60, 0, "", "", "")
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	secret := strings.Repeat("k", 40) + cid
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secret), core.RevealWindowMin, false, "", "")
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
	for i := 0; i < 6; i++ {
		testing.SetRealm(testing.NewUserRealm(alice))
		mint.Mint(cross(cur), cid, core.MaxMintPerTx, 0, "")
	}
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	return cid, params
}

func TestKatmanSmallPages(cur realm, t *testing.T) {
	uassert.Equal(t, katmanPath, kitEngine) // derived from the reader's own path
	cid, params := kitDrop(cur)
	uassert.Equal(t, int64(60), core.MintedTotal(cid))

	c := Cards(cid, 0, 50)
	uassert.Equal(t, MaxUploadCards, strings.Count(c, `"tid":`), "a Katman page is capped at 20 cards")
	uassert.True(t, strings.Contains(c, `{"trait_type":"Back","value":`), c)
	uassert.Equal(t, 20, strings.Count(Cards(cid, 40, 50), `"tid":`))

	uassert.True(t, strings.HasPrefix(TraitCounts(cid, 0, 500), `{"n":50,"counts":{"Back":{`), "TraitCounts capped at 50")
	uassert.True(t, strings.HasPrefix(TraitCounts(cid, 50, 500), `{"n":10,`))

	uassert.True(t, strings.HasPrefix(StudioTraits(katmanPath, params, 0, 200), `{"n":50,"counts":{"Back":{`))

	// a generative engine keeps the large pages
	uassert.False(t, smallPages(genesisPath))
	uassert.True(t, strings.HasPrefix(StudioTraits(genesisPath, "", 0, 200), `{"n":200,`))
}
