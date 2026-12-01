// PKGPATH: gno.land/r/test/bytesupappend256

// Storage measurement for uploaded collections (docs/uploaded-collections.md
// §11, H-U6): AppendBytes of a whole 256 KiB PNG in one call (8 segments of 32 KiB).
// Per-op cost = this file's total minus its base scenario's (png256base).
// The // Storage: block locks the deposit bytes; re-measure with
// `gno test -v` if the storage price or gno's object encoding changes.
package bytesupappend256

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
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

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(artist))
	st := assets.NewStore(cross(cur), "bytes", "Color|Mood", "Common|Rare")
	png := pngFile(262144, "q")
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AddArtworks(cross(cur), st, strings.Join([]string{"chain", "png", "262144", shaHex(png), "", "1", "", "", "", ""}, "|"))
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.AppendBytes(cross(cur), st, 0, 0, []byte(png))
	println("complete:", assets.ArtworkAt(st, 0).Complete)
}

// Output:
// complete: true

// Storage:
// gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1: 286431
// gno.land/r/test/bytesupappend256: 0
