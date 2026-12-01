package upload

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

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Integration fixtures: real core, real assets/v1, this adapter, and a
// test minter realm (tMinter, approved by minter.add) that calls core the
// way mint/v1 does (CreateCollection, Launch, MintTo), so these tests do not
// depend on mint/v1 (WP-D). The paid-mint + market path is
// z_upload_flow_filetest.gno. Test-mode rules (realms/README.md):
// testing.SetRealm sits in the same function as the cross call it is meant
// for; revive() keeps partial writes; realm state persists across the tests
// of this package.

const (
	ns       = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	tMinter  = "gno.land/r/test/upminter"
	selfID   = "gno.land/r/" + ns + "/sinopia/engines/upload"
	assetsID = "gno.land/r/" + ns + "/sinopia/assets/v1"
)

var (
	admin    = address(ns) // core's initial admin and this engine's author
	creator  = testutils.TestAddress("up-creator")
	alice    = testutils.TestAddress("up-alice")
	bob      = testutils.TestAddress("up-bob")
	thief    = testutils.TestAddress("up-thief")
	isSetup  bool
	assetsAd = chain.PackageAddress(assetsID)
)

func setup(cur realm) {
	if isSetup {
		return
	}
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(admin)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, tMinter))
	// the card fingerprint is reserved for the author in core's source:
	// the author signs Register (I-14)
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewUserRealm(Author()))
	Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(Author()))
	core.ClaimEngine(cross(cur), selfID)
	core.SetEnginePolicy(cross(cur), selfID, core.PolicyOpen)
	isSetup = true
}

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// pngFile is a header-valid PNG of exactly size bytes (>= 45).
func pngFile(w, h, size int, salt string) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	pad := size - len(head) - len(tail)
	fill := strings.Repeat(salt+"#", pad/(len(salt)+1)+1)[:pad]
	return head + fill + tail
}

func svgFile(label string) string {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c33"/>` +
		`<text x="1" y="5">` + label + `</text></svg>`
}

