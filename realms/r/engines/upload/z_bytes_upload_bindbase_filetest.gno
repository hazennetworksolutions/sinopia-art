// PKGPATH: gno.land/r/test/bytesupbindbase

// Storage measurement for uploaded collections (docs/uploaded-collections.md
// §11, H-U6): core + upload registered, a sealed 1-artwork IPFS store, Create through a test minter (base of bind).
// Per-op cost = this file's total minus its base scenario's (none).
// The // Storage: block locks the deposit bytes; re-measure with
// `gno test -v` if the storage price or gno's object encoding changes.
package bytesupbindbase

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"chain/runtime"
	"chain/runtime/unsafe"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
)

var (
	artist = testutils.TestAddress("by-artist")
	_      = media.CodecRaw
	_      = strconv.Itoa
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func pngFile(size int, salt string) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(256) + be(256) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat(salt, size-len(head)-len(tail)) + tail
}

func bigSVG(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`
	el := `<rect x="12" y="34" width="56" height="78" fill="#a1b2c3"/>`
	body := strings.Repeat(el, (n-len(head)-6-13)/len(el))
	return head + body + "<desc>" + strings.Repeat("x", n-len(head)-6-13-len(body)) + "</desc></svg>"
}

func ipfsLine(i int, editions string) string {
	b := "b" + strconv.Itoa(i)
	return strings.Join([]string{"ipfs", "png", "4000", shaHex(b), media.CIDFromDigest(media.CodecRaw, shaHex(b)), editions,
		[]string{"Common", "Rare"}[i%2], "Title " + strconv.Itoa(i), "C" + strconv.Itoa(i%4), "M" + strconv.Itoa(i%3)}, "|")
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

var _ = runtime.ChainHeight
var _ = safe.Commit

// minterPath stands in for mint/v1 (approved by minter.add), so the
// storage of Create + Bind is measured without depending on mint/v1.
const minterPath = "gno.land/r/test/upminter"

func setupCore(cur realm) {
	admin := address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minterPath))
	testing.SetOriginCaller(upload.Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	upload.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload")
	core.SetEnginePolicy(cross(cur), "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload", core.PolicyOpen)
}

func main(cur realm) {
	setupCore(cur)
	testing.SetRealm(testing.NewUserRealm(artist))
	st := assets.NewStore(cross(cur), "bytes", "Color|Mood", "Common|Rare")
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AddArtworks(cross(cur), st, ipfsLine(0, "3"))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.Seal(cross(cur), st)
	testing.SetOriginCaller(artist)
	testing.SetRealm(testing.NewCodeRealm(minterPath))
	cid := core.CreateCollection(cross(cur), artist, types.CollectionSpec{
		Name: "Bytes", Symbol: "BYT", EngineID: "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload",
		Params: "store:" + st, MaxSupply: 3,
		PrimaryPayees: artist.String() + ":10000", RoyaltyPayees: artist.String() + ":10000",
	})
	println("cid:", cid)
}

// Output:
// cid: 1

// Storage:
// gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1: 10902
// gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core: 35785
// gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload: 179
// gno.land/r/test/bytesupbindbase: 0
