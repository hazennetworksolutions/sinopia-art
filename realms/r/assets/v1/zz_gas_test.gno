package assets

import (
	"chain"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

// Component microbenchmarks of the AddArtworks path (read "--- GAS:" with
// gno test -v; marginal = test - TestZGas00_Empty). 100 iterations each.

var zsink int

func zline(i int) string {
	b := "z" + strconv.Itoa(i)
	return strings.Join([]string{"ipfs", "png", "4000", shaHex(b), media.CIDFromDigest(media.CodecRaw, shaHex(b)), "1",
		"Rare", "Title " + strconv.Itoa(i), "C" + strconv.Itoa(i%7), "M" + strconv.Itoa(i%5)}, "|")
}

var zlines []string

func TestZGas00_Empty(t *testing.T) {
	if zlines == nil {
		for i := 0; i < 100; i++ {
			zlines = append(zlines, zline(i))
		}
	}
}

func TestZGas01_Split100(t *testing.T) {
	for _, l := range zlines {
		zsink += len(strings.Split(l, "|"))
	}
}

func TestZGas02_ParseCID100(t *testing.T) {
	for _, l := range zlines {
		_, d, _ := media.ParseCIDv1(strings.Split(l, "|")[4])
		zsink += len(d)
	}
}

func TestZGas03_CIDFromDigest100(t *testing.T) {
	d := shaHex("x")
	for i := 0; i < 100; i++ {
		zsink += len(media.CIDFromDigest(media.CodecRaw, d))
	}
}

func TestZGas04_HexDecode100(t *testing.T) {
	d := shaHex("x")
	for i := 0; i < 100; i++ {
		b, _ := hex.DecodeString(d)
		zsink += len(b)
	}
}

func TestZGas05_IsHex32_100(t *testing.T) {
	d := shaHex("x")
	for i := 0; i < 100; i++ {
		if media.IsHex32(d) {
			zsink++
		}
	}
}

func TestZGas06_AssertText100(t *testing.T) {
	for i := 0; i < 100; i++ {
		safe.AssertText("t", "Title number 12345", 64)
	}
}

func TestZGas07_Encode100(t *testing.T) {
	r := record{kind: 2, mime: 2, size: 4000, have: 4000, editions: 1, slotEnd: 1, sha: strings.Repeat("a", 32), digest: strings.Repeat("\x00", 32)}
	for i := 0; i < 100; i++ {
		zsink += len(r.encode())
	}
}

func TestZGas08_Emit100(t *testing.T) {
	for i := 0; i < 100; i++ {
		chain.Emit("ArtworkAdded", "store", "1", "idx", "7", "kind", "ipfs", "mime", "png", "size", "4000",
			"sha256", "aa", "cid", "bb", "editions", "1", "tier", "Rare")
	}
}

func TestZGas09_ShaHex100(t *testing.T) {
	r := record{sha: strings.Repeat("a", 32)}
	for i := 0; i < 100; i++ {
		zsink += len(r.shaHex())
	}
}

func TestZGas10_ParseLine100(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	id := NewStore(cross(cur), "", "Color|Mood", "Common|Rare")
	s := mustStore(id)
	for i, l := range zlines {
		var look map[string]int
		r, title := s.parseLine(i, split(l, '|'), &look)
		zsink += len(title) + int(r.size)
	}
}

func splitIndexByte(s string, sep byte) []string {
	var out []string
	for {
		i := strings.IndexByte(s, sep)
		if i < 0 {
			return append(out, s)
		}
		out = append(out, s[:i])
		s = s[i+1:]
	}
}

func splitLoop(s string, sep byte) []string {
	var out []string
	start := 0
	for i := 0; i < len(s); i++ {
		if s[i] == sep {
			out = append(out, s[start:i])
			start = i + 1
		}
	}
	return append(out, s[start:])
}

func TestZGas11_SplitIndexByte100(t *testing.T) {
	for _, l := range zlines {
		zsink += len(splitIndexByte(l, '|'))
	}
}

func TestZGas12_SplitLoop100(t *testing.T) {
	for _, l := range zlines {
		zsink += len(splitLoop(l, '|'))
	}
}

func TestZGas13_SplitBatch(t *testing.T) { zsink += len(strings.Split(strings.Join(zlines, "\n"), "\n")) }

func TestZGas14_JoinOnly(t *testing.T) { zsink += len(strings.Join(zlines, "\n")) }

func TestZGas15_SplitBatchIndexByte(t *testing.T) {
	zsink += len(splitIndexByte(strings.Join(zlines, "\n"), '\n'))
}

func TestZGas16_StringsCut100(t *testing.T) {
	for _, l := range zlines {
		rest := l
		for {
			a, b, ok := strings.Cut(rest, "|")
			zsink += len(a)
			if !ok {
				break
			}
			rest = b
		}
	}
}
