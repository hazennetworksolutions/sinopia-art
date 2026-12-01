// PKGPATH: gno.land/r/test/uploadcontract

// Frontend contract fixtures (sinopia4, WP-F). Prints every JSON read the
// frontend parses, one line each: "CONTRACT <name> <json>". The golden
// Output below locks the realm side (a JSON change fails this filetest);
// frontend/src/chain/uploadContract.test.ts reads this file directly and
// parses the lines with the frontend's parsers (a frontend that no longer
// reads the shape fails there). Update both together:
//   gno test -update-golden-tests ./r/…/engines/upload
//
// Scenario: a mixed store (on-chain SVG ×2 editions, on-chain PNG, IPFS raw,
// IPFS dag-pb) from draft to sealed; Create + Bind; Launch (creator-only, no
// beacon configured); sold out; reveal -> Final; Settle. Every token is
// read through core (TokenURI, TokenMediaInfo, TokenCard, TokenTraits,
// TokenMetadata: the art is core's since sinopia4) and through the adapter.
// A second collection over another sealed store is never bound: core
// refuses its Launch (T14). Create/Launch/MintTo go through an approved
// test minter realm (mint/v1 builds the same core calls).
package uploadcontract

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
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
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
)

const (
	ns         = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	minter     = "gno.land/r/test/upminter"
	uploadPath = "gno.land/r/" + ns + "/sinopia/engines/upload"
	svg        = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#b5332e"/></svg>`
)

var (
	admin  = address(ns)
	artist = testutils.TestAddress("ct-artist")
	other  = testutils.TestAddress("ct-other")
	buyer  = testutils.TestAddress("ct-buyer")
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func pngFile(size int) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(24) + be(16) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("q", size-len(head)-len(tail)) + tail
}

// skip advances n blocks and keeps the rest of the context (testing.SkipHeights
// alone blanks the chain id and the caller).
func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func emit(name, js string) { println("CONTRACT " + name + " " + js) }

func spec(name, sym, desc, params string, n, royaltyBps int64, who address) types.CollectionSpec {
	return types.CollectionSpec{
		Name: name, Symbol: sym, Description: desc, EngineID: uploadPath, Params: params, MaxSupply: n,
		RoyaltyBps: royaltyBps, PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	}
}

func q(s string) string { return strconv.Quote(s) }

// as sets the signer's origin; testing.SetRealm stays inline in main (it must
// sit in the same function as the cross call it is meant for).
func as(who address) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetOriginCaller(who)
}

