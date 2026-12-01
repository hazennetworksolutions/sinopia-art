package gallery

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const uploadPath = "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"

func gsha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func gpng(size int) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(20) + be(20) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("g", size-len(head)-len(tail)) + tail
}

// SA-M4 on the pages of a real uploaded collection, read through core only
// (sinopia4, M-30): an unbound collection cannot launch (T14 gate in core),
// creator text and trait values stay plain, on-chain art is core's checked
// data: image, an IPFS file is escaped text under the on-chain card. The
// drop table and storage badge are the website's (upload adapter reads).
func TestUploadPages(cur realm, t *testing.T) {
	maker := testutils.TestAddress("gl-maker")
	alice := testutils.TestAddress("gl-alice")
	setup(cur)
	testing.SetOriginCaller(upload.Author()) // the card fingerprint is reserved for the platform author (I-14)
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	upload.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), uploadPath)
	core.SetEnginePolicy(cross(cur), uploadPath, core.PolicyOpen)

	png := gpng(500)
	testing.SetRealm(testing.NewUserRealm(maker))
	st := assets.NewStore(cross(cur), "g", "Mood", "Common|Legendary")
	lines := strings.Join([]string{
		strings.Join([]string{"chain", "png", strconv.Itoa(len(png)), gsha(png), "", "1", "Legendary", "[x](https://evil)", "Calm"}, "|"),
		strings.Join([]string{"ipfs", "png", "9000", gsha("gi"), media.CIDFromDigest(media.CodecRaw, gsha("gi")), "2", "Common",
			"![img](https://track/p.png)", "**Bold**"}, "|"),
	}, "\n")
	testing.SetRealm(testing.NewUserRealm(maker))
	assets.AddArtworks(cross(cur), st, lines)
	testing.SetRealm(testing.NewUserRealm(maker))
	assets.AppendBytes(cross(cur), st, 0, 0, []byte(png))
	testing.SetRealm(testing.NewUserRealm(maker))
	assets.Seal(cross(cur), st)

	testing.SetOriginCaller(maker)
	testing.SetRealm(testing.NewUserRealm(maker))
	cid := mint.Create(cross(cur), "Uploaded", "UPG", "", uploadPath, "store:"+st, 3, 0, "", "", "")
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(maker))
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	secret := strings.Repeat("w", 40) + cid
	commit := safe.Commit(runtime.ChainID(), cid, "creator", secret)
	testing.SetRealm(testing.NewUserRealm(maker))
	uassert.AbortsContains(t, cur, "launch refused by engine", func() {
		mint.Launch(cross(cur), cid, commit, core.RevealWindowMin, false, "", "")
	})
	testing.SetRealm(testing.NewUserRealm(maker))
	upload.Bind(cross(cur), cid)
	page := Render("c/" + cid)
	check(t, strings.Contains(page, "- Media collection: "), page, "media line")
	check(t, strings.Contains(page, "- Trait types: Tier, Mood"), page, "the collection's own trait types")

	testing.SetRealm(testing.NewUserRealm(maker))
	mint.Launch(cross(cur), cid, commit, core.RevealWindowMin, false, "", "")
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, 3, 0, "")
	pre := Render("c/" + cid + "/t/1")
	check(t, strings.Contains(pre, "not revealed yet"), pre, "pre-reveal")
	check(t, !strings.Contains(pre, "evil") && !strings.Contains(pre, "IPFS") && !strings.Contains(pre, "Legendary"), pre, "no artwork before reveal")

	testing.SetRealm(testing.NewUserRealm(maker))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	sawChain, sawIPFS := false, false
	for tid := 1; tid <= 3; tid++ {
		s := strconv.Itoa(tid)
		p := Render("c/" + cid + "/t/" + s)
		ready, _, _, a := upload.Assignment(cid, s)
		check(t, ready, p, "assigned")
		check(t, strings.Count(p, "![") == 1, p, "one image")
		check(t, !strings.Contains(p, "](https") && !strings.Contains(p, "](ipfs") && !strings.Contains(p, "<img"), p, "no injected link/image")
		check(t, !strings.Contains(p, "**Bold**"), p, "no markdown from trait values")
		check(t, strings.Contains(p, "TokenMediaInfo(\""+cid+"\", \""+s+"\")"), p, "verification steps")
		if a.Kind == media.KindChain {
			sawChain = true
			check(t, strings.Contains(p, "](data:image/png;base64,"), p, "on-chain PNG inline")
			check(t, strings.Contains(p, "- File: image/png, 500 bytes on chain, sha256 `"+gsha(png)+"`"), p, "file line")
			check(t, strings.Contains(p, "- Tier: Legendary\n"), p, "tier trait")
		} else {
			sawIPFS = true
			check(t, strings.Contains(p, "- IPFS: ipfs\\://"+a.CID), p, "IPFS as escaped text")
			check(t, strings.Contains(p, "](data:image/svg+xml;base64,"), p, "IPFS token shows the on-chain card")
			check(t, strings.Contains(p, "- Tier: Common\n"), p, "tier trait")
		}
	}
	check(t, sawChain && sawIPFS, "", "both kinds rendered")
}
