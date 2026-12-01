package reader

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	genesis "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/genesis"
	market "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/market/v1"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const (
	mintPath    = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
	marketPath  = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/market/v1"
	genesisPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/genesis"
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	creator = testutils.TestAddress("creator")
	alice   = testutils.TestAddress("alice")
)

var genReady bool

// setup: mint/v1 approved, the genesis engine registered and claimed.
func setup(cur realm) {
	testing.SetOriginSend(chain.Coins{})
	if !core.IsMinter(mintPath) {
		testing.SetRealm(testing.NewUserRealm(admin))
		core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
	}
	if !genReady { // core.EngineStatus panics on an unknown id
		genReady = true
		testing.SetOriginCaller(genesis.Author()) // reserved fingerprint: the engine-author key signs (I-14)
		testing.SetRealm(testing.NewUserRealm(genesis.Author()))
		genesis.Register(cross(cur))
		testing.SetRealm(testing.NewUserRealm(genesis.Author()))
		core.ClaimEngine(cross(cur), genesisPath)
		core.SetEnginePolicy(cross(cur), genesisPath, core.PolicyOpen)
	}
}

// drop is a Final collection of n tokens owned by alice (see market tests
// for the same flow). SetRealm is always in the function that crosses.
func drop(cur realm, n int64) string {
	setup(cur)
	return dropOf(cur, genesisPath, "", n)
}

func dropOf(cur realm, engineID, params string, n int64) string {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.Create(cross(cur), "Reader Drop", "RD", "", engineID, params, n, 0, "", "", "")
	h := runtime.ChainHeight()
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	secret := strings.Repeat("r", 40) + cid
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secret), core.RevealWindowMin, false, "", "")

	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)

	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, n, 0, "")
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	return cid
}

func TestCardsAndCounts(cur realm, t *testing.T) {
	cid := drop(cur, 3)

	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), cid, chain.PackageAddress(marketPath), "2")
	id := market.List(cross(cur), cid, "2", 777)
	core.Burn(cross(cur), cid, "3")

	cards := Cards(cid, 0, 10)
	uassert.True(t, strings.HasPrefix(cards, `[{"tid":"1","owner":"`+alice.String()+`","ownerName":"","traits":[{"trait_type":"Palette"`), cards)
	uassert.True(t, strings.Contains(cards, `"listing":null`))
	uassert.True(t, strings.Contains(cards, `"listing":{"id":"`+id+`","price":777}`))
	uassert.False(t, strings.Contains(cards, `"tid":"3"`)) // burned
	uassert.Equal(t, `[]`, Cards(cid, 3, 10))

	counts := TraitCounts(cid, 0, 0)
	uassert.True(t, strings.HasPrefix(counts, `{"n":2,"counts":{"Palette":{`), counts)
	uassert.True(t, strings.Contains(counts, `"Rarity":{`))
}

func TestStudioTraitsAndArt(cur realm, t *testing.T) {
	cid := drop(cur, 1)
	s := StudioTraits(genesisPath, "", 0, 20)
	uassert.True(t, strings.HasPrefix(s, `{"n":20,"counts":{"Palette":{`), s)
	uassert.True(t, strings.HasPrefix(Art(cid, "1"), "data:image/svg+xml;base64,"))
	uassert.Equal(t, Art(cid, "1"), Card(cid, "1")) // an SVG engine's card is its art
	p := Profile(alice)
	uassert.True(t, strings.HasPrefix(p, `{"address":"`+alice.String()+`","name":"","collections":[`), p)
}
