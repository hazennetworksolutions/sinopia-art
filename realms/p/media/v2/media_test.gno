package media

import (
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

func unhex(t *testing.T, s string) string {
	bz, err := hex.DecodeString(s)
	if err != nil {
		t.Fatalf("bad hex in vector: %v", err)
	}
	return string(bz)
}

// --- CID ---------------------------------------------------------------------

func TestCIDVectors(t *testing.T) {
	for _, v := range vecCIDValid {
		codec, digest, err := ParseCIDv1(v.cid)
		uassert.NoError(t, err, v.cid)
		uassert.Equal(t, v.codec, codec, v.cid)
		uassert.Equal(t, v.digest, digest, v.cid)
		uassert.Equal(t, v.cid, CIDFromDigest(codec, digest), "round trip")
	}
	for _, s := range vecCIDInvalid {
		_, _, err := ParseCIDv1(s)
		uassert.Error(t, err, "must refuse "+strconv.Quote(s))
	}
}

func TestCIDKnownPrefixes(cur realm, t *testing.T) {
	d := safe.Sha256Hex("x")
	uassert.True(t, strings.HasPrefix(CIDFromDigest(CodecRaw, d), "bafkrei"))
	uassert.True(t, strings.HasPrefix(CIDFromDigest(CodecDagPB, d), "bafybei"))
	uassert.Equal(t, 59, len(CIDFromDigest(CodecRaw, d)))
	uassert.PanicsContains(t, cur, "unsupported codec", func() { CIDFromDigest(0x71, d) })
	uassert.PanicsContains(t, cur, "64 lower-case hex", func() { CIDFromDigest(CodecRaw, strings.ToUpper(d)) })
	uassert.PanicsContains(t, cur, "64 lower-case hex", func() { CIDFromDigest(CodecRaw, d[:62]) })
	uassert.False(t, IsHex32(d[:63]+"g"))
}

// Every single-character change of a valid CID is refused or yields a
// different (codec, digest): one spelling per CID.
func TestCIDSingleCharMutations(t *testing.T) {
	good := vecCIDValid[2].cid
	for i := 1; i < len(good); i++ {
		for _, c := range []byte{'a', 'q', '7', 'z', 'A', '1'} {
			if good[i] == c {
				continue
			}
			m := good[:i] + string(c) + good[i+1:]
			codec, digest, err := ParseCIDv1(m)
			if err == nil && codec == vecCIDValid[2].codec && digest == vecCIDValid[2].digest {
				t.Fatalf("mutation %q parses to the same CID", m)
			}
		}
	}
}

// --- image headers -------------------------------------------------------------

func TestImageVectors(t *testing.T) {
	for _, v := range vecImagesOK {
		w, h, err := CheckImage(ParseMime(v.mime), unhex(t, v.hex))
		uassert.NoError(t, err, v.mime+" "+v.hex)
		uassert.Equal(t, v.w, w)
		uassert.Equal(t, v.h, h)
		uassert.Equal(t, v.mimeType, MimeType(ParseMime(v.mime)))
	}
	for _, v := range vecImagesBad {
		_, _, err := CheckImage(ParseMime(v.mime), unhex(t, v.hex))
		uassert.Error(t, err, v.mime+" "+v.hex)
	}
}

// media/v2 delegates to safe/v2: same answer and the same error text as
// safe.ImageDims / safe.CheckImage (the checks core applies to engine media).
func TestImageDelegatesToSafe(t *testing.T) {
	for _, set := range [][]imageVec{vecImagesOK, vecImagesBad} {
		for _, v := range set {
			data := unhex(t, v.hex)
			w, h, err := CheckImage(ParseMime(v.mime), data)
			sw, sh, serr := safe.ImageDims(v.mimeType, data)
			uassert.Equal(t, sw, w, v.hex)
			uassert.Equal(t, sh, h, v.hex)
			if (err == nil) != (serr == nil) || (err != nil && err.Error() != serr.Error()) {
				t.Fatalf("media.CheckImage and safe.ImageDims disagree on %s %s: %v / %v", v.mime, v.hex, err, serr)
			}
			cerr := safe.CheckImage(v.mimeType, data)
			if (cerr == nil) != (err == nil) {
				t.Fatalf("safe.CheckImage disagrees on %s %s", v.mime, v.hex)
			}
		}
	}
	ok := `<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`
	_, _, err := CheckImage(MimeSVG, ok)
	uassert.NoError(t, err)
	uassert.NoError(t, safe.CheckImage(safe.MimeSVG, ok))
	_, _, err = CheckImage(7, ok)
	uassert.ErrorContains(t, err, "media: unknown media type 7")
}

func TestCIDDelegatesToSafe(t *testing.T) {
	for _, v := range vecCIDValid {
		uassert.True(t, IsIPFSURI(IPFSScheme+v.cid))
		uassert.True(t, IsHex32(v.digest))
		raw, ok := Raw32(v.digest)
		sraw, sok := safe.Raw32(v.digest)
		uassert.True(t, ok && sok && raw == sraw)
	}
	for _, s := range vecCIDInvalid {
		uassert.False(t, IsIPFSURI(IPFSScheme+s), s)
		_, _, err := ParseCIDv1(s)
		_, _, serr := safe.ParseCIDv1(s)
		uassert.Equal(t, serr.Error(), err.Error())
	}
	uassert.False(t, IsIPFSURI(vecCIDValid[0].cid))
	uassert.False(t, IsIPFSURI("ipfs:/"+"/"+vecCIDValid[0].cid+"/x"))
}

func TestLimitsMatchSafe(t *testing.T) {
	uassert.Equal(t, safe.MaxSVGImageBytes, MaxSVGBytes)
	uassert.Equal(t, safe.MaxDim, MaxDim)
	uassert.Equal(t, 262144, MaxRasterBytes)
	uassert.Equal(t, safe.CodecRaw, CodecRaw)
	uassert.Equal(t, safe.CodecDagPB, CodecDagPB)
	uassert.Equal(t, "ipfs://", IPFSScheme)
	uassert.Equal(t, "art|upload|perm|v1|", PermDomain)
}

func TestArtworkViews(t *testing.T) {
	chainSVG := Artwork{Kind: KindChain, Mime: MimeSVG, Complete: true}
	uassert.Equal(t, "image/svg+xml", chainSVG.MimeType())
	uassert.True(t, chainSVG.OnChain())
	uassert.True(t, chainSVG.MimeVerified())
	uassert.Equal(t, "", chainSVG.URI())
	partial := Artwork{Kind: KindChain, Mime: MimePNG}
	uassert.False(t, partial.MimeVerified())
	ipfs := Artwork{Kind: KindIPFSUnixFS, Mime: MimeJPEG, CID: vecCIDValid[1].cid}
	uassert.Equal(t, "ipfs://"+vecCIDValid[1].cid, ipfs.URI())
	uassert.False(t, ipfs.MimeVerified())
	uassert.False(t, ipfs.OnChain())
	si := StoreInfo{Artworks: 3, Slots: 3, OnchainN: 1, IPFSN: 2}
	uassert.False(t, si.HasEditions())
	uassert.Equal(t, "mixed", si.Badge())
	si.Slots = 4
	uassert.True(t, si.HasEditions())
}

func TestImageTruncationsNeverPass(t *testing.T) {
	for _, v := range vecImagesOK {
		full := unhex(t, v.hex)
		m := ParseMime(v.mime)
		for n := 0; n < len(full); n++ {
			_, _, err := CheckImage(m, full[:n])
			if m == MimeJPEG && err == nil && n > 0 {
				continue // a JPEG header is complete before EOI; the sha256 binds the rest
			}
			if m != MimeJPEG && err == nil {
				// PNG needs IHDR + CRC; WebP's RIFF size pins the length.
				if m == MimePNG && n >= 33 {
					continue
				}
				t.Fatalf("%s truncated to %d bytes accepted", v.mime, n)
			}
		}
	}
}

func TestImageWrongMagic(t *testing.T) {
	png := unhex(t, vecImagesOK[0].hex)
	for _, m := range []int{MimeWebP, MimeJPEG, MimeGIF} {
		_, _, err := CheckImage(m, png)
		uassert.Error(t, err, MimeName(m))
	}
	_, _, err := CheckImage(99, png)
	uassert.Error(t, err)
	gif := "GIF89a\x10\x00\x20\x00" + strings.Repeat("\x00", 10)
	w, h, err := CheckImage(MimeGIF, gif)
	uassert.NoError(t, err)
	uassert.Equal(t, 16, w)
	uassert.Equal(t, 32, h)
}

func TestImageSVG(t *testing.T) {
	ok := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c33"/></svg>`
	w, h, err := CheckImage(MimeSVG, ok)
	uassert.NoError(t, err)
	uassert.Equal(t, 0, w+h)
	// SA-M3 regressions: the allowlist rejects active content.
	for _, bad := range []string{
		`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><s:script xmlns:s="http://www.w3.org/2000/svg">x</s:script></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:red"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><image href="http://evil/x.png"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><!-- c --></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(http://evil)"/></svg>`,
		`<html><svg></svg></html>`,
	} {
		_, _, err := CheckImage(MimeSVG, bad)
		uassert.Error(t, err, bad)
	}
	// on-chain SVG cap is 16,384 B (§0a), not core's 65,536
	head := `<svg xmlns="http://www.w3.org/2000/svg">`
	body := strings.Repeat(`<rect width="1" height="1"/>`, (MaxSVGBytes-len(head))/28+1)
	_, _, err = CheckImage(MimeSVG, head+body+"</svg>")
	uassert.ErrorContains(t, err, "larger than 16384")
}

func TestMime(cur realm, t *testing.T) {
	for _, s := range []string{"svg", "png", "webp", "jpeg"} {
		m := ParseMime(s)
		uassert.Equal(t, s, MimeName(m))
		uassert.True(t, strings.HasPrefix(MimeType(m), "image/"))
	}
	uassert.PanicsContains(t, cur, "gif is not supported", func() { ParseMime("gif") })
	for _, s := range []string{"", "PNG", "image/png", "jpg", "svg+xml", "html"} {
		uassert.PanicsContains(t, cur, "must be svg, png, webp or jpeg", func() { ParseMime(s) })
	}
	uassert.Equal(t, "", MimeType(0))
	uassert.Equal(t, int64(16384), MaxBytes(KindChain, MimeSVG))
	uassert.Equal(t, int64(262144), MaxBytes(KindChain, MimePNG))
	uassert.Equal(t, int64(1<<20), MaxBytes(KindIPFSRaw, MimePNG))
	uassert.Equal(t, "chain", KindName(KindChain))
	uassert.Equal(t, "ipfs", KindName(KindIPFSUnixFS))
	uassert.Equal(t, "empty", Badge(0, 0))
	uassert.Equal(t, "onchain", Badge(3, 0))
	uassert.Equal(t, "ipfs", Badge(0, 3))
	uassert.Equal(t, "mixed", Badge(1, 2))
}

// --- permutation ---------------------------------------------------------------

func TestPermKeyVectors(t *testing.T) {
	for _, v := range vecPermKey {
		uassert.Equal(t, v.key, PermKey(v.cid, v.salt))
	}
}

func TestPermuteVectors(t *testing.T) {
	for _, v := range vecPermute {
		if v.x == nil {
			for x := int64(0); x < v.n; x++ {
				uassert.Equal(t, v.y[x], Permute(v.key, v.n, x), "n="+strconv.Itoa(int(v.n)))
			}
			continue
		}
		for i, x := range v.x {
			uassert.Equal(t, v.y[i], Permute(v.key, v.n, x), "n="+strconv.Itoa(int(v.n)))
		}
	}
}

func assertBijection(t *testing.T, key string, n int64) {
	seen := make([]bool, n)
	for x := int64(0); x < n; x++ {
		y := Permute(key, n, x)
		if y < 0 || y >= n || seen[y] {
			t.Fatalf("Permute is not a bijection for n=%d (x=%d -> %d)", n, x, y)
		}
		seen[y] = true
	}
}

// §15: full enumeration for small and boundary n with several keys.
func TestPermuteBijectionSmall(t *testing.T) {
	keys := []string{PermKey("1", "a"), PermKey("2", safe.Sha256Hex("b")), strings.Repeat("0", 64)}
	for _, k := range keys {
		for _, n := range []int64{1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 31, 32, 33, 63, 64, 65, 127, 128, 129, 255, 256, 257, 1000} {
			assertBijection(t, k, n)
		}
	}
}

func TestPermuteBijectionLarge(t *testing.T) {
	k := PermKey("9", safe.Sha256Hex("large"))
	for _, n := range []int64{1023, 1024, 1025, 4095, 4097, 10000} {
		assertBijection(t, k, n)
	}
}

func TestPermuteRangeAndSlot(cur realm, t *testing.T) {
	k := vecPermKey[0].key
	uassert.PanicsContains(t, cur, "need 0 <= x < n", func() { Permute(k, 5, 5) })
	uassert.PanicsContains(t, cur, "need 0 <= x < n", func() { Permute(k, 5, -1) })
	uassert.PanicsContains(t, cur, "need 0 <= x < n", func() { Permute(k, 0, 0) })
	uassert.Equal(t, int64(0), Permute(k, 1, 0))
	// single-artwork stores: identity (editions), multi-artwork: Feistel
	for tid := int64(1); tid <= 50; tid++ {
		uassert.Equal(t, tid-1, Slot(k, 1, 50, tid))
	}
	uassert.Equal(t, Permute(k, 50, 9), Slot(k, 2, 50, 10))
	uassert.PanicsContains(t, cur, "token id out of range", func() { Slot(k, 2, 50, 51) })
	uassert.PanicsContains(t, cur, "token id out of range", func() { Slot(k, 2, 50, 0) })
}

// The key changes the permutation (a different salt reshuffles the set).
func TestPermuteDependsOnKey(t *testing.T) {
	a, b := PermKey("1", "s1"), PermKey("1", "s2")
	same := 0
	for x := int64(0); x < 100; x++ {
		if Permute(a, 100, x) == Permute(b, 100, x) {
			same++
		}
	}
	if same > 10 {
		t.Fatalf("two keys agree on %d of 100 points", same)
	}
	uassert.NotEqual(t, PermKey("1", "s"), PermKey("2", "s"))
}

func TestAssignmentVectors(t *testing.T) {
	for _, v := range vecAssign {
		key := PermKey(v.cid, v.salt)
		n := int64(len(v.slotEnds))
		slots := v.slotEnds[n-1]
		for _, tok := range v.tokens {
			slot := Slot(key, n, slots, tok[0])
			uassert.Equal(t, tok[1], slot)
			// SlotArtwork on the prefix sums (assets.SlotArtwork does the same on stored records)
			lo, hi := int64(0), n-1
			for lo < hi {
				mid := (lo + hi) / 2
				if v.slotEnds[mid] > slot {
					hi = mid
				} else {
					lo = mid + 1
				}
			}
			start := int64(0)
			if lo > 0 {
				start = v.slotEnds[lo-1]
			}
			uassert.Equal(t, tok[2], lo)
			uassert.Equal(t, tok[3], slot-start+1)
		}
	}
}

func TestArtworkSlotStart(t *testing.T) {
	a := Artwork{Editions: 4, SlotEnd: 10}
	uassert.Equal(t, int64(6), a.SlotStart())
}
