package reader

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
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

const uploadPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"

func hexSha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func ipfsLine(body string, editions, tier, color string) string {
	return strings.Join([]string{"ipfs", "png", "4000", hexSha(body), media.CIDFromDigest(media.CodecRaw, hexSha(body)),
		editions, tier, "t " + body, color}, "|")
}

// uploadDrop: a Final uploaded collection of 3 IPFS slots (2+1) owned by alice.
func uploadDrop(cur realm) string {
	maker := testutils.TestAddress("rd-maker")
	testing.SetOriginSend(chain.Coins{})
	if !core.IsMinter(mintPath) {
		testing.SetRealm(testing.NewUserRealm(admin))
		core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
	}
	uploadSetup(cur)

	testing.SetRealm(testing.NewUserRealm(maker))
	st := assets.NewStore(cross(cur), "reader set", "Color", "Common|Rare")
	testing.SetRealm(testing.NewUserRealm(maker))
	assets.AddArtworks(cross(cur), st, ipfsLine("a", "2", "Common", "Red")+"\n"+ipfsLine("b", "1", "Rare", "Blue"))
	testing.SetRealm(testing.NewUserRealm(maker))
	assets.Seal(cross(cur), st)

	testing.SetOriginCaller(maker)
	testing.SetRealm(testing.NewUserRealm(maker))
	cid := mint.Create(cross(cur), "Reader Upload", "RU", "", uploadPath, "store:"+st, 3, 0, "", "", "")
	testing.SetRealm(testing.NewUserRealm(maker))
	upload.Bind(cross(cur), cid)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(maker))
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	secret := strings.Repeat("q", 40) + cid
	testing.SetRealm(testing.NewUserRealm(maker))
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secret), core.RevealWindowMin, false, "", "")
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, 3, 0, "")

	// before Final: every card is Unrevealed
	if c := Cards(cid, 0, 50); strings.Count(c, `"value":"Unrevealed"`) != 3 {
		panic("cards before final: " + c)
	}
	testing.SetRealm(testing.NewUserRealm(maker))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	return cid
}

func TestUploadCardsCountsComposition(cur realm, t *testing.T) {
	cid := uploadDrop(cur)
	cards := Cards(cid, 0, 50)
	rcheck(t, strings.Count(cards, `{"trait_type":"Storage","value":"IPFS"}`) == 3, cards, "3 IPFS cards")
	rcheck(t, strings.Count(cards, `{"trait_type":"Color","value":"Red"}`) == 2, cards, "2 Red (artwork a has 2 editions)")
	rcheck(t, strings.Count(cards, `{"trait_type":"Tier","value":"Rare"}`) == 1, cards, "1 Rare")
	rcheck(t, !strings.Contains(cards, "Trait 1"), cards, "real names, not core's slots")
	counts := TraitCounts(cid, 0, 500)
	rcheck(t, strings.Contains(counts, `"n":3`), counts, "n=3")
	rcheck(t, strings.Contains(counts, `"Tier":{`), counts, "Tier counted")
	rcheck(t, strings.Contains(counts, `"Storage":{"IPFS":3}`), counts, "Storage counted")
	rcheck(t, strings.Contains(counts, `"Edition":{`), counts, "Edition counted")
	// the drop table and the status are the adapter's own reads (M-30: the
	// reader no longer passes them through)
	sc := upload.SetComposition(cid)
	rcheck(t, strings.Contains(sc, `{"name":"Common","artworks":1,"slots":2},{"name":"Rare","artworks":1,"slots":1}`), sc, "tiers")
	st := upload.Status(cid)
	rcheck(t, strings.Contains(st, `"ready":true`) && strings.Contains(st, `"badge":"ipfs"`), st, "status")
	// sinopia4 (I-15): core serves the file itself, the certificate is the card
	for _, tid := range []string{"1", "2", "3"} {
		rcheck(t, strings.HasPrefix(Art(cid, tid), "ipfs://bafk"), Art(cid, tid), "Art = the IPFS file")
		rcheck(t, strings.HasPrefix(Card(cid, tid), "data:image/svg+xml;base64,"), Card(cid, tid), "Card = certificate")
	}
}

var upReady bool

// uploadSetup registers and claims the upload adapter once (core.EngineStatus
// panics on an unknown id). Its card fingerprint is reserved for the
// platform author in core's source (I-14), so that key signs.
func uploadSetup(cur realm) {
	if upReady {
		return
	}
	upReady = true
	testing.SetOriginCaller(upload.Author())
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	upload.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), uploadPath)
	core.SetEnginePolicy(cross(cur), uploadPath, core.PolicyOpen)
}

func rcheck(t *testing.T, ok bool, out, what string) {
	t.Helper()
	if !ok {
		t.Fatalf("%s:\n%s", what, out)
	}
}
