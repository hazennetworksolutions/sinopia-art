// PKGPATH: gno.land/r/test/upreentry

// WP0 / H-U1 (docs/uploaded-collections.md §14.1 T15, §19): during core's
// TokenURI / TokenTraits / TokenMetadata the engine adapter re-enters core
// (Info, Provenance) and reads a third realm (the store). Expected: no
// crossing or readonly surprise; the stored SVG comes back byte-identical.
package upreentry

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/adapter"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/probe"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/store"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	creator = testutils.TestAddress("up-creator")
	buyer   = testutils.TestAddress("up-buyer")
	beacon  = testutils.TestAddress("up-beacon")
	thief   = testutils.TestAddress("up-thief")
)

const probePath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/probe"

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func newStore(cur realm, mime, body string) string {
	testing.SetRealm(testing.NewUserRealm(creator))
	id := store.NewStore(cross(cur), mime, int64(len(body)), shaHex(body))
	testing.SetRealm(testing.NewUserRealm(creator))
	store.AppendText(cross(cur), id, 0, body)
	testing.SetRealm(testing.NewUserRealm(creator))
	store.Seal(cross(cur), id)
	return id
}

// finalCollection runs Create -> Launch -> BeaconCommit -> Mint -> reveals.
func finalCollection(cur realm, engineID, params string) string {
	testing.SetOriginCaller(creator)
	cid := probe.Create(cross(cur), creator, engineID, params, 1)
	cs, bs := strings.Repeat("c", 40)+cid, strings.Repeat("b", 40)+cid
	h := runtime.ChainHeight()
	probe.Launch(cross(cur), cid, h+10, h+110, safe.Commit(runtime.ChainID(), cid, "creator", cs))
	testing.SetRealm(testing.NewUserRealm(beacon))
	core.BeaconCommit(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "beacon", bs))
	skip(10)
	probe.Mint(cross(cur), cid, buyer, 1)
	uri, _ := core.TokenURI(cid, "1")
	println("before final placeholder:", strings.Contains(decode(uri), "Unrevealed"))
	testing.SetRealm(testing.NewUserRealm(creator))
	core.RevealCreatorSecret(cross(cur), cid, cs)
	testing.SetRealm(testing.NewUserRealm(beacon))
	core.RevealBeaconSecret(cross(cur), cid, bs)
	return cid
}

func decode(uri string) string {
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(uri, "data:image/svg+xml;base64,"))
	if err != nil {
		panic(err)
	}
	return string(raw)
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, probePath))
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpBeacon, beacon.String()))

	id := adapter.Register(cross(cur))
	println("registered:", id)
	testing.SetRealm(testing.NewUserRealm(adapter.Author()))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	svg := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c33"/></svg>`
	sid := newStore(cur, "image/svg+xml", svg)
	png := "\x89PNG\r\n\x1a\nfake"
	pid := newStore(cur, "image/png", png)

	// T1 art-theft guard runs in the creator's Create tx (OriginCaller).
	testing.SetOriginCaller(thief)
	r := revive(func() { probe.Create(cross(cur), thief, id, "store:"+sid, 1) })
	println("thief create refused:", r != nil)

	cid := finalCollection(cur, id, "store:"+sid)
	println("state:", core.Info(cid).State.String())

	uri, err := core.TokenURI(cid, "1") // core -> adapter -> core.Info/Provenance -> store
	println("core.TokenURI err:", err == nil, "stored svg back:", decode(uri) == svg)
	println("core.TokenTraits:", core.TokenTraits(cid, "1")[:60])
	println("core.TokenMetadata has image:", strings.Contains(core.TokenMetadata(cid, "1"), uri))
	println("adapter.TokenURI == store.DataURI:", adapter.TokenURI(cid, "1") == store.DataURI(sid))
	println("tx-path probe.URI len:", probe.URI(cross(cur), cid, "1") == len(uri))

	// Snipe resistance: any seed but core's own yields the generic card.
	seed := engine.SampleSeed(1)
	println("RenderWith '' = card:", strings.Contains(decode(core.RenderWith(id, "", seed)), "upload"))
	testing.SetOriginCaller(creator)
	println("RenderWith store params, owner signer = card:",
		strings.Contains(decode(core.RenderWith(id, "store:"+sid, seed)), "upload"))
	testing.SetOriginCaller(address(""))
	r = revive(func() { core.RenderWith(id, "store:"+sid, seed) })
	println("RenderWith store params, no signer (qeval) aborts:", r != nil)

	// Raster store: core shows a certificate, the adapter the data URI.
	cid2 := finalCollection(cur, id, "store:"+pid)
	uri2, _ := core.TokenURI(cid2, "1")
	println("png via core = certificate:", strings.Contains(decode(uri2), "certificate image/png"))
	println("png via adapter:", adapter.TokenURI(cid2, "1") == "data:image/png;base64,"+base64.StdEncoding.EncodeToString([]byte(png)))
	println("collections:", strconv.Itoa(int(core.CollectionCount())))
}

// Output:
// registered: gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/adapter
// thief create refused: true
// before final placeholder: true
// state: final
// core.TokenURI err: true stored svg back: true
// core.TokenTraits: [{"trait_type":"Artwork","value":"store 1"},{"trait_type":"S
// core.TokenMetadata has image: true
// adapter.TokenURI == store.DataURI: true
// tx-path probe.URI len: true
// RenderWith '' = card: true
// RenderWith store params, owner signer = card: true
// RenderWith store params, no signer (qeval) aborts: true
// before final placeholder: true
// png via core = certificate: true
// png via adapter: true
// collections: 2
