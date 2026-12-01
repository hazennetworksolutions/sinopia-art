package katman

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Integration fixtures: real core, real assets/v1, this adapter and a test
// minter realm (tMinter, approved by minter.add) that calls core the way
// mint/v1 does. Test-mode rules (realms/README.md): testing.SetRealm sits
// in the same function as the cross call it is meant for; realm state
// persists across the tests of this package.

const (
	ns      = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	tMinter = "gno.land/r/test/katminter"
	selfID  = "gno.land/r/" + ns + "/sinopia/engines/katman"
)

var (
	admin   = address(ns) // core's initial admin and this engine's author
	artist  = testutils.TestAddress("kt-artist")
	thief   = testutils.TestAddress("kt-thief")
	alice   = testutils.TestAddress("kt-alice")
	isSetup bool
)

// gold: name | seed | palette | TraitString | len(SVG) | sha256(SVG), from
// the TS twin (katman.test.ts) and art/katman/v1's katman_test.gno.
type gold struct {
	name, seed, params, traits string
	size                       int
	sha                        string
}

var kitGolden = []gold{
	{"kit SampleSeed(0)", "b1dc1a53c6bfcf5e9276d82b31378d4fd76e41424af0dbcc42c187d26690776c", "Terracotta", "Back=Sky;Head=Ghost;Hat=None", 413, "ef0e57275dc22d8e01cce43a0d83883bada4a11432a20596ca8c28b3c5d2e724"},
	{"kit SampleSeed(1)", "2e0c0943a0586c853eae16a956c85750e651eac0eb755561460c765c7e0a8d2b", "Riso", "Back=Glow;Head=Square;Hat=None", 497, "8db56f10daaaa271681b078a487ad3c49d79579b613a5a4b97be28520ce31ae6"},
	{"kit SampleSeed(2)", "d75028a0d0a289f24b9019b14025ff7e15db380fe50061190f780f7f120ca058", "Iznik", "Back=Glow;Head=Round;Hat=None", 478, "f3d87504a1c9b5c2ee6b2412e9526eb1fd9c96b38a7ef488e57197d587f1cd50"},
	{"kit SampleSeed(3)", "b3765f7a71237a0f1bf3d0d1ed0b77e20c56fb09e9369e3e070ef1ee7e1d5448", "Sea Glass", "Back=Glow;Head=Round;Hat=None", 478, "0d8617af214127230f6db7b162ea37557c2dbe419621b155f956baa2a55ea420"},
	{"kit SampleSeed(4)", "d5a984a9b20f4f069e3cf5b2c7e7cbd89635ce5ad41c3b05072fd4bec044e9af", "Dusk", "Back=Sky;Head=Ghost;Hat=None", 413, "2423194abeba01485d674a68e1cdc86bb70b414cfdd4777e8f9365d349242d21"},
	{"kit SampleSeed(5)", "fe25bca0ce9244d165911e8c656409bbe5eeb217c85f8167964f35665de29a1e", "Sinopia", "Back=Sky;Head=Round;Hat=None", 330, "964137206955e1ec364c99a645ef85ff0ade0cb810ce49b6b65ea94e92401bdd"},
	{"kit SampleSeed(6)", "459f9415db4b1d1ef103ef792aafbaa516eb19e7ed06b5eb4a99648e54d87266", "Mono", "Back=Sky;Head=Round;Hat=None", 330, "35e9beaab505b1c29baa6e71eda0ed17972792d0e7ac8e70b63d1fd86a4b99c2"},
	{"kit SampleSeed(7)", "2ff015c0710fc7cc960399eac3b229aa5b226bbfacb2eea5d5835d3cb0f97e78", "Kit Colours", "Back=Glow;Head=Round;Hat=None", 385, "e33f9031d11c38cb0101b61adf90d7af5587a1e836aef4c35c3e956281e788e6"},
	{"kit SampleSeed(8)", "0068686d89fce54119f10a0b6269e3e6e1f88d875ebdc24d4646316a7408d40d", "Terracotta", "Back=Glow;Head=Square;Hat=None", 497, "623fb8bf4124a4c9f2fc065fb573c1266d5639e86540b80c846b5f2b6a876d29"},
	{"kit SampleSeed(9)", "a949bf3fa63370c40ae2c4ae91fd192732f7f3f4097c4229e02ab556b80e0ad2", "Riso", "Back=Glow;Head=Round;Hat=Cap", 525, "1912bdf05ed199ddf608f9ad4ce38dbbc7931abbc3ae91827172f76ee40a01f8"},
	{"kit SampleSeed(10)", "94d45a8f853bfc6344df5e7e087a74ff6b285c2d1703cbd86f1c60e866d10eec", "Iznik", "Back=Glow;Head=Ghost;Hat=None", 561, "023f6359ef8cfac22b0f02608d032b53eada2ed1387ce86844e4e645079810cb"},
	{"kit SampleSeed(11)", "02716bca260427d5361ee187b11415b59425b26d493e30267315f9b2a59f194b", "Sea Glass", "Back=Glow;Head=Round;Hat=Crown", 537, "4ca673723eb36547f40024839f24595165e2679522e41e37378af30a0947993c"},
	{"kit SampleSeed(12)", "0413ffc9d455772c1c1d94349000a0720ab3e48eeb405b72b13dbf1772db9a82", "Dusk", "Back=Glow;Head=Round;Hat=Cap", 525, "640da37873b6e5d6c0df882fc90c288ab22d2728dac9e512e0a48f0676eaaf11"},
	{"kit SampleSeed(13)", "32eee930a11b6411215ec69958c8a7a6ef13c645641c9f2d347ac98886b3c56c", "Sinopia", "Back=Sky;Head=Round;Hat=None", 330, "b60c49454af2000556e72c221b3caee5c8cc0299bfe3b525924fe84c22d5a88d"},
	{"kit SampleSeed(14)", "1dc7081f8a91e2797d77d18e0490bccdc88226bc3f757f718517cad425f3c9ed", "Mono", "Back=Sky;Head=Round;Hat=Cap", 377, "c73d99d64e43e1cf19bd6b7b862c899e21a0ed92c009099c36aff8130eff597f"},
	{"kit SampleSeed(15)", "1c7e2783f03a6101d8d4ea3f894c1aa91c6f5a1f64f1b70ffd97e7220b35f550", "Kit Colours", "Back=Glow;Head=Round;Hat=None", 385, "e33f9031d11c38cb0101b61adf90d7af5587a1e836aef4c35c3e956281e788e6"},
}

