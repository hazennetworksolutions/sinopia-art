// PKGPATH: gno.land/r/test/corecontract

// Frontend <-> core contract (sinopia4, WP-Z; requested by WP-I). Prints the
// core JSON the site parses, from real core writers, as
// "CONTRACT <name> <json>" lines. frontend/src/chain/core4.test.ts reads the
// golden "// Output:" of this file directly, so a change of a core writer
// fails here first (update the golden with -update-golden-tests) and then in
// the frontend schema test until the site is adapted. Same pattern as
// engines/upload z_upload_contract_filetest.gno.
//
// Shapes: Version; Collection draft (per-collection trait list) and open
// Final; Provenance open; Engine media (claimed) and superseded (a squat
// passed by a reservation-backed registration); TokenMediaInfo for the four
// sources (placeholder before Final, data, ipfs, card); TokenURI of the data
// token; TokenCard of the card token; CollectionsByEngine; the in-source
// ReservedFingerprints table; Reservation (active and none); the access
// policy (I-19): EnginePolicy, a licensed collection and engine, Licence,
// Licences, Licensed, ParamsTaken and CreateRefusal texts; core-final round:
// TokenState with firstOwner, FirstOwner, a Final soulbound collection.
package corecontract

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var (
	admin    = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author   = testutils.TestAddress("cc-author")
	squatter = testutils.TestAddress("cc-squatter")
	creator  = testutils.TestAddress("cc-creator")
)

