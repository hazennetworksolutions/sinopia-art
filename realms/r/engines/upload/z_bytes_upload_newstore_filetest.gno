// PKGPATH: gno.land/r/test/bytesupnewstore

// Storage measurement for uploaded collections (docs/uploaded-collections.md
// §11, H-U6): NewStore with the maximum header: 8 trait types, 8 tiers.
// Per-op cost = this file's total minus its base scenario's (none).
// The // Storage: block locks the deposit bytes; re-measure with
// `gno test -v` if the storage price or gno's object encoding changes.
package bytesupnewstore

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
	tt := make([]string, 8)
	for i := range tt {
		tt[i] = "Trait type " + strconv.Itoa(i)
	}
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.NewStore(cross(cur), strings.Repeat("L", 64), strings.Join(tt, "|"), "T0|T1|T2|T3|T4|T5|T6|T7")
}

// Storage:
// gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1: 9425
// gno.land/r/test/bytesupnewstore: 0