type part struct {
	name   string
	weight int
	inner  string
}

type layer struct {
	name  string
	parts []part
}

// testKit is the shared store-kit fixture (canvas 64 x 64, three layers); the adapter test
// uploads the same parts to assets/v1 and katman.test.ts holds the same literals.
var testKit = []layer{
	{"Back", []part{
		{"Sky", 5, `<rect width="64" height="64" fill="currentColor"/>`},
		{"Glow", 3, `<defs><linearGradient id="k0-g" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="currentColor"/></linearGradient></defs><rect width="64" height="64" fill="url(#k0-g)"/>`},
		{"Blank", 1, `<g id="k0-none"/>`},
	}},
	{"Head", []part{
		{"Round", 4, `<circle cx="32" cy="34" r="18" fill="currentColor" stroke="#111" stroke-width="2"/>`},
		{"Square", 2, `<rect x="14" y="16" width="36" height="36" rx="6" fill="currentColor" stroke="#111" stroke-width="2"/>`},
		{"Ghost", 1, `<path d="M16 50V30a16 16 0 0 1 32 0v20l-6-4-5 4-5-4-5 4-5-4z" fill="#eee" stroke="#111"/><text x="32" y="60" font-size="6" text-anchor="middle">büyü &amp; ş</text>`},
	}},
	{"Hat", []part{
		{"Cap", 3, `<path d="M14 22q18-16 36 0z" fill="currentColor" stroke="#111"/>`},
		{"Crown", 1, `<path d="M18 20l4-12 6 8 4-10 4 10 6-8 4 12z" fill="#e9c46a" stroke="#111"/>`},
		{"None", 6, `<g id="k2-none"/>`},
	}},
}