const (
	minter  = "gno.land/r/test/ccminter"
	cidRaw  = "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq"
	saltA   = "contract-reservation-salt-0123456789"
	saltB   = "contract-reservation-salt-abcdefghij"
	artSVG  = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#b5332e"/></svg>`
	cardSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><desc>card</desc></svg>`
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func be(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }

func png(w, h, size int) string {
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("p", size-len(head)-len(tail)) + tail
}

// media is a media engine: token 1 an on-chain PNG, token 2 an IPFS file,
// anything else no media (core shows the checked card). Params "custom"
// gives the collection its own trait list.
type media struct{}

func (media) Manifest() engine.Manifest {
	return engine.Manifest{Name: "ContractMedia", Version: "1.0.0", Description: "contract fixture", License: "CC0-1.0",
		Author: author, TraitTypes: []string{"Mood"}, MaxSVGBytes: 4096, Kind: engine.KindMedia, MaxMediaBytes: 1024}
}
func (media) ValidateParams(p string) error { return nil }
func (media) TraitTypes(p string) []string {
	if p == "custom" {
		return []string{"Colour", "Mood"}
	}
	return []string{"Mood"}
}
func (media) CheckLaunch(cid, p string, n int64) error { return nil }
func (media) Traits(in engine.Input) []engine.Trait {
	if in.Params == "custom" {
		return []engine.Trait{{Type: "Colour", Value: "Red"}, {Type: "Mood", Value: "calm"}}
	}
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}
func (media) Render(in engine.Input) string { return cardSVG }
func (media) Media(in engine.Input) engine.Media {
	switch in.TokenID {
	case "1":
		p := png(4, 4, 400)
		return engine.Media{Mime: engine.MimePNG, Data: p, Sha256: shaHex(p)}
	case "2":
		// a raw CID's digest is the file's sha256 (core checks the pair)
		_, digest, _ := safe.ParseCIDv1(cidRaw)
		return engine.Media{Mime: engine.MimeWebP, URI: "ipfs://" + cidRaw, Sha256: digest}
	}
	return engine.Media{}
}

// art is an svg engine naming its author; the squatter and the author
// register the same art (same fingerprint) from two realms.
type art struct{ a address }

func (e art) Manifest() engine.Manifest {
	return engine.Manifest{Name: "Squatted", Version: "1.0.0", Description: "copy", License: "CC-BY-4.0",
		Author: e.a, TraitTypes: []string{"Palette"}, MaxSVGBytes: 4096, Kind: engine.KindSVG}
}
func (art) ValidateParams(p string) error            { return nil }
func (art) TraitTypes(p string) []string             { return []string{"Palette"} }
func (art) CheckLaunch(cid, p string, n int64) error { return nil }
func (art) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Palette", Value: "red"}}
}
func (art) Render(in engine.Input) string      { return artSVG }
func (art) Media(in engine.Input) engine.Media { return engine.Media{} }

func spec(id, params string, n int64) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Badges", Symbol: "BDG", EngineID: id, Params: params, MaxSupply: n, RoyaltyBps: 500,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	}
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func out(name, json string) { println("CONTRACT", name, json) }

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))
	out("Version", `"`+core.Version()+`"`)

	// media engine, claimed
	testing.SetOriginCaller(author)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/corecontract"))
	mid := core.RegisterEngine(cross(cur), media{}, "")
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), mid)
	core.SetEnginePolicy(cross(cur), mid, core.PolicyOpen)

	// reservation by the author, a squat after it, then the author's
	// reservation-backed registration supersedes the squat
	fp := shaHex(artSVG)
	testing.SetRealm(testing.NewUserRealm(author))
	core.ReserveFingerprint(cross(cur), core.ReservationCommit(runtime.ChainID(), fp, author, saltA))
	skip(1)
	testing.SetOriginCaller(squatter)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/ccsquat"))
	sid := core.RegisterEngine(cross(cur), art{a: squatter}, "")
	testing.SetOriginCaller(author)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/ccart"))
	core.RegisterEngine(cross(cur), art{a: author}, saltA)
	out("Engine.superseded", core.Engine(sid))

	// a second reservation stays pending (Reservation read)
	commitB := core.ReservationCommit(runtime.ChainID(), fp, author, saltB)
	testing.SetRealm(testing.NewUserRealm(author))
	core.ReserveFingerprint(cross(cur), commitB)
	skip(1)
	out("Reservation.active", core.Reservation(author, commitB))
	out("Reservation.none", core.Reservation(squatter, commitB))
	out("ReservationCommit.preimage", `"art|fpres|v1|`+runtime.ChainID()+`|`+fp+`|`+author.String()+`|`+saltB+`"`)
	out("ReservationCommit.value", `"`+commitB+`"`)

	// draft collection with its own trait list
	testing.SetRealm(testing.NewCodeRealm(minter))
	draft := core.CreateCollection(cross(cur), creator, spec(mid, "custom", 10))
	out("Collection.draft", core.Collection(draft))

	// open collection: placeholder before Final, then the three media sources
	testing.SetRealm(testing.NewCodeRealm(minter))
	open := core.CreateCollection(cross(cur), creator, spec(mid, "", 3))
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), open, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 20, Mode: types.ModeOpen})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), open, creator, 3)
	out("TokenMediaInfo.placeholder", core.TokenMediaInfo(open, "1"))
	testing.SetRealm(testing.NewUserRealm(creator))
	core.Finalize(cross(cur), open)
	out("Collection.open", core.Collection(open))
	out("Provenance.open", core.Provenance(open))
	out("Salt.open", `"`+core.Salt(open)+`"`)
	out("TokenMediaInfo.data", core.TokenMediaInfo(open, "1"))
	out("TokenMediaInfo.ipfs", core.TokenMediaInfo(open, "2"))
	out("TokenMediaInfo.card", core.TokenMediaInfo(open, "3"))
	uri, _ := core.TokenURI(open, "1")
	out("TokenURI.data", `"`+uri+`"`)
	uri, _ = core.TokenURI(open, "2")
	out("TokenURI.ipfs", `"`+uri+`"`)
	c, _ := core.TokenCard(open, "3")
	out("TokenCard.card", `"`+c+`"`)
	out("TokenTraits.open", core.TokenTraits(open, "1"))
	out("TokenState.open", core.TokenState(open, "1"))
	out("FirstOwner.open", `"`+core.FirstOwner(open, "1").String()+`"`)
	out("Engine.media", core.Engine(mid))
	out("CollectionsByEngine.media", core.CollectionsByEngine(mid, 0, 50))
	out("ReservedFingerprints", core.ReservedFingerprints())

	// I-19 access policy: the author's reserved art goes licensed; the
	// creator holds a 2-collection licence at 1% and creates with params
	const lid = "gno.land/r/test/ccart"
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), lid)
	out("EnginePolicy.default", `"`+core.EnginePolicy(lid)+`"`)
	core.SetEnginePolicy(cross(cur), lid, core.PolicyLicensed)
	core.GrantLicence(cross(cur), lid, creator, 2, 100)
	testing.SetRealm(testing.NewCodeRealm(minter))
	lc := core.CreateCollection(cross(cur), creator, spec(lid, "p1", 5))
	out("Collection.licensed", core.Collection(lc))
	out("Engine.licensed", core.Engine(lid))
	out("Licence.creator", core.Licence(lid, creator))
	out("Licence.none", core.Licence(lid, squatter))
	out("Licences", core.Licences(lid, 0, 50))
	out("Licensed.creator", boolJSON(core.Licensed(lid, creator)))
	out("ParamsTaken.p1", `"`+core.ParamsTaken(lid, "p1")+`"`)
	out("ParamsTaken.free", `"`+core.ParamsTaken(lid, "p2")+`"`)
	out("CreateRefusal.ok", `"`+core.CreateRefusal(lid, creator, "p2")+`"`)
	out("CreateRefusal.licence", `"`+core.CreateRefusal(lid, squatter, "")+`"`)
	out("CreateRefusal.params", `"`+core.CreateRefusal(lid, author, "p1")+`"`)
	testing.SetRealm(testing.NewUserRealm(author))
	core.SetEnginePolicy(cross(cur), lid, core.PolicyClosed)
	out("CreateRefusal.closed", `"`+core.CreateRefusal(lid, creator, "p2")+`"`)

	// a non-transferable (soulbound) open badge collection, Final (I-20)
	sb := spec(mid, "", 2)
	sb.RoyaltyBps, sb.Soulbound = 0, true
	testing.SetRealm(testing.NewCodeRealm(minter))
	soul := core.CreateCollection(cross(cur), creator, sb)
	h = runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), soul, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 20, Mode: types.ModeOpen})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), soul, creator, 2)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.Finalize(cross(cur), soul)
	out("Collection.soulbound", core.Collection(soul))
}

func boolJSON(b bool) string {
	if b {
		return "true"
	}
	return "false"
}

// Output:
// CONTRACT Version "sinopia-core/4"
// CONTRACT Engine.superseded {"id":"gno.land/r/test/ccsquat","pkgPath":"gno.land/r/test/ccsquat","name":"Squatted","version":"1.0.0","description":"copy","license":"CC-BY-4.0","author":"g1vd3j6um3w4shgar9wf047h6lta047h6lvruftl","feeBps":0,"effectiveFeeBps":0,"paramsSchema":"","traitTypes":["Palette"],"living":false,"maxSvgBytes":4096,"kind":"svg","maxMediaBytes":0,"fingerprint":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","status":"superseded","registeredHeight":124,"reservation":"","priority":124,"supersededBy":"gno.land/r/test/ccart","deprecatedBy":"","collections":0,"policy":"closed","licences":0}
// CONTRACT Reservation.active {"author":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","commit":"c9ba22f3878fa2165e0deef44d5c1adb9cf290d27a3a00c849075b590ac5b70c","height":124,"validFrom":125,"expires":170124,"active":true}
// CONTRACT Reservation.none null
// CONTRACT ReservationCommit.preimage "art|fpres|v1|dev|c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9|g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99|contract-reservation-salt-abcdefghij"
// CONTRACT ReservationCommit.value "c9ba22f3878fa2165e0deef44d5c1adb9cf290d27a3a00c849075b590ac5b70c"
// CONTRACT Collection.draft {"cid":"1","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/corecontract","params":"custom","minter":"gno.land/r/test/ccminter","state":"draft","maxSupply":10,"minted":0,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1g78lwnyjlcgeatfa9mra7vkk2jpxz5f30zpgye","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":0,"endHeight":0,"createdHeight":125,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/1.BDG.0000001","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":0,"traitTypes":["Colour","Mood"],"access":"open","soulbound":false}
// CONTRACT TokenMediaInfo.placeholder {"source":"placeholder","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}
// CONTRACT Collection.open {"cid":"2","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/corecontract","params":"","minter":"gno.land/r/test/ccminter","state":"final","maxSupply":3,"minted":3,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1qkej75qfqht0d4mqay9j87q2gc8jqa920d6j2r","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":126,"endHeight":145,"createdHeight":125,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/2.BDG.0000002","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":0,"traitTypes":["Mood"],"access":"open","soulbound":false,"mode":"open","revealDeadline":126,"useBeacon":false,"beaconSource":"","badge":"open","fair":false,"salt":"de96288d69e7e6ebe46101b658acbc79a753c4a69a0b4005da36edc5e262469a"}
// CONTRACT Provenance.open {"cid":"2","chainId":"dev","state":"final","minted":3,"reserved":0,"mode":"open","useBeacon":false,"beaconSource":"","round":0,"roundHeight":0,"creatorCommit":"","beaconCommit":"","entropy":"1cd408db5b548686c2d3b304a6e2890c5593bd1da0ea32a4932e9d65f22917d2","creatorSecret":"","beaconSecret":"","salt":"de96288d69e7e6ebe46101b658acbc79a753c4a69a0b4005da36edc5e262469a","badge":"open","revealDeadline":126,"finalHeight":126,"verified":true,"fair":false}
// CONTRACT Salt.open "de96288d69e7e6ebe46101b658acbc79a753c4a69a0b4005da36edc5e262469a"
// CONTRACT TokenMediaInfo.data {"source":"data","mime":"image/png","sha256":"6c5eaf1e0099ac2af2650da9738cba7123a6d7805a27e8c1312e93b814851999","uri":"","bytes":400}
// CONTRACT TokenMediaInfo.ipfs {"source":"ipfs","mime":"image/webp","sha256":"2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824","uri":"ipfs://bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq","bytes":0}
// CONTRACT TokenMediaInfo.card {"source":"card","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}
// CONTRACT TokenURI.data "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAAAAAAAAcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcAAAAABJRU5ErkJggg=="
// CONTRACT TokenURI.ipfs "ipfs://bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq"
// CONTRACT TokenCard.card "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4IDgiPjxkZXNjPmNhcmQ8L2Rlc2M+PC9zdmc+"
// CONTRACT TokenTraits.open [{"trait_type":"Mood","value":"calm"}]
// CONTRACT TokenState.open {"mintHeight":126,"lastMoveHeight":126,"moves":0,"firstOwner":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u"}
// CONTRACT FirstOwner.open "g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u"
// CONTRACT Engine.media {"id":"gno.land/r/test/corecontract","pkgPath":"gno.land/r/test/corecontract","name":"ContractMedia","version":"1.0.0","description":"contract fixture","license":"CC0-1.0","author":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","feeBps":0,"effectiveFeeBps":0,"paramsSchema":"","traitTypes":["Mood"],"living":false,"maxSvgBytes":4096,"kind":"media","maxMediaBytes":1024,"fingerprint":"0d711e4ba0d9038de4ac88de787c1166d51a513b0a05f010c5afdd248870c735","status":"unverified","registeredHeight":123,"reservation":"","priority":123,"supersededBy":"","deprecatedBy":"","collections":2,"policy":"open","licences":0}
// CONTRACT CollectionsByEngine.media [{"cid":"1","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/corecontract","params":"custom","minter":"gno.land/r/test/ccminter","state":"draft","maxSupply":10,"minted":0,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1g78lwnyjlcgeatfa9mra7vkk2jpxz5f30zpgye","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":0,"endHeight":0,"createdHeight":125,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/1.BDG.0000001","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":0,"traitTypes":["Colour","Mood"],"access":"open","soulbound":false},{"cid":"2","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/corecontract","params":"","minter":"gno.land/r/test/ccminter","state":"final","maxSupply":3,"minted":3,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1qkej75qfqht0d4mqay9j87q2gc8jqa920d6j2r","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":126,"endHeight":145,"createdHeight":125,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/2.BDG.0000002","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":0,"traitTypes":["Mood"],"access":"open","soulbound":false,"mode":"open","revealDeadline":126,"useBeacon":false,"beaconSource":"","badge":"open","fair":false,"salt":"de96288d69e7e6ebe46101b658acbc79a753c4a69a0b4005da36edc5e262469a"}]
// CONTRACT ReservedFingerprints [{"name":"genesis","fingerprint":"a9eb40c4aef4fa3d80adcccc28db007ce93f0728a5b07c3805a42777fef4e8c9","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"kilim","fingerprint":"a50693874cf408b5c24c306785bab1732af0d818952c9f8f892e19cc75bdebff","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"strata","fingerprint":"6b96256a0111a9508048e8226c0ba87435be040aedbfe407485b3391d46b84af","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"rubrica","fingerprint":"5565972025909a38ddc9e3e19dbcd1bbc7c1be3f8fe537ea98921b4f90650d04","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"cantiere","fingerprint":"69902dba328df77cea56dc6635c1489f61bf386f108a6600df0eb8a0e08f8d76","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"giornate","fingerprint":"44ec27ea29c5a7c38ac90e73de6be96ddd8d3a93e6741275719d5d9a68fa0e2e","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"upload","fingerprint":"0e414b46db68c64891aadfb4e1fc18ef63d9711907538b659b61b41c7d34efd1","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"kilimv2","fingerprint":"13ef738418a6f8e586c48431f2e58d0963f7f6efabc98bc74f5400806e4449d6","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"stratav2","fingerprint":"93c92a8bf12fcdb8ff28c1897c00c6a61806d489cbd48e81aa27ca76076f4f41","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"rubricav2","fingerprint":"94976a6b2ff033d26c685fca5ad8a0feb1023b795a7af7cf84fd6c2d7733959f","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"cantierev2","fingerprint":"4f16ecd23307b6f08a518d36adf908cb7d7999d1cb4d62c5cc68ce9b4d4a2c1c","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"giornatev2","fingerprint":"d4e4e9e530cc25a7ecaba21bc44444cd7958b112d6981a7b094883257321f3b1","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"sima","fingerprint":"bbc39e8daf3e8c4501ebb1130b7990d7151b52d4623e2ca3de9eaf2f6633f7cc","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"cinar","fingerprint":"95d4922c9f9cdb02ab96e88c1628deb179ebb8d327054ab64d12040b38c00e83","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"katman","fingerprint":"f8418846a3c0632a7e89b9728127effb4567ee3523067f265ee50d7c191345ef","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"pafta","fingerprint":"ecba9be924f2f04fa5d4e05f9b87d32fb5547208b05d8ca36c0fa2ece9a0c4d7","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"},{"name":"ebru","fingerprint":"bb69fb3b0400d4e15156f9feeb400ffa882c1143872e4278c7f4fc254699c6d8","author":"g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"}]
// CONTRACT EnginePolicy.default "closed"
// CONTRACT Collection.licensed {"cid":"3","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/ccart","params":"p1","minter":"gno.land/r/test/ccminter","state":"draft","maxSupply":5,"minted":0,"reserved":0,"royaltyBps":500,"royaltyAddress":"g1upvhfa35f5dnfe4k5jc4te3vjzjqcmarlhruxn","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":0,"endHeight":0,"createdHeight":126,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/3.BDG.0000003","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":100,"traitTypes":["Palette"],"access":"licence","soulbound":false}
// CONTRACT Engine.licensed {"id":"gno.land/r/test/ccart","pkgPath":"gno.land/r/test/ccart","name":"Squatted","version":"1.0.0","description":"copy","license":"CC-BY-4.0","author":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","feeBps":0,"effectiveFeeBps":0,"paramsSchema":"","traitTypes":["Palette"],"living":false,"maxSvgBytes":4096,"kind":"svg","maxMediaBytes":0,"fingerprint":"c580fd4b5723fe2c7eb9f67a19dd1fe961d60b2326016c01bb2034baede33ee9","status":"unverified","registeredHeight":124,"reservation":"commit","priority":123,"supersededBy":"","deprecatedBy":"","collections":1,"policy":"licensed","licences":1}
// CONTRACT Licence.creator {"engine":"gno.land/r/test/ccart","holder":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","maxCollections":2,"used":1,"feeBps":100,"grantedHeight":126}
// CONTRACT Licence.none null
// CONTRACT Licences [{"engine":"gno.land/r/test/ccart","holder":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","maxCollections":2,"used":1,"feeBps":100,"grantedHeight":126}]
// CONTRACT Licensed.creator true
// CONTRACT ParamsTaken.p1 "3"
// CONTRACT ParamsTaken.free ""
// CONTRACT CreateRefusal.ok ""
// CONTRACT CreateRefusal.licence "engine gno.land/r/test/ccart is licensed: g1vd3j6um3w4shgar9wf047h6lta047h6lvruftl holds no licence from its author g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99"
// CONTRACT CreateRefusal.params "engine gno.land/r/test/ccart with these params already backs collection 3 of another creator; choose other params"
// CONTRACT CreateRefusal.closed "engine gno.land/r/test/ccart is closed: only its author g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99 creates collections with it"
// CONTRACT Collection.soulbound {"cid":"4","name":"Badges","symbol":"BDG","description":"","creator":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u","engine":"gno.land/r/test/corecontract","params":"","minter":"gno.land/r/test/ccminter","state":"final","maxSupply":2,"minted":2,"reserved":0,"royaltyBps":0,"royaltyAddress":"g17hl4230zdnl0l78avczg4tnn3mnv8v6r8cx572","primaryPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","royaltyPayees":"g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u:10000","startHeight":127,"endHeight":146,"createdHeight":126,"token":"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core#c/4.BDG.0000004","engineAuthor":"g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99","engineFeeBps":0,"traitTypes":["Mood"],"access":"open","soulbound":true,"mode":"open","revealDeadline":127,"useBeacon":false,"beaconSource":"","badge":"open","fair":false,"salt":"8b75942622bf9f88fcce7c14cfa164ef67e09a729306f4ed909cea8a7351458b"}