func main(cur realm) {
	as(admin)
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))
	as(upload.Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	id := upload.Register(cross(cur))
	as(upload.Author())
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)
	emit("core.Engine.upload", core.Engine(id))

	// 1. draft store: declare 5 artworks, then upload the on-chain bytes
	png := pngFile(160)
	dagDigest := shaHex("dag-pb root")
	lines := strings.Join([]string{
		strings.Join([]string{"chain", "svg", strconv.Itoa(len(svg)), shaHex(svg), "", "2", "Rare", "Red square", "Red", ""}, "|"),
		strings.Join([]string{"chain", "png", strconv.Itoa(len(png)), shaHex(png), "", "1", "Legendary", "Grid", "Grey", "Round"}, "|"),
		strings.Join([]string{"ipfs", "png", "7000", shaHex("far"), media.CIDFromDigest(media.CodecRaw, shaHex("far")), "1", "Common", "", "", "Square"}, "|"),
		strings.Join([]string{"ipfs", "jpeg", "2000000", shaHex("big jpeg"), media.CIDFromDigest(media.CodecDagPB, dagDigest), "1", "", "Big", "Blue", ""}, "|"),
	}, "\n")
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	st := assets.NewStore(cross(cur), "Contract set", "Colour|Shape", "Common|Rare|Legendary")
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AddArtworks(cross(cur), st, lines)
	emit("assets.Store.draft", assets.Store(st))
	emit("assets.Artworks.draft", assets.Artworks(st, 0, 50))
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 0, 0, []byte(svg))
	emit("assets.Store.partial", assets.Store(st))
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 1, 0, []byte(png))
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.Seal(cross(cur), st)
	emit("assets.Store.sealed", assets.Store(st))
	emit("assets.Artworks.sealed", assets.Artworks(st, 0, 50))
	emit("assets.ArtworkJSON.1", assets.ArtworkJSON(st, 1))
	emit("assets.Composition", assets.Composition(st))

	// 2. tx A: Create + Bind (draft collection, ready)
	as(artist)
	testing.SetRealm(testing.NewCodeRealm(minter))
	cid := core.CreateCollection(cross(cur), artist, spec("Contract", "CTR", "uploaded art", "store:"+st, 5, 500, artist))
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	upload.Bind(cross(cur), cid)
	emit("core.Collection.draft", core.Collection(cid))
	emit("upload.Status.draft", upload.Status(cid))
	emit("upload.StorageBadge", `"`+upload.StorageBadge(cid)+`"`)
	emit("core.CollectionTraitTypes", core.CollectionTraitTypes(cid))

	// 3. tx B: phase + Launch (creator-only: no beacon is configured here)
	h := runtime.ChainHeight()
	secret := strings.Repeat("c", 40) + cid
	as(artist)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), cid, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 40, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret)})
	emit("upload.SetComposition", upload.SetComposition(cid))
	skip(1)
	as(buyer)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), cid, buyer, 5)
	emit("upload.Status.closed", upload.Status(cid))
	emit("upload.TokenArtwork.hidden", upload.TokenArtwork(cid, "1"))
	emit("upload.TokenTraits.hidden", upload.TokenTraits(cid, "1"))
	emit("upload.TraitsBatch.hidden", upload.TraitsBatch(cid, 0, 50))
	emit("core.TokenMediaInfo.hidden", core.TokenMediaInfo(cid, "1"))
	emit("core.TokenTraits.hidden", core.TokenTraits(cid, "1"))

	// 4. reveal -> Final; every token read
	as(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	emit("core.Provenance.final", core.Provenance(cid))
	emit("upload.Status.final", upload.Status(cid))
	for tid := 1; tid <= 5; tid++ {
		s := strconv.Itoa(tid)
		emit("upload.TokenArtwork."+s, upload.TokenArtwork(cid, s))
		emit("upload.TokenTraits."+s, upload.TokenTraits(cid, s))
		emit("upload.TokenMetadata."+s, upload.TokenMetadata(cid, s))
		img := upload.TokenImage(cid, s)
		uri, err := upload.TokenURI(cid, s)
		emit("upload.TokenImage."+s, `"`+img+`"`)
		emit("upload.TokenURI."+s, `{"uri":"`+uri+`","error":`+strconv.FormatBool(err != nil)+`}`)
		curi, cerr := core.TokenURI(cid, s)
		emit("core.TokenURI."+s, `{"uri":`+q(curi)+`,"error":`+strconv.FormatBool(cerr != nil)+`}`)
		card, _ := core.TokenCard(cid, s)
		emit("core.TokenCard."+s, q(card))
		emit("core.TokenMediaInfo."+s, core.TokenMediaInfo(cid, s))
		emit("core.TokenTraits."+s, core.TokenTraits(cid, s))
		emit("core.TokenMetadata."+s, core.TokenMetadata(cid, s))
	}
	emit("upload.TraitsBatch.final", upload.TraitsBatch(cid, 0, 50))
	as(buyer)
	testing.SetRealm(testing.NewUserRealm(buyer))
	upload.Settle(cross(cur), cid)
	emit("upload.Status.settled", upload.Status(cid))

	// 5. T14: a sealed store never bound -> core refuses the launch
	as(other)
	testing.SetRealm(testing.NewUserRealm(other))
	st2 := assets.NewStore(cross(cur), "Unbound set", "", "")
	as(other)
	testing.SetRealm(testing.NewUserRealm(other))
	assets.AddArtworks(cross(cur), st2, strings.Join([]string{"ipfs", "png", "5000", shaHex("lone"), media.CIDFromDigest(media.CodecRaw, shaHex("lone")), "1", "", "Lone"}, "|"))
	as(other)
	testing.SetRealm(testing.NewUserRealm(other))
	assets.Seal(cross(cur), st2)
	as(other)
	testing.SetRealm(testing.NewCodeRealm(minter))
	cid2 := core.CreateCollection(cross(cur), other, spec("Unbound", "UNB", "never bound", "store:"+st2, 1, 0, other))
	emit("upload.Status.unbound", upload.Status(cid2))
	emit("upload.StorageBadge.unbound", `"`+upload.StorageBadge(cid2)+`"`)
	h = runtime.ChainHeight()
	secret2 := strings.Repeat("d", 40) + cid2
	as(other)
	testing.SetRealm(testing.NewCodeRealm(minter))
	r := revive(func() {
		core.Launch(cross(cur), cid2, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 40, RevealWindow: core.RevealWindowMin,
			CreatorCommit: safe.Commit(runtime.ChainID(), cid2, "creator", secret2)})
	})
	msg := ""
	switch e := r.(type) {
	case string:
		msg = e
	case error:
		msg = e.Error()
	}
	emit("core.Launch.unbound", `{"refused":`+strconv.FormatBool(r != nil)+`,"error":`+q(msg)+`,"state":"`+core.Info(cid2).State.String()+`"}`)
}