// piece is one artwork line for makeStore.
type piece struct {
	kind, mime string
	file       string // chain: the file; ipfs: any text (its sha256 is used)
	weight     int
	tier       string
	values     []string
}

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func (p piece) line() string {
	size, cid := len(p.file), ""
	if p.kind == "ipfs" {
		size, cid = 4000, safe.CIDFromDigest(safe.CodecRaw, shaHex(p.file))
	}
	f := []string{p.kind, p.mime, strconv.Itoa(size), shaHex(p.file), cid, strconv.Itoa(p.weight), p.tier, "part"}
	return strings.Join(append(f, p.values...), "|")
}

// kitPieces lays a kit out as the format wants: one on-chain SVG per part,
// tier = layer, the part's name in its layer's column, editions = weight,
// sorted by layer.
func kitPieces(layers []layer, w, h int) []piece {
	var out []piece
	for k, l := range layers {
		for _, p := range l.parts {
			vals := make([]string, len(layers))
			vals[k] = p.name
			out = append(out, piece{"chain", "svg", art.Root(w, h) + p.inner + "</svg>", p.weight, l.name, vals})
		}
	}
	return out
}

func layerNames(layers []layer) string {
	names := make([]string, len(layers))
	for i, l := range layers {
		names[i] = l.name
	}
	return strings.Join(names, "|")
}

// makeStore builds and (optionally) seals a store owned by who.
func makeStore(cur realm, who address, traitTypes, tiers string, ps []piece, sealIt bool) string {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
	id := assets.NewStore(cross(cur), "kit", traitTypes, tiers)
	var ls []string
	for _, p := range ps {
		ls = append(ls, p.line())
	}
	testing.SetRealm(testing.NewUserRealm(who))
	assets.AddArtworks(cross(cur), id, strings.Join(ls, "\n"))
	for i, p := range ps {
		if p.kind != "chain" {
			continue
		}
		testing.SetRealm(testing.NewUserRealm(who))
		assets.AppendBytes(cross(cur), id, int64(i), 0, []byte(p.file))
	}
	if sealIt {
		testing.SetRealm(testing.NewUserRealm(who))
		assets.Seal(cross(cur), id)
	}
	return id
}

func kitStore(cur realm, who address, layers []layer) string {
	n := layerNames(layers)
	return makeStore(cur, who, n, n, kitPieces(layers, 64, 64), true)
}

func params(store, palette string) string {
	return `{"store":` + store + `,"palette":"` + palette + `"}`
}

func setup(cur realm) {
	if isSetup {
		return
	}
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(admin)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, tMinter))
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewUserRealm(Author()))
	Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), selfID)
	testing.SetRealm(testing.NewUserRealm(Author()))
	core.SetEnginePolicy(cross(cur), selfID, core.PolicyOpen)
	isSetup = true
}

func spec(who address, p string, supply int64) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Kit Drop", Symbol: "KIT", Description: "a katman kit", EngineID: selfID, Params: p,
		MaxSupply: supply, RoyaltyBps: 500,
		PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	}
}

// create opens a Draft for creator who (core passes it to GateCreate),
// through the test minter.
func create(cur realm, who address, p string, supply int64) string {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return core.CreateCollection(cross(cur), who, spec(who, p, supply))
}

func secretFor(cid string) string { return strings.Repeat("k", 40) + cid }

func launch(cur realm, who address, cid string, span int64) {
	h := runtime.ChainHeight()
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + span, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)),
	})
}

func mintN(cur realm, buyer address, cid string, n int64) {
	for n > 0 {
		k := n
		if k > core.MaxMintPerTx {
			k = core.MaxMintPerTx
		}
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		core.MintTo(cross(cur), cid, buyer, k)
		n -= k
	}
}

func reveal(cur realm, who address, cid string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
	core.RevealCreatorSecret(cross(cur), cid, secretFor(cid))
}

// skip advances n blocks and keeps the rest of the test context.
func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func decodeURI(uri string) string {
	const p = "data:image/svg+xml;base64,"
	if !strings.HasPrefix(uri, p) {
		panic("not an SVG data URI")
	}
	raw, err := base64.StdEncoding.DecodeString(uri[len(p):])
	if err != nil {
		panic(err)
	}
	return string(raw)
}
