// Package store is the WP0 measurement stand-in for assets/v1
// (docs/uploaded-collections.md §4, §5.2). Spike only: never deployed.
//
// One store holds one artwork's bytes in an append-only byte log of
// SegmentBytes-sized avl values, plus the three append paths whose cost WP0
// compares:
//   - AppendBytes: chunk []byte — MsgCall decodes the base64 argument natively
//     in the keeper (gno.land/pkg/sdk/vm/convert.go), no VM base64 work;
//   - AppendB64:   chunk string, decoded in the VM with encoding/base64;
//   - AppendText:  chunk string, raw SVG text, no decoding at all.
package store

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"

	"gno.land/p/nt/avl/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v1"
)

const (
	SegmentBytes = 32768
	MaxBytes     = 1 << 20 // spike cap (design: 64 KiB per artwork)
)

type store struct {
	owner  address
	mime   string // "image/svg+xml", "image/png", ...
	size   int64  // declared
	sha    string // declared sha256 hex
	have   int64
	sealed bool
	log    avl.Tree // PadInt(seg, 6) -> string (<= SegmentBytes)
}

var (
	stores avl.Tree // PadInt(id, 10) -> *store
	count  int64
)

func key(id int64) string { return safe.PadInt(id, 10) }

func mustStore(id string) *store {
	v := stores.Get(key(safe.ParseID("store", id)))
	if v == nil {
		panic("no such store: " + id)
	}
	return v.(*store)
}

func ownerOf(cur realm, s *store) {
	if !cur.Previous().IsUserCall() || cur.Previous().Address() != s.owner {
		panic("only the store owner (a wallet) may write")
	}
	if s.sealed {
		panic("store is sealed")
	}
}

// NewStore declares one artwork: mime, byte size and sha256 (hex).
func NewStore(cur realm, mime string, size int64, sha string) string {
	if !cur.Previous().IsUserCall() {
		panic("wallets only")
	}
	if size <= 0 || size > MaxBytes {
		panic("size out of range")
	}
	if len(sha) != 64 {
		panic("sha256 must be 64 hex chars")
	}
	count++
	stores.Set(key(count), &store{owner: cur.Previous().Address(), mime: mime, size: size, sha: sha})
	return strconv.FormatInt(count, 10)
}

func (s *store) appendRaw(offset int64, chunk string) {
	if offset != s.have {
		panic("offset must equal have (" + strconv.FormatInt(s.have, 10) + ")")
	}
	if int64(len(chunk)) == 0 || s.have+int64(len(chunk)) > s.size {
		panic("chunk exceeds the declared size")
	}
	for len(chunk) > 0 {
		seg := s.have / SegmentBytes
		k := safe.PadInt(seg, 6)
		cur := ""
		if v := s.log.Get(k); v != nil {
			cur = v.(string)
		}
		room := SegmentBytes - len(cur)
		n := len(chunk)
		if n > room {
			n = room
		}
		s.log.Set(k, cur+chunk[:n])
		s.have += int64(n)
		chunk = chunk[n:]
	}
}

// AppendBytes appends a chunk passed as []byte (the MsgCall argument is
// base64 and is decoded by the keeper before the VM runs).
func AppendBytes(cur realm, id string, offset int64, chunk []byte) {
	s := mustStore(id)
	ownerOf(cur, s)
	s.appendRaw(offset, string(chunk))
}

// AppendB64 appends a base64 string decoded inside the VM.
func AppendB64(cur realm, id string, offset int64, chunk string) {
	s := mustStore(id)
	ownerOf(cur, s)
	bz, err := base64.StdEncoding.DecodeString(chunk)
	if err != nil {
		panic("bad base64: " + err.Error())
	}
	s.appendRaw(offset, string(bz))
}

// AppendText appends raw text (SVG) unchanged.
func AppendText(cur realm, id string, offset int64, chunk string) {
	s := mustStore(id)
	ownerOf(cur, s)
	s.appendRaw(offset, chunk)
}

// Seal checks completeness and the declared sha256 (and the SVG allowlist
// for SVG), then freezes the store.
func Seal(cur realm, id string) {
	s := mustStore(id)
	ownerOf(cur, s)
	if s.have != s.size {
		panic("incomplete")
	}
	all := s.all()
	sum := sha256.Sum256([]byte(all))
	if hex.EncodeToString(sum[:]) != s.sha {
		panic("sha256 mismatch")
	}
	if s.mime == "image/svg+xml" {
		if err := safe.AssertSVG(all, 65536); err != nil {
			panic("svg rejected: " + err.Error())
		}
	}
	s.sealed = true
}

func (s *store) all() string {
	out := ""
	s.log.Iterate("", "", func(_ string, v any) bool {
		out += v.(string)
		return false
	})
	return out
}

// --- reads (non-crossing) -------------------------------------------------

func Count() int64 { return count }

func Sealed(id string) bool { return mustStore(id).sealed }

func Owner(id string) address { return mustStore(id).owner }

func Mime(id string) string { return mustStore(id).mime }

func Have(id string) int64 { return mustStore(id).have }

// Bytes returns all bytes once sealed ("" before).
func Bytes(id string) string {
	s := mustStore(id)
	if !s.sealed {
		return ""
	}
	return s.all()
}

// Range reads n bytes at off (any state; spike read benchmark).
func Range(id string, off, n int64) string {
	s := mustStore(id)
	if off < 0 || n < 0 || off+n > s.have {
		panic("range out of bounds")
	}
	out := ""
	for n > 0 {
		seg := off / SegmentBytes
		v := s.log.Get(safe.PadInt(seg, 6)).(string)
		lo := off - seg*SegmentBytes
		hi := int64(len(v))
		if hi-lo > n {
			hi = lo + n
		}
		out += v[lo:hi]
		n -= hi - lo
		off += hi - lo
	}
	return out
}

// DataURI is "data:<mime>;base64,…" once sealed, "" before.
func DataURI(id string) string {
	s := mustStore(id)
	if !s.sealed {
		return ""
	}
	return "data:" + s.mime + ";base64," + base64.StdEncoding.EncodeToString([]byte(s.all()))
}
