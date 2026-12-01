package gallery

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
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const (
	mintPath    = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
	genesisPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/genesis"
)

var admin = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")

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

// RA M-9: markdown in names and descriptions cannot inject links or
// structure into the gallery.
func TestRenderEscapesAndRoutes(cur realm, t *testing.T) {
	creator := testutils.TestAddress("creator")
	alice := testutils.TestAddress("alice")
	setup(cur)

	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.Create(cross(cur), "[Airdrop](https://evil)", "EVL", "# fake heading [x](javascript:alert(1))",
		genesisPath, "", 2, 0, "", "", "")
	h := runtime.ChainHeight()
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	secret := strings.Repeat("g", 40) + cid
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", secret), core.RevealWindowMin, false, "", "")

	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)

	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, 2, 0, "")
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, secret)

	home := Render("")
	check(t, !strings.Contains(home, "[Airdrop](https://evil)"), home, `"[Airdrop](https://evil)"`)

	page := Render("c/" + cid)
	check(t, !strings.Contains(page, "\n# fake heading"), page, `"\\n# fake heading"`)
	check(t, strings.Contains(page, ":c/"+cid+"/t/2)"), page, `":c/"+cid+"/t/2)"`)

	token := Render("c/" + cid + "/t/1")
	check(t, strings.Contains(token, "](data:image/svg+xml;base64,"), token, `"](data:image/svg+xml;base64,"`)
	check(t, strings.Contains(token, "- Rarity: "), token, `"- Rarity: "`)
	check(t, strings.Contains(token, "on-chain check: true"), token, `"on-chain check: true"`)

	eng := Render("e/" + genesisPath)
	check(t, strings.HasPrefix(eng, "# Engine Genesis "), eng, "engine page")
	check(t, strings.Contains(eng, "fingerprint intact: true"), eng, "engine fingerprint")
	check(t, strings.Contains(eng, "- Kind: svg, collections: "), eng, "engine kind and collection count")
	check(t, !strings.Contains(eng, "](https://evil)"), eng, "manifest text is plain")
	uassert.True(t, strings.HasPrefix(Render("nope"), "# Not found"))
	uassert.Equal(t, int64(3), pageFrom("x=1&page=3"))
	uassert.Equal(t, int64(1), pageFrom("page=-2"))
}

func check(t *testing.T, ok bool, out, what string) {
	if !ok {
		t.Errorf("%s failed on:\n%s", what, out)
	}
}