// bigSVG is an allowlisted SVG of exactly n bytes (n >= 120).
func bigSVG(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`
	tail := `</svg>`
	el := `<rect x="12" y="34" width="56" height="78" fill="#a1b2c3"/>`
	body := strings.Repeat(el, (n-len(head)-len(tail))/len(el))
	pad := n - len(head) - len(tail) - len(body)
	if pad < 13 {
		body = body[:len(body)-len(el)]
		pad += len(el)
	}
	return head + body + `<desc>` + strings.Repeat("x", pad-13) + `</desc>` + tail
}

func rawCID(body string) string { return media.CIDFromDigest(media.CodecRaw, shaHex(body)) }

// art is one artwork for makeStore: body != "" means on-chain bytes.
type art struct {
	kind, mime string
	body       string // chain: the file; ipfs: any distinct text (its sha256 is used)
	size       int    // ipfs only
	editions   int
	tier       string
	title      string
	values     []string
}

func chainPNG(salt string, size, editions int, tier string, values ...string) art {
	return art{kind: "chain", mime: "png", body: pngFile(32, 32, size, salt), editions: editions, tier: tier, title: "PNG " + salt, values: values}
}

func chainSVG(label string, editions int, tier string, values ...string) art {
	return art{kind: "chain", mime: "svg", body: svgFile(label), editions: editions, tier: tier, title: "SVG " + label, values: values}
}

func ipfsArt(salt string, editions int, tier string, values ...string) art {
	return art{kind: "ipfs", mime: "png", body: "ipfs " + salt, size: 4000, editions: editions, tier: tier, title: "IPFS " + salt, values: values}
}

func (a art) line() string {
	sha := shaHex(a.body)
	size, cid := len(a.body), ""
	if a.kind == "ipfs" {
		size, cid = a.size, rawCID(a.body)
	}
	f := []string{a.kind, a.mime, strconv.Itoa(size), sha, cid, strconv.Itoa(a.editions), a.tier, a.title}
	return strings.Join(append(f, a.values...), "|")
}

// makeStore builds and (optionally) seals a store owned by who.
func makeStore(cur realm, who address, traitTypes, tiers string, arts []art, sealIt bool) string {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
	id := assets.NewStore(cross(cur), "test store", traitTypes, tiers)
	for i := 0; i < len(arts); i += assets.MaxBatch {
		end := i + assets.MaxBatch
		if end > len(arts) {
			end = len(arts)
		}
		var ls []string
		for _, a := range arts[i:end] {
			ls = append(ls, a.line())
		}
		testing.SetRealm(testing.NewUserRealm(who))
		assets.AddArtworks(cross(cur), id, strings.Join(ls, "\n"))
	}
	for i, a := range arts {
		if a.kind != "chain" {
			continue
		}
		for off := 0; off < len(a.body); off += assets.MaxChunk {
			end := off + assets.MaxChunk
			if end > len(a.body) {
				end = len(a.body)
			}
			testing.SetRealm(testing.NewUserRealm(who))
			assets.AppendBytes(cross(cur), id, int64(i), int64(off), []byte(a.body[off:end]))
		}
	}
	if sealIt {
		testing.SetRealm(testing.NewUserRealm(who))
		assets.Seal(cross(cur), id)
	}
	return id
}

func slotsOf(arts []art) int64 {
	var n int64
	for _, a := range arts {
		n += int64(a.editions)
	}
	return n
}

// uploadSpec is the collection mint/v1's Create would build: creator 100 %
// of primary and royalty, 5 % royalty.
func uploadSpec(who address, engineID, params string, supply int64) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Upload Drop", Symbol: "UPL", Description: "uploaded art", EngineID: engineID, Params: params,
		MaxSupply: supply, RoyaltyBps: 500,
		PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	}
}

// create opens a Draft upload collection signed by who (OriginCaller is
// what ValidateParams checks), through the test minter.
func create(cur realm, who address, params string, supply int64) string {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return core.CreateCollection(cross(cur), who, uploadSpec(who, selfID, params, supply))
}

// createSpec is create with a caller-built spec (payee tests).
func createSpec(cur realm, who address, spec types.CollectionSpec) string {
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return core.CreateCollection(cross(cur), who, spec)
}

func bind(cur realm, who address, cid string) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(who))
	Bind(cross(cur), cid)
}

func secretFor(cid string) string { return strings.Repeat("u", 40) + cid }

// launchSpec is a sale h+1 .. h+span without the beacon (none is
// configured in unit tests: creator-only, not fair).
func launchSpec(cid string, span int64) types.LaunchSpec {
	h := runtime.ChainHeight()
	return types.LaunchSpec{
		StartHeight: h + 1, EndHeight: h + span, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secretFor(cid)),
	}
}

// launch schedules the sale through the test minter (core runs CheckLaunch).
func launch(cur realm, who address, cid string, span int64) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.Launch(cross(cur), cid, launchSpec(cid, span))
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

// finalDrop: store -> Create -> Bind -> Launch -> mint `minted` (all if
// minted == slots, else the sale window runs out) -> reveal -> Final.
func finalDrop(cur realm, traitTypes, tiers string, arts []art, minted int64) (cid, store string) {
	setup(cur)
	store = makeStore(cur, creator, traitTypes, tiers, arts, true)
	slots := slotsOf(arts)
	cid = create(cur, creator, "store:"+store, slots)
	bind(cur, creator, cid)
	launch(cur, creator, cid, 40)
	skip(1)
	mintN(cur, alice, cid, minted)
	if minted < slots {
		skip(41)
	}
	reveal(cur, creator, cid)
	return cid, store
}

// skip advances n blocks and keeps the rest of the test context
// (testing.SkipHeights replaces it, blanking the chain id and caller).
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
		panic("not an SVG data URI: " + uri[:40])
	}
	raw, err := base64.StdEncoding.DecodeString(uri[len(p):])
	if err != nil {
		panic(err)
	}
	return string(raw)
}

func saltOfCID(cid string) string { return core.Salt(cid) }
