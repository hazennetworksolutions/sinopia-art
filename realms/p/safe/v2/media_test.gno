package safe

import (
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// The p/media/v1 CID and image tests, re-run against the moved checks.

func unhex(t *testing.T, s string) string {
	bz, err := hex.DecodeString(s)
	if err != nil {
		t.Fatalf("bad hex in vector: %v", err)
	}
	return string(bz)
}

func TestCIDVectors(t *testing.T) {
	for _, v := range vecCIDValid {
		codec, digest, err := ParseCIDv1(v.cid)
		uassert.NoError(t, err, v.cid)
		uassert.Equal(t, v.codec, codec, v.cid)
		uassert.Equal(t, v.digest, digest, v.cid)
		uassert.Equal(t, v.cid, CIDFromDigest(codec, digest), "round trip")
		uassert.True(t, IsIPFSURI(IPFSScheme+v.cid), v.cid)
	}
	for _, s := range vecCIDInvalid {
		_, _, err := ParseCIDv1(s)
		uassert.Error(t, err, "must refuse "+strconv.Quote(s))
		uassert.False(t, IsIPFSURI(IPFSScheme+s), s)
	}
}

func TestIsIPFSURI(t *testing.T) {
	c := vecCIDValid[0].cid
	uassert.True(t, IsIPFSURI("ipfs://"+c))
	for _, s := range []string{"", "ipfs://", c, "IPFS://" + c, "ipfs:/" + c, "ipfs://" + c + "/", "ipfs://" + c + "?x", " ipfs://" + c, "ipfs://ipfs/" + c, "https://ipfs.io/ipfs/" + c} {
		uassert.False(t, IsIPFSURI(s), s)
	}
}

func TestCIDKnownPrefixes(cur realm, t *testing.T) {
	d := Sha256Hex("x")
	uassert.True(t, strings.HasPrefix(CIDFromDigest(CodecRaw, d), "bafkrei"))
	uassert.True(t, strings.HasPrefix(CIDFromDigest(CodecDagPB, d), "bafybei"))
	uassert.Equal(t, 59, len(CIDFromDigest(CodecRaw, d)))
	uassert.PanicsContains(t, cur, "unsupported codec", func() { CIDFromDigest(0x71, d) })
	uassert.PanicsContains(t, cur, "64 lower-case hex", func() { CIDFromDigest(CodecRaw, strings.ToUpper(d)) })
	uassert.PanicsContains(t, cur, "64 lower-case hex", func() { CIDFromDigest(CodecRaw, d[:62]) })
	uassert.False(t, IsHex32(d[:63]+"g"))
	uassert.True(t, IsHex32(d))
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

func TestImageVectors(t *testing.T) {
	for _, v := range vecImagesOK {
		w, h, err := ImageDims(v.mime, unhex(t, v.hex))
		uassert.NoError(t, err, v.mime+" "+v.hex)
		uassert.Equal(t, v.w, w)
		uassert.Equal(t, v.h, h)
		uassert.NoError(t, CheckImage(v.mime, unhex(t, v.hex)))
	}
	for _, v := range vecImagesBad {
		_, _, err := ImageDims(v.mime, unhex(t, v.hex))
		uassert.Error(t, err, v.mime+" "+v.hex)
		uassert.Error(t, CheckImage(v.mime, unhex(t, v.hex)))
	}
}

func TestImageTruncationsNeverPass(t *testing.T) {
	for _, v := range vecImagesOK {
		full := unhex(t, v.hex)
		for n := 0; n < len(full); n++ {
			_, _, err := ImageDims(v.mime, full[:n])
			if v.mime == MimeJPEG && err == nil && n > 0 {
				continue // a JPEG header is complete before EOI; the sha256 binds the rest
			}
			if v.mime != MimeJPEG && err == nil {
				// PNG needs IHDR + CRC; WebP's RIFF size pins the length.
				if v.mime == MimePNG && n >= 33 {
					continue
				}
				t.Fatalf("%s truncated to %d bytes accepted", v.mime, n)
			}
		}
	}
}

func TestImageWrongMagic(t *testing.T) {
	png := unhex(t, vecImagesOK[0].hex)
	for _, m := range []string{MimeWebP, MimeJPEG, MimeGIF} {
		_, _, err := ImageDims(m, png)
		uassert.Error(t, err, m)
	}
	_, _, err := ImageDims("image/bmp", png)
	uassert.ErrorContains(t, err, `media: unknown media type "image/bmp"`)
	uassert.Error(t, CheckImage("png", png), "short names are not IANA types")
	gif := "GIF89a\x10\x00\x20\x00" + strings.Repeat("\x00", 10)
	w, h, err := ImageDims(MimeGIF, gif)
	uassert.NoError(t, err)
	uassert.Equal(t, 16, w)
	uassert.Equal(t, 32, h)
	_, _, err = ImageDims(MimePNG, "\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x10\x01\x00\x00\x00\x0a"+strings.Repeat("\x00", 9))
	uassert.ErrorContains(t, err, "media: png: dimensions 4097x10 outside 1..4096")
}

func TestImageSVG(t *testing.T) {
	ok := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c33"/></svg>`
	uassert.NoError(t, CheckImage(MimeSVG, ok))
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
		uassert.Error(t, CheckImage(MimeSVG, bad), bad)
	}
	head := `<svg xmlns="http://www.w3.org/2000/svg">`
	body := strings.Repeat(`<rect width="1" height="1"/>`, (MaxSVGImageBytes-len(head))/28+1)
	uassert.ErrorContains(t, CheckImage(MimeSVG, head+body+"</svg>"), "larger than 16384")
}