// Output:
// CONTRACT core.Engine.upload {"id":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload","pkgPath":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload","name":"Sinopia Upload","version":"2.0.0","description":"Uploaded art: each token shows the artwork of its slot in a sealed asset store (assets/v1), assigned by a permutation keyed by the final salt. Media engine: core serves the file itself (on-chain data URI or ipfs:// CIDv1). Stateful platform engine (store bindings); tiers and traits are assigned by the creator.","license":"artist's own","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06","feeBps":0,"effectiveFeeBps":0,"paramsSchema":"","traitTypes":["Tier","Edition","Storage"],"living":false,"maxSvgBytes":16384,"kind":"media","maxMediaBytes":262144,"fingerprint":"0e414b46db68c64891aadfb4e1fc18ef63d9711907538b659b61b41c7d34efd1","status":"unverified","registeredHeight":123,"reservation":"source","priority":0,"supersededBy":"","deprecatedBy":"","collections":0,"policy":"open","licences":0}
// CONTRACT assets.Store.draft {"id":"1","owner":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r","label":"Contract set","state":"draft","createdHeight":123,"sealedHeight":0,"artworks":4,"slots":5,"onchainN":2,"ipfsN":2,"onchainBytes":267,"received":0,"complete":false,"nextUpload":0,"badge":"mixed","traitTypes":["Colour","Shape"],"tiers":["Common","Rare","Legendary"]}
// CONTRACT assets.Artworks.draft [{"index":0,"kind":"chain","mime":"svg","mimeType":"image/svg+xml","size":107,"have":0,"complete":false,"editions":2,"slotStart":0,"slotEnd":2,"sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","digest":"","cid":"","title":"Red square","tier":"Rare","traits":[{"trait_type":"Colour","value":"Red"}]},{"index":1,"kind":"chain","mime":"png","mimeType":"image/png","size":160,"have":0,"complete":false,"editions":1,"slotStart":2,"slotEnd":3,"sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","digest":"","cid":"","title":"Grid","tier":"Legendary","traits":[{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"}]},{"index":2,"kind":"ipfs","mime":"png","mimeType":"image/png","size":7000,"have":7000,"complete":true,"editions":1,"slotStart":3,"slotEnd":4,"sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","digest":"","cid":"bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","title":"","tier":"Common","traits":[{"trait_type":"Shape","value":"Square"}]},{"index":3,"kind":"ipfs","mime":"jpeg","mimeType":"image/jpeg","size":2000000,"have":2000000,"complete":true,"editions":1,"slotStart":4,"slotEnd":5,"sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","digest":"61856750b9d1807c4a2acdc62955235fd98be2d806a867d0a6fb8bd063189433","cid":"bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","title":"Big","tier":"","traits":[{"trait_type":"Colour","value":"Blue"}]}]
// CONTRACT assets.Store.partial {"id":"1","owner":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r","label":"Contract set","state":"draft","createdHeight":123,"sealedHeight":0,"artworks":4,"slots":5,"onchainN":2,"ipfsN":2,"onchainBytes":267,"received":107,"complete":false,"nextUpload":1,"badge":"mixed","traitTypes":["Colour","Shape"],"tiers":["Common","Rare","Legendary"]}
// CONTRACT assets.Store.sealed {"id":"1","owner":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r","label":"Contract set","state":"sealed","createdHeight":123,"sealedHeight":123,"artworks":4,"slots":5,"onchainN":2,"ipfsN":2,"onchainBytes":267,"received":267,"complete":true,"nextUpload":-1,"badge":"mixed","traitTypes":["Colour","Shape"],"tiers":["Common","Rare","Legendary"]}
// CONTRACT assets.Artworks.sealed [{"index":0,"kind":"chain","mime":"svg","mimeType":"image/svg+xml","size":107,"have":107,"complete":true,"editions":2,"slotStart":0,"slotEnd":2,"sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","digest":"","cid":"","title":"Red square","tier":"Rare","traits":[{"trait_type":"Colour","value":"Red"}]},{"index":1,"kind":"chain","mime":"png","mimeType":"image/png","size":160,"have":160,"complete":true,"editions":1,"slotStart":2,"slotEnd":3,"sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","digest":"","cid":"","title":"Grid","tier":"Legendary","traits":[{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"}]},{"index":2,"kind":"ipfs","mime":"png","mimeType":"image/png","size":7000,"have":7000,"complete":true,"editions":1,"slotStart":3,"slotEnd":4,"sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","digest":"","cid":"bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","title":"","tier":"Common","traits":[{"trait_type":"Shape","value":"Square"}]},{"index":3,"kind":"ipfs","mime":"jpeg","mimeType":"image/jpeg","size":2000000,"have":2000000,"complete":true,"editions":1,"slotStart":4,"slotEnd":5,"sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","digest":"61856750b9d1807c4a2acdc62955235fd98be2d806a867d0a6fb8bd063189433","cid":"bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","title":"Big","tier":"","traits":[{"trait_type":"Colour","value":"Blue"}]}]
// CONTRACT assets.ArtworkJSON.1 {"index":1,"kind":"chain","mime":"png","mimeType":"image/png","size":160,"have":160,"complete":true,"editions":1,"slotStart":2,"slotEnd":3,"sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","digest":"","cid":"","title":"Grid","tier":"Legendary","traits":[{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"}]}
// CONTRACT assets.Composition {"store":"1","sealed":true,"artworks":4,"slots":5,"tiers":[{"name":"Common","artworks":1,"slots":1},{"name":"Rare","artworks":1,"slots":2},{"name":"Legendary","artworks":1,"slots":1}],"untiered":{"artworks":1,"slots":1},"traits":[{"trait_type":"Colour","values":[{"value":"Red","artworks":1,"slots":2},{"value":"Grey","artworks":1,"slots":1},{"value":"Blue","artworks":1,"slots":1}],"none":{"artworks":1,"slots":1}},{"trait_type":"Shape","values":[{"value":"Round","artworks":1,"slots":1},{"value":"Square","artworks":1,"slots":1}],"none":{"artworks":2,"slots":3}}]}
// CONTRACT core.Collection.draft {"cid":"1","name":"Contract","symbol":"CTR","description":"uploaded art","creator":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r","engine":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload","params":"store:1","minter":"gno.land/r/test/upminter","state":"draft","maxSupply":5,"minted":0,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1g78lwnyjlcgeatfa9mra7vkk2jpxz5f30zpgye","primaryPayees":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r:10000","royaltyPayees":"g1vd6z6ctjw35hxazlta047h6lta047h6ln7zn7r:10000","startHeight":0,"endHeight":0,"createdHeight":123,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/1.CTR.0000001","engineAuthor":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06","engineFeeBps":0,"traitTypes":["Tier","Colour","Shape","Edition","Storage"],"access":"open","soulbound":false}
// CONTRACT upload.Status.draft {"cid":"1","upload":true,"state":"draft","store":"1","bound":true,"ready":true,"reason":"ready","badge":"mixed","settled":false,"maxSupply":5,"slots":5}
// CONTRACT upload.StorageBadge "mixed"
// CONTRACT core.CollectionTraitTypes ["Tier","Colour","Shape","Edition","Storage"]
// CONTRACT upload.SetComposition {"collection":"1","store":"1","ready":true,"reason":"ready","set":{"store":"1","sealed":true,"artworks":4,"slots":5,"tiers":[{"name":"Common","artworks":1,"slots":1},{"name":"Rare","artworks":1,"slots":2},{"name":"Legendary","artworks":1,"slots":1}],"untiered":{"artworks":1,"slots":1},"traits":[{"trait_type":"Colour","values":[{"value":"Red","artworks":1,"slots":2},{"value":"Grey","artworks":1,"slots":1},{"value":"Blue","artworks":1,"slots":1}],"none":{"artworks":1,"slots":1}},{"trait_type":"Shape","values":[{"value":"Round","artworks":1,"slots":1},{"value":"Square","artworks":1,"slots":1}],"none":{"artworks":2,"slots":3}}]}}
// CONTRACT upload.Status.closed {"cid":"1","upload":true,"state":"closed","store":"1","bound":true,"ready":true,"reason":"ready","badge":"mixed","settled":false,"maxSupply":5,"slots":5}
// CONTRACT upload.TokenArtwork.hidden {"collection":"1","tid":"1","revealed":false,"ready":false,"reason":"ready"}
// CONTRACT upload.TokenTraits.hidden [{"trait_type":"Status","value":"Unrevealed"}]
// CONTRACT upload.TraitsBatch.hidden [{"tid":"1","traits":[{"trait_type":"Status","value":"Unrevealed"}]},{"tid":"2","traits":[{"trait_type":"Status","value":"Unrevealed"}]},{"tid":"3","traits":[{"trait_type":"Status","value":"Unrevealed"}]},{"tid":"4","traits":[{"trait_type":"Status","value":"Unrevealed"}]},{"tid":"5","traits":[{"trait_type":"Status","value":"Unrevealed"}]}]
// CONTRACT core.TokenMediaInfo.hidden {"source":"placeholder","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}
// CONTRACT core.TokenTraits.hidden [{"trait_type":"Status","value":"Unrevealed"}]
// CONTRACT core.Provenance.final {"cid":"1","chainId":"dev","state":"final","minted":5,"reserved":0,"mode":"reveal","useBeacon":false,"beaconSource":"","round":0,"roundHeight":0,"creatorCommit":"f09c1adcfddfa9447896c520689c88f140e25e85e00c67420e6347d355d24690","beaconCommit":"","entropy":"6183135dc474603a5e80d119a5f5b5adb8fb9e6e39fe86811acb5bbf3bfabc51","creatorSecret":"cccccccccccccccccccccccccccccccccccccccc1","beaconSecret":"","salt":"43b3714df8799d164073cfecb1792cd2efbab694e089fcf41ff40baee653b46c","badge":"creator-only","revealDeadline":1141,"finalHeight":124,"verified":true,"fair":false}
// CONTRACT upload.Status.final {"cid":"1","upload":true,"state":"final","store":"1","bound":true,"ready":true,"reason":"ready","badge":"mixed","settled":false,"maxSupply":5,"slots":5}
// CONTRACT upload.TokenArtwork.1 {"collection":"1","tid":"1","revealed":true,"ready":true,"reason":"ready","store":"1","artwork":2,"slot":3,"edition":1,"editions":1,"assignment":"shuffled","kind":"ipfs","mime":"png","mimeType":"image/png","mimeVerified":false,"size":7000,"sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","digest":"","cid":"bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","uri":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","tier":"Common","tierSource":"creator","title":"","traits":[{"trait_type":"Tier","value":"Common"},{"trait_type":"Shape","value":"Square"},{"trait_type":"Storage","value":"IPFS"}]}
// CONTRACT upload.TokenTraits.1 [{"trait_type":"Tier","value":"Common"},{"trait_type":"Shape","value":"Square"},{"trait_type":"Storage","value":"IPFS"}]
// CONTRACT upload.TokenMetadata.1 {"name":"Contract #1","description":"uploaded art","image":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","image_mime":"image/png","image_sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","image_size":7000,"attributes":[{"trait_type":"Tier","value":"Common"},{"trait_type":"Shape","value":"Square"},{"trait_type":"Storage","value":"IPFS"}],"properties":{"collection":"1","store":"1","artwork":2,"edition":"1/1","storage":"ipfs","cid":"bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","title":"","tier":"Common","tierSource":"creator","assignment":"shuffled","fair":false,"mimeVerified":false}}
// CONTRACT upload.TokenImage.1 ""
// CONTRACT upload.TokenURI.1 {"uri":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","error":false}
// CONTRACT core.TokenURI.1 {"uri":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","error":false}
// CONTRACT core.TokenCard.1 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiI+PHJlY3Qgd2lkdGg9IjUxMiIgaGVpZ2h0PSI1MTIiIGZpbGw9IiMxNjEzMGYiLz48cmVjdCB4PSIxNiIgeT0iMTYiIHdpZHRoPSI0ODAiIGhlaWdodD0iNDgwIiBmaWxsPSJub25lIiBzdHJva2U9IiNiNTMzMmUiIHN0cm9rZS13aWR0aD0iMiIvPjx0ZXh0IHg9IjI1NiIgeT0iNzgiIGZpbGw9IiNlZWVlZWUiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMjQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkNvbnRyYWN0PC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMTE2IiBmaWxsPSIjY2NjY2NjIiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjIwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj4jMTwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjE5NiIgZmlsbD0iI2VlZWVlZSIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QXJ0d29yayAjMzwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjIzMiIgZmlsbD0iI2Q5YTQ0MSIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIxNiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+Q29tbW9uIOKAlCBjcmVhdG9yIHRpZXI8L3RleHQ+PHRleHQgeD0iMjU2IiB5PSIzMTYiIGZpbGw9IiNhYWFhYWEiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPklQRlMgwrcgUE5HIMK3IDYuOCBLQjwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjM0MCIgZmlsbD0iIzg4ODg4OCIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIxMSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+YmFma3JlaWNyZjN2ZW50dnRzaW83NnEzZHk0ZGozY291c3pncjNoNm12aWh1Y2djcnU2dmdiam9pbmE8L3RleHQ+PHRleHQgeD0iMjU2IiB5PSIzNjQiIGZpbGw9IiM4ODg4ODgiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTIiIHRleHQtYW5jaG9yPSJtaWRkbGUiPnNoYTI1NiA1MTJlZWE0NmNlYjM5MjFk4oCmPC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iNDUyIiBmaWxsPSIjNzc3Nzc3IiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjExIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5mdWxsIGltYWdlOiBjb3JlIFRva2VuVVJJPC90ZXh0Pjwvc3ZnPg=="
// CONTRACT core.TokenMediaInfo.1 {"source":"ipfs","mime":"image/png","sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","uri":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","bytes":0}
// CONTRACT core.TokenTraits.1 [{"trait_type":"Tier","value":"Common"},{"trait_type":"Shape","value":"Square"},{"trait_type":"Storage","value":"IPFS"}]
// CONTRACT core.TokenMetadata.1 {"name":"Contract #1","description":"uploaded art","image":"ipfs://bafkreicrf3ventvtsio76q3dy4dj3couszgr3h6mvihucgcru6vgbjoina","image_mime":"image/png","image_sha256":"512eea46ceb3921dff4363c7069d89d4964d1d9fccaa0f411851a7aa60a5c868","attributes":[{"trait_type":"Tier","traitType":"Tier","value":"Common"},{"trait_type":"Shape","traitType":"Shape","value":"Square"},{"trait_type":"Storage","traitType":"Storage","value":"IPFS"}]}
// CONTRACT upload.TokenArtwork.2 {"collection":"1","tid":"2","revealed":true,"ready":true,"reason":"ready","store":"1","artwork":1,"slot":2,"edition":1,"editions":1,"assignment":"shuffled","kind":"chain","mime":"png","mimeType":"image/png","mimeVerified":true,"size":160,"sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","digest":"","cid":"","uri":"","tier":"Legendary","tierSource":"creator","title":"Grid","traits":[{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"},{"trait_type":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenTraits.2 [{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT upload.TokenMetadata.2 {"name":"Contract #2","description":"uploaded art","image":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAAAAAAcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcQAAAABJRU5ErkJggg==","image_mime":"image/png","image_sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","image_size":160,"attributes":[{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"},{"trait_type":"Storage","value":"On-chain"}],"properties":{"collection":"1","store":"1","artwork":1,"edition":"1/1","storage":"onchain","title":"Grid","tier":"Legendary","tierSource":"creator","assignment":"shuffled","fair":false,"mimeVerified":true}}
// CONTRACT upload.TokenImage.2 "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAAAAAAcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcQAAAABJRU5ErkJggg=="
// CONTRACT upload.TokenURI.2 {"uri":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAAAAAAcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcQAAAABJRU5ErkJggg==","error":false}
// CONTRACT core.TokenURI.2 {"uri":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAAAAAAcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcQAAAABJRU5ErkJggg==","error":false}
// CONTRACT core.TokenCard.2 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiI+PHJlY3Qgd2lkdGg9IjUxMiIgaGVpZ2h0PSI1MTIiIGZpbGw9IiMxNjEzMGYiLz48cmVjdCB4PSIxNiIgeT0iMTYiIHdpZHRoPSI0ODAiIGhlaWdodD0iNDgwIiBmaWxsPSJub25lIiBzdHJva2U9IiNiNTMzMmUiIHN0cm9rZS13aWR0aD0iMiIvPjx0ZXh0IHg9IjI1NiIgeT0iNzgiIGZpbGw9IiNlZWVlZWUiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMjQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkNvbnRyYWN0PC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMTE2IiBmaWxsPSIjY2NjY2NjIiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjIwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj4jMjwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjE5NiIgZmlsbD0iI2VlZWVlZSIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+R3JpZDwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjIzMiIgZmlsbD0iI2Q5YTQ0MSIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIxNiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+TGVnZW5kYXJ5IOKAlCBjcmVhdG9yIHRpZXI8L3RleHQ+PHRleHQgeD0iMjU2IiB5PSIzMTYiIGZpbGw9IiNhYWFhYWEiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPlBORyDCtyAxNjAgQiDCtyBzdG9yZWQgb24tY2hhaW48L3RleHQ+PHRleHQgeD0iMjU2IiB5PSIzNjQiIGZpbGw9IiM4ODg4ODgiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTIiIHRleHQtYW5jaG9yPSJtaWRkbGUiPnNoYTI1NiA5NjQ2NmUyNTc5MDNhYjRi4oCmPC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iNDUyIiBmaWxsPSIjNzc3Nzc3IiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjExIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5mdWxsIGltYWdlOiBjb3JlIFRva2VuVVJJPC90ZXh0Pjwvc3ZnPg=="
// CONTRACT core.TokenMediaInfo.2 {"source":"data","mime":"image/png","sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","uri":"","bytes":160}
// CONTRACT core.TokenTraits.2 [{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT core.TokenMetadata.2 {"name":"Contract #2","description":"uploaded art","image":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAAAAAAcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcXFxcQAAAABJRU5ErkJggg==","image_mime":"image/png","image_sha256":"96466e257903ab4bed16bbfb625c1b2e08c91bddd6c3b860dc9f6d0d1dd3e83f","attributes":[{"trait_type":"Tier","traitType":"Tier","value":"Legendary"},{"trait_type":"Colour","traitType":"Colour","value":"Grey"},{"trait_type":"Shape","traitType":"Shape","value":"Round"},{"trait_type":"Storage","traitType":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenArtwork.3 {"collection":"1","tid":"3","revealed":true,"ready":true,"reason":"ready","store":"1","artwork":0,"slot":0,"edition":1,"editions":2,"assignment":"shuffled","kind":"chain","mime":"svg","mimeType":"image/svg+xml","mimeVerified":true,"size":107,"sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","digest":"","cid":"","uri":"","tier":"Rare","tierSource":"creator","title":"Red square","traits":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"1/2"},{"trait_type":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenTraits.3 [{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"1/2"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT upload.TokenMetadata.3 {"name":"Contract #3","description":"uploaded art","image":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","image_mime":"image/svg+xml","image_sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","image_size":107,"attributes":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"1/2"},{"trait_type":"Storage","value":"On-chain"}],"properties":{"collection":"1","store":"1","artwork":0,"edition":"1/2","storage":"onchain","title":"Red square","tier":"Rare","tierSource":"creator","assignment":"shuffled","fair":false,"mimeVerified":true}}
// CONTRACT upload.TokenImage.3 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4="
// CONTRACT upload.TokenURI.3 {"uri":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","error":false}
// CONTRACT core.TokenURI.3 {"uri":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","error":false}
// CONTRACT core.TokenCard.3 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4="
// CONTRACT core.TokenMediaInfo.3 {"source":"data","mime":"image/svg+xml","sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","uri":"","bytes":107}
// CONTRACT core.TokenTraits.3 [{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"1/2"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT core.TokenMetadata.3 {"name":"Contract #3","description":"uploaded art","image":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","image_mime":"image/svg+xml","image_sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","attributes":[{"trait_type":"Tier","traitType":"Tier","value":"Rare"},{"trait_type":"Colour","traitType":"Colour","value":"Red"},{"trait_type":"Edition","traitType":"Edition","value":"1/2"},{"trait_type":"Storage","traitType":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenArtwork.4 {"collection":"1","tid":"4","revealed":true,"ready":true,"reason":"ready","store":"1","artwork":0,"slot":1,"edition":2,"editions":2,"assignment":"shuffled","kind":"chain","mime":"svg","mimeType":"image/svg+xml","mimeVerified":true,"size":107,"sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","digest":"","cid":"","uri":"","tier":"Rare","tierSource":"creator","title":"Red square","traits":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"2/2"},{"trait_type":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenTraits.4 [{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"2/2"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT upload.TokenMetadata.4 {"name":"Contract #4","description":"uploaded art","image":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","image_mime":"image/svg+xml","image_sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","image_size":107,"attributes":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"2/2"},{"trait_type":"Storage","value":"On-chain"}],"properties":{"collection":"1","store":"1","artwork":0,"edition":"2/2","storage":"onchain","title":"Red square","tier":"Rare","tierSource":"creator","assignment":"shuffled","fair":false,"mimeVerified":true}}
// CONTRACT upload.TokenImage.4 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4="
// CONTRACT upload.TokenURI.4 {"uri":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","error":false}
// CONTRACT core.TokenURI.4 {"uri":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","error":false}
// CONTRACT core.TokenCard.4 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4="
// CONTRACT core.TokenMediaInfo.4 {"source":"data","mime":"image/svg+xml","sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","uri":"","bytes":107}
// CONTRACT core.TokenTraits.4 [{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"2/2"},{"trait_type":"Storage","value":"On-chain"}]
// CONTRACT core.TokenMetadata.4 {"name":"Contract #4","description":"uploaded art","image":"data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxyZWN0IHdpZHRoPSI4IiBoZWlnaHQ9IjgiIGZpbGw9IiNiNTMzMmUiLz48L3N2Zz4=","image_mime":"image/svg+xml","image_sha256":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","attributes":[{"trait_type":"Tier","traitType":"Tier","value":"Rare"},{"trait_type":"Colour","traitType":"Colour","value":"Red"},{"trait_type":"Edition","traitType":"Edition","value":"2/2"},{"trait_type":"Storage","traitType":"Storage","value":"On-chain"}]}
// CONTRACT upload.TokenArtwork.5 {"collection":"1","tid":"5","revealed":true,"ready":true,"reason":"ready","store":"1","artwork":3,"slot":4,"edition":1,"editions":1,"assignment":"shuffled","kind":"ipfs","mime":"jpeg","mimeType":"image/jpeg","mimeVerified":false,"size":2000000,"sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","digest":"61856750b9d1807c4a2acdc62955235fd98be2d806a867d0a6fb8bd063189433","cid":"bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","uri":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","tier":"","tierSource":"creator","title":"Big","traits":[{"trait_type":"Colour","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}]}
// CONTRACT upload.TokenTraits.5 [{"trait_type":"Colour","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}]
// CONTRACT upload.TokenMetadata.5 {"name":"Contract #5","description":"uploaded art","image":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","image_mime":"image/jpeg","image_sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","image_size":2000000,"attributes":[{"trait_type":"Colour","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}],"properties":{"collection":"1","store":"1","artwork":3,"edition":"1/1","storage":"ipfs","cid":"bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","title":"Big","tier":"","tierSource":"creator","assignment":"shuffled","fair":false,"mimeVerified":false}}
// CONTRACT upload.TokenImage.5 ""
// CONTRACT upload.TokenURI.5 {"uri":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","error":false}
// CONTRACT core.TokenURI.5 {"uri":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","error":false}
// CONTRACT core.TokenCard.5 "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiI+PHJlY3Qgd2lkdGg9IjUxMiIgaGVpZ2h0PSI1MTIiIGZpbGw9IiMxNjEzMGYiLz48cmVjdCB4PSIxNiIgeT0iMTYiIHdpZHRoPSI0ODAiIGhlaWdodD0iNDgwIiBmaWxsPSJub25lIiBzdHJva2U9IiNiNTMzMmUiIHN0cm9rZS13aWR0aD0iMiIvPjx0ZXh0IHg9IjI1NiIgeT0iNzgiIGZpbGw9IiNlZWVlZWUiIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMjQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkNvbnRyYWN0PC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMTE2IiBmaWxsPSIjY2NjY2NjIiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjIwIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj4jNTwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjE5NiIgZmlsbD0iI2VlZWVlZSIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QmlnPC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMjMyIiBmaWxsPSIjZDlhNDQxIiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjE2IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5ubyB0aWVyPC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMzE2IiBmaWxsPSIjYWFhYWFhIiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjE0IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5JUEZTIMK3IEpQRUcgwrcgMTk1My4xIEtCPC90ZXh0Pjx0ZXh0IHg9IjI1NiIgeT0iMzQwIiBmaWxsPSIjODg4ODg4IiBmb250LWZhbWlseT0ibW9ub3NwYWNlIiBmb250LXNpemU9IjExIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj5iYWZ5YmVpZGJxdnR2Ym9vcnFiNmV1a3dueXl1dmtpMjczZ2Y2ZndhZ3ZidDViangzcnBpZ2dnZXVnbTwvdGV4dD48dGV4dCB4PSIyNTYiIHk9IjM2NCIgZmlsbD0iIzg4ODg4OCIgZm9udC1mYW1pbHk9Im1vbm9zcGFjZSIgZm9udC1zaXplPSIxMiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+c2hhMjU2IGI1MWVlYzI1MGYwOWE1NzHigKY8L3RleHQ+PHRleHQgeD0iMjU2IiB5PSI0NTIiIGZpbGw9IiM3Nzc3NzciIGZvbnQtZmFtaWx5PSJtb25vc3BhY2UiIGZvbnQtc2l6ZT0iMTEiIHRleHQtYW5jaG9yPSJtaWRkbGUiPmZ1bGwgaW1hZ2U6IGNvcmUgVG9rZW5VUkk8L3RleHQ+PC9zdmc+"
// CONTRACT core.TokenMediaInfo.5 {"source":"ipfs","mime":"image/jpeg","sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","uri":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","bytes":0}
// CONTRACT core.TokenTraits.5 [{"trait_type":"Colour","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}]
// CONTRACT core.TokenMetadata.5 {"name":"Contract #5","description":"uploaded art","image":"ipfs://bafybeidbqvtvboorqb6eukwnyyuvki273gf6fwagvbt5bjx3rpigggeugm","image_mime":"image/jpeg","image_sha256":"b51eec250f09a571bfab2a1a8632729ef8af68e98c71cbabd4c46ac9d863e1ca","attributes":[{"trait_type":"Colour","traitType":"Colour","value":"Blue"},{"trait_type":"Storage","traitType":"Storage","value":"IPFS"}]}
// CONTRACT upload.TraitsBatch.final [{"tid":"1","traits":[{"trait_type":"Tier","value":"Common"},{"trait_type":"Shape","value":"Square"},{"trait_type":"Storage","value":"IPFS"}]},{"tid":"2","traits":[{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Colour","value":"Grey"},{"trait_type":"Shape","value":"Round"},{"trait_type":"Storage","value":"On-chain"}]},{"tid":"3","traits":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"1/2"},{"trait_type":"Storage","value":"On-chain"}]},{"tid":"4","traits":[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Colour","value":"Red"},{"trait_type":"Edition","value":"2/2"},{"trait_type":"Storage","value":"On-chain"}]},{"tid":"5","traits":[{"trait_type":"Colour","value":"Blue"},{"trait_type":"Storage","value":"IPFS"}]}]
// CONTRACT upload.Status.settled {"cid":"1","upload":true,"state":"final","store":"1","bound":true,"ready":true,"reason":"ready","badge":"mixed","settled":true,"maxSupply":5,"slots":5}
// CONTRACT upload.Status.unbound {"cid":"2","upload":true,"state":"draft","store":"2","bound":false,"ready":false,"reason":"unbound","badge":"unbound","settled":false,"maxSupply":1,"slots":1}
// CONTRACT upload.StorageBadge.unbound "unbound"
// CONTRACT core.Launch.unbound {"refused":true,"error":"launch refused by engine: collection 2 is not bound to store 2 (call Bind first)","state":"draft"}
