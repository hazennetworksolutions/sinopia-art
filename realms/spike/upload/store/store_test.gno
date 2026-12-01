package store

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v1"
)

// --- correctness ------------------------------------------------------------

var owner = testutils.TestAddress("st-owner")

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func TestAppendAcrossSegments(cur realm, t *testing.T) {
	body := strings.Repeat("0123456789abcdef", 5000) // 80,000 B = 3 segments
	testing.SetRealm(testing.NewUserRealm(owner))
	id := NewStore(cross(cur), "image/png", int64(len(body)), shaHex(body))
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendBytes(cross(cur), id, 0, []byte(body[:30000]))
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendB64(cross(cur), id, 30000, base64.StdEncoding.EncodeToString([]byte(body[30000:50000])))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "offset must equal have", func() { AppendText(cross(cur), id, 0, "x") })
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendText(cross(cur), id, 50000, body[50000:])
	uassert.Equal(t, int64(len(body)), Have(id))
	uassert.Equal(t, body[32760:32780], Range(id, 32760, 20))
	uassert.Equal(t, "", Bytes(id))
	testing.SetRealm(testing.NewUserRealm(owner))
	Seal(cross(cur), id)
	uassert.True(t, Bytes(id) == body)
	uassert.True(t, DataURI(id) == "data:image/png;base64,"+base64.StdEncoding.EncodeToString([]byte(body)))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "sealed", func() { AppendText(cross(cur), id, int64(len(body)), "x") })
}

func TestSealRejects(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	id := NewStore(cross(cur), "image/svg+xml", 4, shaHex("nope"))
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendText(cross(cur), id, 0, "abcd")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "sha256 mismatch", func() { Seal(cross(cur), id) })
	stranger := testutils.TestAddress("st-stranger")
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsContains(t, cur, "only the store owner", func() { AppendText(cross(cur), id, 4, "x") })
}

// --- CPU gas microbenchmarks (read "--- GAS:" from gno test -v) -------------
//
// Marginal cost = test minus its baseline. Inputs are built with
// strings.Repeat ("QUJD" = base64("ABC")), which is cheap and identical in
// the measured test and its baseline.

const (
	k1  = 1024
	k16 = 16 * 1024
	k64 = 64 * 1024
)

func b64Of(n int) string { return strings.Repeat("QUJD", n/3) } // decodes to n/3*3 bytes
func rawOf(n int) string { return strings.Repeat("ABC", n/3) }

var sink int

func TestGas00_Empty(t *testing.T) {}

func TestGas01_BuildB64_16K(t *testing.T) { sink = len(b64Of(k16)) }
func TestGas02_BuildB64_64K(t *testing.T) { sink = len(b64Of(k64)) }

func TestGas03_DecodeB64_1K(t *testing.T) {
	bz, _ := base64.StdEncoding.DecodeString(b64Of(k1))
	sink = len(bz)
}

func TestGas04_DecodeB64_16K(t *testing.T) {
	bz, _ := base64.StdEncoding.DecodeString(b64Of(k16))
	sink = len(bz)
}

func TestGas05_DecodeB64_64K(t *testing.T) {
	bz, _ := base64.StdEncoding.DecodeString(b64Of(k64))
	sink = len(bz)
}

func TestGas06_BuildRaw_64K(t *testing.T) { sink = len(rawOf(k64)) }

func TestGas07_EncodeB64_16K(t *testing.T) {
	sink = len(base64.StdEncoding.EncodeToString([]byte(rawOf(k16))))
}

func TestGas08_EncodeB64_64K(t *testing.T) {
	sink = len(base64.StdEncoding.EncodeToString([]byte(rawOf(k64))))
}

func TestGas09_Sha256_64K(t *testing.T) {
	sum := sha256.Sum256([]byte(rawOf(k64)))
	sink = int(sum[0])
}

func TestGas10_BytesToString_64K(t *testing.T) {
	bz := []byte(rawOf(k64))
	sink = len(string(bz))
}

// svgRects is ~n bytes of allowlisted SVG made of many small elements.
func svgRects(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`
	el := `<rect x="12" y="34" width="56" height="78" fill="#a1b2c3"/>` // 56 B
	return head + strings.Repeat(el, (n-len(head)-6)/len(el)) + `</svg>`
}

// svgPath is ~n bytes of allowlisted SVG that is one long path.
func svgPath(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#123" d="M0 0`
	tail := `"/></svg>`
	return head + strings.Repeat(" l3 4", (n-len(head)-len(tail))/5) + tail
}

func TestGas11_BuildSVGRects_64K(t *testing.T) { sink = len(svgRects(k64 - 64)) }
func TestGas12_BuildSVGPath_64K(t *testing.T)  { sink = len(svgPath(k64 - 64)) }

func TestGas13_AssertSVGRects_64K(t *testing.T) {
	s := svgRects(k64 - 64)
	if err := safe.AssertSVG(s, 65536); err != nil {
		panic(err)
	}
	sink = len(s)
}

func TestGas14_AssertSVGPath_64K(t *testing.T) {
	s := svgPath(k64 - 64)
	if err := safe.AssertSVG(s, 65536); err != nil {
		panic(err)
	}
	sink = len(s)
}

func TestGas15_AssertSVGRects_16K(t *testing.T) {
	s := svgRects(k16)
	if err := safe.AssertSVG(s, 65536); err != nil {
		panic(err)
	}
	sink = len(s)
}

func TestGas16_BuildSVGRects_16K(t *testing.T) { sink = len(svgRects(k16)) }

// Concatenating segments the way store.all() does (2 x 32 KiB).
func TestGas17_Concat2x32K(t *testing.T) {
	a := rawOf(32 * 1024)
	b := rawOf(32 * 1024)
	sink = len(a + b)
}

func TestGas18_Build2x32K(t *testing.T) {
	a := rawOf(32 * 1024)
	b := rawOf(32 * 1024)
	sink = len(a) + len(b)
}
