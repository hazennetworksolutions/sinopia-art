// PKGPATH: gno.land/r/test/uploadflow

// Uploaded collection end to end (docs/uploaded-collections.md §15
// z_upload_flow): store -> seal -> Create + Bind -> launch with the beacon ->
// mint (paid, fixed price) -> both reveals -> Final (2/2, fair launch).
// sinopia4: core.TokenURI = the stored file (data: URI) or ipfs:// (I-15),
// core.TokenCard = the stored SVG / the certificate, core.TokenTraits = the
// creator's real trait names; market List/Buy with the upload engine's fee
// (0, D3). The only upload filetest that runs the real mint/v1 and
// market/v1 (WP-D): it needs their sinopia4 repoint.
package uploadflow

import (
	"chain"
	"chain/banker"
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
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
	market "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/market/v1"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const (
	ns         = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	mintPath   = "gno.land/r/" + ns + "/sinopia/mint/v1"
	marketPath = "gno.land/r/" + ns + "/sinopia/market/v1"
	uploadPath = "gno.land/r/" + ns + "/sinopia/engines/upload"
)

var (
	admin   = address(ns)
	artist  = testutils.TestAddress("fl-artist")
	buyer   = testutils.TestAddress("fl-buyer")
	bob     = testutils.TestAddress("fl-bob")
	beacon  = testutils.TestAddress("fl-beacon")
	mintAd  = chain.PackageAddress(mintPath)
	marketA = chain.PackageAddress(marketPath)
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func pngFile(size int) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(64) + be(64) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("p", size-len(head)-len(tail)) + tail
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#b5332e"/></svg>`

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func balance(a address) int64 { return banker.NewReadonlyBanker().GetCoin(a, "ugnot") }

func decode(uri string) string {
	raw, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(uri, "data:image/svg+xml;base64,"))
	return string(raw)
}

func intField(js, key string) int64 {
	i := strings.Index(js, `"`+key+`":`)
	if i < 0 {
		return -1
	}
	rest := js[i+len(key)+3:]
	j := strings.IndexAny(rest, ",}")
	n, _ := strconv.ParseInt(rest[:j], 10, 64)
	return n
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, mintPath))
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpBeacon, beacon.String()))
	testing.SetOriginCaller(upload.Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	id := upload.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)
	println("engine:", id == uploadPath, core.EngineStatus(id))

	// 1. store: SVG x2 editions (on-chain), PNG (on-chain), IPFS raw
	png := pngFile(2048)
	lines := strings.Join([]string{
		strings.Join([]string{"chain", "svg", strconv.Itoa(len(svg)), shaHex(svg), "", "2", "Rare", "Red square", "Red"}, "|"),
		strings.Join([]string{"chain", "png", strconv.Itoa(len(png)), shaHex(png), "", "1", "Legendary", "Grid", "Grey"}, "|"),
		strings.Join([]string{"ipfs", "png", "7000", shaHex("far"), media.CIDFromDigest(media.CodecRaw, shaHex("far")), "1", "Common", "", "Blue"}, "|"),
	}, "\n")
	testing.SetRealm(testing.NewUserRealm(artist))
	st := assets.NewStore(cross(cur), "Flow set", "Colour", "Common|Rare|Legendary")
	testing.SetRealm(testing.NewUserRealm(artist))
	println("added:", assets.AddArtworks(cross(cur), st, lines))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 0, 0, []byte(svg))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 1, 0, []byte(png[:1000]))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 1, 1000, []byte(png[1000:]))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.Seal(cross(cur), st)
	println("store:", assets.Store(st)[strings.Index(assets.Store(st), `"state"`):strings.Index(assets.Store(st), `,"createdHeight"`)])

	// 2. Create + Bind + phase + Launch (one multi-message tx from the wizard)
	testing.SetOriginCaller(artist)
	testing.SetRealm(testing.NewUserRealm(artist))
	cid := mint.Create(cross(cur), "Flow", "FLW", "uploaded art", uploadPath, "store:"+st, 4, 500, "", "", "1")
	testing.SetRealm(testing.NewUserRealm(artist))
	upload.Bind(cross(cur), cid)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(artist))
	mint.AddPhase(cross(cur), cid, "public", "", h+5, h+200, 1000, 1000, 0, 0, 0)
	cs, bs := strings.Repeat("c", 40)+cid, strings.Repeat("b", 40)+cid
	testing.SetRealm(testing.NewUserRealm(artist))
	mint.Launch(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "creator", cs), core.RevealWindowMin, true, "", "")
	testing.SetRealm(testing.NewUserRealm(beacon))
	core.BeaconCommit(cross(cur), cid, safe.Commit(runtime.ChainID(), cid, "beacon", bs))
	println("status:", upload.Status(cid))

	// 3. sale: 4 tokens at 1000 ugnot
	skip(5)
	testing.IssueCoins(mintAd, chain.Coins{{"ugnot", 4000}})
	testing.SetOriginSend(chain.Coins{{"ugnot", 4000}})
	testing.SetRealm(testing.NewUserRealm(buyer))
	println("minted:", mint.Mint(cross(cur), cid, 4, 1000, ""))
	testing.SetOriginSend(chain.Coins{})
	ph, _ := core.TokenURI(cid, "1")
	same := true
	for tid := 1; tid <= 4; tid++ {
		u, _ := upload.TokenURI(cid, strconv.Itoa(tid))
		same = same && u == ph && strings.Contains(upload.TokenArtwork(cid, strconv.Itoa(tid)), `"revealed":false`)
	}
	println("before final, every read is the placeholder:", same, strings.Contains(decode(ph), "Unrevealed"))

	// 4. reveals -> Final 2/2
	testing.SetRealm(testing.NewUserRealm(artist))
	core.RevealCreatorSecret(cross(cur), cid, cs)
	testing.SetRealm(testing.NewUserRealm(beacon))
	core.RevealBeaconSecret(cross(cur), cid, bs)
	info := core.Info(cid)
	println("final:", info.State.String(), info.Badge, "fair:", core.FairLaunch(cid))

	counts := [3]int{}
	slots := map[int64]bool{}
	okCore, okURI := true, true
	for tid := 1; tid <= 4; tid++ {
		s := strconv.Itoa(tid)
		ready, slot, _, a := upload.Assignment(cid, s)
		if !ready || slots[slot] {
			okCore = false
		}
		slots[slot] = true
		counts[a.Index]++
		cc, _ := core.TokenCard(cid, s)
		uu, _ := core.TokenURI(cid, s)
		okURI = okURI && strings.Contains(core.TokenMetadata(cid, s), `"image":"`+uu+`"`) &&
			core.TokenTraits(cid, s) == upload.TokenTraits(cid, s)
		switch a.Index {
		case 0:
			okCore = okCore && decode(cc) == svg
			okURI = okURI && uu == "data:image/svg+xml;base64,"+base64.StdEncoding.EncodeToString([]byte(svg))
		case 1:
			okCore = okCore && strings.Contains(decode(cc), "PNG · 2.0 KB · stored on-chain")
			okURI = okURI && uu == "data:image/png;base64,"+base64.StdEncoding.EncodeToString([]byte(png))
		case 2:
			okCore = okCore && strings.Contains(decode(cc), a.CID)
			okURI = okURI && uu == "ipfs://"+a.CID
		}
		okCore = okCore && safe.AssertSVG(decode(cc), 16384) == nil
	}
	println("artworks per token:", counts[0], counts[1], counts[2], "distinct slots:", len(slots) == 4)
	println("core.TokenCard = stored svg / certificate:", okCore, "core.TokenURI = data / ipfs:", okURI)
	println("metadata fair:", strings.Contains(upload.TokenMetadata(cid, "1"), `"tierSource":"creator","assignment":"shuffled","fair":true`))
	println("badge:", upload.StorageBadge(cid))

	// 5. Settle (anyone), then the market with engine fee 0
	testing.SetRealm(testing.NewUserRealm(bob))
	upload.Settle(cross(cur), cid)
	println("settled:", strings.Contains(upload.Status(cid), `"settled":true`))
	testing.SetRealm(testing.NewUserRealm(buyer))
	core.Approve(cross(cur), cid, marketA, "1")
	testing.SetRealm(testing.NewUserRealm(buyer))
	market.List(cross(cur), cid, "1", 10000)
	q := market.Quote(cid, "1")
	println("quote engine fee 0:", strings.Contains(q, `"engineFee":0`))
	deposit := core.ListingDeposit()
	before := balance(buyer)
	testing.IssueCoins(marketA, chain.Coins{{"ugnot", 10000 + deposit}})
	testing.SetOriginSend(chain.Coins{{"ugnot", 10000 + deposit}})
	testing.SetRealm(testing.NewUserRealm(bob))
	market.Buy(cross(cur), cid, "1", 10000)
	testing.SetOriginSend(chain.Coins{})
	owner, _ := core.OwnerOf(cid, "1")
	sp := intField(q, "sellerProceeds")
	println("bought:", owner == bob, "seller got the quoted proceeds:", balance(buyer)-before == sp,
		"= price - 2.5% protocol - 5% royalty - 0 engine + deposit:", sp == 10000-250-500+deposit)
	println("market and mint hold nothing:", balance(marketA) == 0, balance(mintAd) == 0)
}

// Output:
// engine: true unverified
// added: 0-2
// store: "state":"sealed"
// status: {"cid":"1","upload":true,"state":"scheduled","store":"1","bound":true,"ready":true,"reason":"ready","badge":"mixed","settled":false,"maxSupply":4,"slots":4}
// minted: 1-4
// before final, every read is the placeholder: true true
// final: final 2/2 fair: true
// artworks per token: 2 1 1 distinct slots: true
// core.TokenCard = stored svg / certificate: true core.TokenURI = data / ipfs: true
// metadata fair: true
// badge: mixed
// settled: true
// quote engine fee 0: true
// bought: true seller got the quoted proceeds: true = price - 2.5% protocol - 5% royalty - 0 engine + deposit: true
// market and mint hold nothing: true true
