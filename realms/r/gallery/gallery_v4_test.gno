package gallery

// sinopia4 pages (mainnet plan M-30, I-15, I-17, SA-M4). The media pages of
// a real uploaded collection (on-chain file and IPFS) are in
// gallery_upload_test.gno; a test media engine cannot live here because
// gallery is a private realm (core could not store its type), so the
// "file refused" branch is tested on mediaView, the pure part of the page.

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

const (
	vSha = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
	vCID = "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq"
)

// I-15 / SA-M4: what each TokenMediaInfo source puts on the page.
func TestMediaView(t *testing.T) {
	show, line := mediaView(`{"source":"data","mime":"image/png","sha256":"` + vSha + `","uri":"","bytes":262144}`)
	uassert.True(t, show, "a served file is embedded")
	uassert.Equal(t, "- File: image/png, 262144 bytes on chain, sha256 `"+vSha+"`\n", line)

	show, line = mediaView(`{"source":"ipfs","mime":"image/webp","sha256":"` + vSha + `","uri":"ipfs://` + vCID + `","bytes":0}`)
	uassert.False(t, show, "an IPFS file is never fetched: the card is embedded")
	uassert.True(t, strings.HasPrefix(line, "- IPFS: ipfs\\://"+vCID+" (image/webp, sha256 `"+vSha+"`); "), line)
	_, line = mediaView(`{"source":"ipfs","mime":"image/jpeg","sha256":"","uri":"ipfs://` + vCID + `","bytes":0}`)
	uassert.True(t, strings.HasPrefix(line, "- IPFS: ipfs\\://"+vCID+" (image/jpeg); "), line)

	show, line = mediaView(`{"source":"card","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}`)
	uassert.False(t, show)
	uassert.True(t, strings.HasPrefix(line, "- File: not served"), line)
	show, line = mediaView(`{"source":"placeholder","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}`)
	uassert.False(t, show)
	uassert.Equal(t, "", line)
	show, line = mediaView(`garbage`)
	uassert.False(t, show)
	uassert.Equal(t, "", line)

	// defence in depth: even values core would never write stay inert text
	_, line = mediaView(`{"source":"ipfs","mime":"x](https://evil.example)","sha256":"","uri":"ipfs://x)![t](https://track.example/p.png)","bytes":0}`)
	for _, bad := range []string{"](https", "![", "://x)"} {
		check(t, !strings.Contains(line, bad), line, "escaped: "+bad)
	}
	uassert.Equal(t, "17", jsonNum(`{"a":1,"bytes":17}`, "bytes"))
	uassert.Equal(t, "0", jsonNum(`{"bytes":"x"}`, "bytes"))
	uassert.Equal(t, "", jsonStr(`{"mime":1}`, "mime"))
}

// I-17: an open edition is labelled, never called fair, and its verify
// steps give the public salt; the engine page shows kind and usage.
func TestOpenEditionPages(cur realm, t *testing.T) {
	creator := testutils.TestAddress("oe-creator")
	alice := testutils.TestAddress("oe-alice")
	setup(cur)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	cid := mint.Create(cross(cur), "Badge", "BDG", "", genesisPath, "", 2, 0, "", "", "")
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.AddPhase(cross(cur), cid, "public", "", h+1, h+50, 0, 0, 0, 0, 0)
	testing.SetRealm(testing.NewUserRealm(creator))
	mint.Launch(cross(cur), cid, "", 0, false, "", "open")
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(1)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
	testing.SetRealm(testing.NewUserRealm(alice))
	mint.Mint(cross(cur), cid, 2, 0, "")
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Finalize(cross(cur), cid)

	coll := Render("c/" + cid)
	check(t, strings.Contains(coll, "- Open edition: no reveal"), coll, "open line")
	check(t, strings.Contains(coll, "- Provenance: **open** — open edition: no reveal, the seed was public from the launch (not a fair launch)"),
		coll, "badge and fairness")
	check(t, !strings.Contains(coll, "fair launch, verified"), coll, "never fair")
	check(t, strings.Contains(coll, "- Trait types: Palette, "), coll, "trait types")
	check(t, !strings.Contains(coll, "Media collection"), coll, "an SVG engine")

	p := Render("c/" + cid + "/t/1")
	check(t, strings.Contains(p, "](data:image/svg+xml;base64,"), p, "art")
	check(t, strings.Contains(p, "1. Open edition: the salt is public, `Salt(\""+cid+"\")` = sha256(\"art|open|v1|"+runtime.ChainID()+"|"+cid+"\")."),
		p, "open verify step")
	check(t, strings.Contains(p, "3. Render it yourself"), p, "svg verify step")
	check(t, strings.Contains(p, "on-chain check: true"), p, "VerifyProvenance")
	// an id spelling core refuses is no route
	check(t, Render("c/c/"+cid) == "# Not found\n\n[Back to the gallery]("+base()+")\n", "", "c/c/<cid> is no route")
}
