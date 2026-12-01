package assets

import (
	"chain"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
)

// Test-mode lessons (realms/README.md): SetRealm sits in the same function
// as the cross call; revive() keeps partial writes, so every call expected to
// abort after writing uses a throwaway store.

var (
	owner    = testutils.TestAddress("as-owner")
	stranger = testutils.TestAddress("as-stranger")
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// pngFile is a header-valid PNG of exactly size bytes (>= 45).
func pngFile(w, h, size int, salt string) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	pad := size - len(head) - len(tail)
	fill := strings.Repeat(salt+"#", pad/(len(salt)+1)+1)[:pad]
	return head + fill + tail
}

const svgOK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#c33"/></svg>`

func rawCID(body string) string { return media.CIDFromDigest(media.CodecRaw, shaHex(body)) }

func line(kind, mime string, size int, sha, cid string, editions int, tier, title string, vals ...string) string {
	f := []string{kind, mime, strconv.Itoa(size), sha, cid, strconv.Itoa(editions), tier, title}
	return strings.Join(append(f, vals...), "|")
}

func newStore(cur realm, label, traits, tiers string) string {
	testing.SetRealm(testing.NewUserRealm(owner))
	return NewStore(cross(cur), label, traits, tiers)
}

func add(cur realm, id, batch string) string {
	testing.SetRealm(testing.NewUserRealm(owner))
	return AddArtworks(cross(cur), id, batch)
}

func appendAll(cur realm, id string, idx int64, body string, chunk int) {
	for off := 0; off < len(body); off += chunk {
		end := off + chunk
		if end > len(body) {
			end = len(body)
		}
		testing.SetRealm(testing.NewUserRealm(owner))
		AppendBytes(cross(cur), id, idx, int64(off), []byte(body[off:end]))
	}
}

func seal(cur realm, id string) {
	testing.SetRealm(testing.NewUserRealm(owner))
	Seal(cross(cur), id)
}

// --- NewStore ------------------------------------------------------------------

func TestNewStoreNames(cur realm, t *testing.T) {
	id := newStore(cur, "My set", "Background|Mood", "Common|Rare|Legendary")
	info := Info(id)
	uassert.Equal(t, owner, info.Owner)
	uassert.Equal(t, 2, len(info.TraitTypes))
	uassert.Equal(t, "Legendary", info.Tiers[2])
	uassert.False(t, info.Sealed)
	for _, bad := range []struct{ traits, tiers, msg string }{
		{"a|A", "", "duplicate"},
		{"Tier", "", "reserved"},
		{"storage", "", "reserved"},
		{"Edition", "", "reserved"},
		{"Back:ground", "", "':'"},
		{" Mood", "", "leading/trailing"},
		{"x||y", "", "must not be empty"},
		{strings.Repeat("n", 21), "", "too long"},
		{"a|b|c|d|e|f|g|h|i", "", "at most 8"},
		{"", "1|2|3|4|5|6|7|8|9", "at most 8"},
		{"", "Rare|rare", "duplicate"},
		{"Bad\nName", "", "forbidden character"},
		{"Fish<", "", "may not contain any of"},
		{"", "R&D", "may not contain any of"},
		{`Say"hi"`, "", "may not contain any of"},
		{`back\slash`, "", "may not contain any of"},
		{"a>b", "", "may not contain any of"},
	} {
		testing.SetRealm(testing.NewUserRealm(owner))
		uassert.AbortsContains(t, cur, bad.msg, func() { NewStore(cross(cur), "", bad.traits, bad.tiers) }, bad.traits+bad.tiers)
	}
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "label", func() { NewStore(cross(cur), strings.Repeat("l", 65), "", "") })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "label: may not contain any of", func() { NewStore(cross(cur), "Rock & Roll", "", "") })
	// tiers may reuse reserved words; trait types may not
	newStore(cur, "", "", "Tier|Storage")
}

func TestWalletOnlyNoCoins(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/proxy"))
	uassert.AbortsContains(t, cur, "wallet only", func() { NewStore(cross(cur), "", "", "") })
	id := newStore(cur, "", "", "")
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/proxy"))
	uassert.AbortsContains(t, cur, "wallet only", func() { AddArtworks(cross(cur), id, "x") })
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "does not accept coins", func() { NewStore(cross(cur), "", "", "") })
	testing.SetOriginSend(chain.Coins{})
}

// --- AddArtworks -----------------------------------------------------------------

func TestAddArtworksGrammar(cur realm, t *testing.T) {
	id := newStore(cur, "", "Color", "Common|Rare")
	png := pngFile(8, 8, 100, "a")
	svgSha := shaHex(svgOK)
	cases := []struct{ batch, msg string }{
		{"", "empty"},
		{"chain|png|100|" + shaHex(png) + "||1|", "expected 9"},
		{line("disk", "png", 100, shaHex(png), "", 1, "", "", ""), "kind must be"},
		{line("chain", "gif", 100, shaHex(png), "", 1, "", "", ""), "mime must be"},
		{line("chain", "PNG", 100, shaHex(png), "", 1, "", "", ""), "mime must be"},
		{line("chain", "png", 0, shaHex(png), "", 1, "", "", ""), "positive decimal"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", "")[:0] + "chain|png|0100|" + shaHex(png) + "||1|||", "positive decimal"},
		{line("chain", "png", 262145, shaHex(png), "", 1, "", "", ""), "exceeds 262144"},
		{line("chain", "svg", 16385, svgSha, "", 1, "", "", ""), "exceeds 16384"},
		{line("chain", "png", 100, strings.ToUpper(shaHex(png)), "", 1, "", "", ""), "lower-case hex"},
		{line("chain", "png", 100, shaHex(png), rawCID(png), 1, "", "", ""), "no cid"},
		{line("ipfs", "png", 100, shaHex(png), "", 1, "", "", ""), "cid: empty"},
		{line("ipfs", "png", 100, shaHex(png), "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG", 1, "", "", ""), "CIDv0"},
		{line("ipfs", "png", 100, shaHex(png), rawCID("other"), 1, "", "", ""), "digest must equal"},
		{line("ipfs", "png", 1<<20+1, shaHex(png), rawCID(png), 1, "", "", ""), "exceeds 1048576"},
		{line("chain", "png", 100, shaHex(png), "", 0, "", "", ""), "editions"},
		{line("chain", "png", 100, shaHex(png), "", 10001, "", "", ""), "editions: at most"},
		{line("chain", "png", 100, shaHex(png), "", 1, "Epic", "", ""), "unknown tier"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", strings.Repeat("t", 65), ""), "title"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", "Red‮"), "forbidden character"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", " Red"), "leading or trailing"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", strings.Repeat("v", 41)), "too long"},
		// WP-Z: no JSON/HTML-special characters in stored text (worst-store reader gas)
		{line("chain", "png", 100, shaHex(png), "", 1, "", "First <b>", ""), "title: may not contain any of"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", `a "quote"`, ""), "title: may not contain any of"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", "Salt & Pepper"), "Color: may not contain any of"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", `C:\x`), "Color: may not contain any of"},
		{line("chain", "png", 100, shaHex(png), "", 1, "", "", "1>0"), "Color: may not contain any of"},
	}
	for _, c := range cases {
		testing.SetRealm(testing.NewUserRealm(owner))
		uassert.AbortsContains(t, cur, c.msg, func() { AddArtworks(cross(cur), id, c.batch) }, c.batch)
	}
	uassert.Equal(t, int64(0), Info(id).Artworks, "every refused line happens before any write")

	// accepted: chain, ipfs raw (digest == sha), ipfs dag-pb
	unix := media.CIDFromDigest(media.CodecDagPB, shaHex("root node"))
	got := add(cur, id, strings.Join([]string{
		line("chain", "png", 100, shaHex(png), "", 3, "Rare", "First é", "Red"),
		line("ipfs", "webp", 5000, shaHex("w"), rawCID("w"), 1, "", "", ""),
		line("ipfs", "jpeg", 2<<20, shaHex("big"), unix, 2, "Common", "Big", "Red"),
	}, "\n"))
	uassert.Equal(t, "0-2", got)
	info := Info(id)
	uassert.Equal(t, int64(3), info.Artworks)
	uassert.Equal(t, int64(6), info.Slots)
	uassert.Equal(t, int64(1), info.OnchainN)
	uassert.Equal(t, int64(2), info.IPFSN)
	uassert.Equal(t, int64(100), info.OnchainBytes)
	a := ArtworkAt(id, 2)
	uassert.Equal(t, media.KindIPFSUnixFS, a.Kind)
	uassert.Equal(t, unix, a.CID)
	uassert.Equal(t, shaHex("root node"), a.Digest)
	uassert.True(t, a.Complete)
	uassert.Equal(t, "Red", a.Traits[0])
	b := ArtworkAt(id, 1)
	uassert.Equal(t, rawCID("w"), b.CID)
	uassert.Equal(t, "", b.Digest)
	uassert.Equal(t, "", b.Tier)
	c := ArtworkAt(id, 0)
	uassert.False(t, c.Complete)
	uassert.Equal(t, int64(0), c.Have)
	uassert.Equal(t, "", c.CID)
	uassert.Equal(t, int64(3), c.SlotEnd)
	// JSON (RA H-1): titles cannot hold a quote or '<' any more (assertPlain);
	// non-ASCII text is copied as is
	js := Artworks(id, 0, 1)
	uassert.True(t, strings.Contains(js, `"title":"First é"`), js)
	uassert.True(t, strings.Contains(js, `"traits":[{"trait_type":"Color","value":"Red"}]`), js)
	uassert.True(t, strings.Contains(Store(id), `"badge":"mixed"`), Store(id))
	uassert.True(t, strings.Contains(Store(id), `"nextUpload":0`), Store(id))
}

func TestDuplicateSha(cur realm, t *testing.T) {
	png := pngFile(8, 8, 100, "dup")
	l := line("chain", "png", 100, shaHex(png), "", 1, "", "")
	id := newStore(cur, "", "", "")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "appears twice", func() { AddArtworks(cross(cur), id, l+"\n"+l) })
	id2 := newStore(cur, "", "", "")
	add(cur, id2, l)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "already in this store", func() { AddArtworks(cross(cur), id2, l) })
	// the same file in another store is allowed (the indexer flags it, T3)
	id3 := newStore(cur, "", "", "")
	add(cur, id3, l)
}

func TestOwnerOnly(cur realm, t *testing.T) {
	id := newStore(cur, "", "", "")
	png := pngFile(8, 8, 60, "o")
	add(cur, id, line("chain", "png", 60, shaHex(png), "", 1, "", ""))
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsContains(t, cur, "only the store owner", func() { AddArtworks(cross(cur), id, "x") })
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsContains(t, cur, "only the store owner", func() { AppendBytes(cross(cur), id, 0, 0, []byte(png)) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsContains(t, cur, "only the store owner", func() { Truncate(cross(cur), id, 0) })
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsContains(t, cur, "only the store owner", func() { Seal(cross(cur), id) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "invalid id", func() { Seal(cross(cur), "01") })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "unknown store", func() { Seal(cross(cur), "99999") })
}

// --- AppendBytes -------------------------------------------------------------------

func TestAppendOrderResumeAndSegments(cur realm, t *testing.T) {
	id := newStore(cur, "", "", "")
	p1 := pngFile(100, 50, 70000, "one") // 3 segments
	p2 := pngFile(10, 10, 1000, "two")
	add(cur, id, line("chain", "png", 70000, shaHex(p1), "", 1, "", "")+"\n"+
		line("ipfs", "png", 10, shaHex("i"), rawCID("i"), 1, "", "")+"\n"+
		line("chain", "png", 1000, shaHex(p2), "", 1, "", ""))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "lowest incomplete", func() { AppendBytes(cross(cur), id, 2, 0, []byte(p2[:10])) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "not stored on chain", func() { AppendBytes(cross(cur), id, 1, 0, []byte("x")) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "no artwork", func() { AppendBytes(cross(cur), id, 3, 0, []byte("x")) })
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendBytes(cross(cur), id, 0, 0, []byte(p1[:40000]))
	uassert.Equal(t, int64(40000), ArtworkAt(id, 0).Have)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "offset must equal have (40000)", func() { AppendBytes(cross(cur), id, 0, 0, []byte("x")) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "1..262144", func() { AppendBytes(cross(cur), id, 0, 40000, []byte{}) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "exceeds the declared size", func() {
		AppendBytes(cross(cur), id, 0, 40000, []byte(p1[40000:]+"x"))
	})
	uassert.Equal(t, "", ArtworkBytes(id, 0), "incomplete: no bytes")
	uassert.Equal(t, "", ArtworkDataURI(id, 0))
	testing.SetRealm(testing.NewUserRealm(owner))
	AppendBytes(cross(cur), id, 0, 40000, []byte(p1[40000:]))
	uassert.True(t, ArtworkAt(id, 0).Complete)
	uassert.True(t, ArtworkBytes(id, 0) == p1)
	uassert.True(t, strings.Contains(Store(id), `"nextUpload":2`))
	appendAll(cur, id, 2, p2, 300)
	uassert.True(t, ArtworkBytes(id, 2) == p2)
	uassert.True(t, ArtworkDataURI(id, 2) == "data:image/png;base64,"+base64.StdEncoding.EncodeToString([]byte(p2)))
	uassert.Equal(t, "", ArtworkDataURI(id, 1), "ipfs: no data URI")
	uassert.True(t, strings.Contains(Store(id), `"received":71000`))
	uassert.True(t, strings.Contains(Store(id), `"complete":true`))
	uassert.True(t, strings.Contains(Store(id), `"nextUpload":-1`))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "already complete", func() { AppendBytes(cross(cur), id, 0, 70000, []byte("x")) })
}

func TestAppendRejects(cur realm, t *testing.T) {
	// sha mismatch: the completing chunk panics (the chain reverts the whole tx)
	id := newStore(cur, "", "", "")
	p := pngFile(8, 8, 80, "s")
	add(cur, id, line("chain", "png", 80, shaHex(p), "", 1, "", ""))
	q := pngFile(8, 8, 80, "t")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "sha256 mismatch", func() { AppendBytes(cross(cur), id, 0, 0, []byte(q)) })

	// header check: dimensions over 4096 (decompression bomb) and wrong magic
	for _, body := range []string{pngFile(4097, 8, 80, "d"), "GIF89a" + strings.Repeat("\x01", 74)} {
		id := newStore(cur, "", "", "")
		add(cur, id, line("chain", "png", 80, shaHex(body), "", 1, "", ""))
		testing.SetRealm(testing.NewUserRealm(owner))
		uassert.AbortsContains(t, cur, "rejected", func() { AppendBytes(cross(cur), id, 0, 0, []byte(body)) })
	}
	// SVG: the allowlist (SA-M3 cases) runs on completion
	for _, bad := range []string{
		`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:red"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><image href="https://x/y.png"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><use href="data:image/svg+xml,x"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>`,
	} {
		id := newStore(cur, "", "", "")
		add(cur, id, line("chain", "svg", len(bad), shaHex(bad), "", 1, "", ""))
		testing.SetRealm(testing.NewUserRealm(owner))
		uassert.AbortsContains(t, cur, "rejected: svg", func() { AppendBytes(cross(cur), id, 0, 0, []byte(bad)) }, bad)
	}
	ok := newStore(cur, "", "", "")
	add(cur, ok, line("chain", "svg", len(svgOK), shaHex(svgOK), "", 1, "", ""))
	appendAll(cur, ok, 0, svgOK, 7)
	uassert.True(t, ArtworkBytes(ok, 0) == svgOK)
	uassert.True(t, strings.HasPrefix(ArtworkDataURI(ok, 0), "data:image/svg+xml;base64,"))
}

// --- Truncate / Seal -----------------------------------------------------------------

func TestTruncateCutsLogAndCounters(cur realm, t *testing.T) {
	id := newStore(cur, "", "Color", "")
	var lines []string
	var files []string
	for i := 0; i < 70; i++ { // two buckets
		f := pngFile(8, 8, 1000+i, "tr"+strconv.Itoa(i))
		files = append(files, f)
		lines = append(lines, line("chain", "png", len(f), shaHex(f), "", 2, "", "", "C"+strconv.Itoa(i%3)))
	}
	add(cur, id, strings.Join(lines[:60], "\n"))
	add(cur, id, strings.Join(lines[60:], "\n"))
	for i := 0; i < 66; i++ {
		appendAll(cur, id, int64(i), files[i], 100000)
	}
	appendAll(cur, id, 66, files[66][:500], 100000)
	uassert.Equal(t, int64(140), Info(id).Slots)
	testing.SetRealm(testing.NewUserRealm(owner))
	Truncate(cross(cur), id, 65)
	info := Info(id)
	uassert.Equal(t, int64(65), info.Artworks)
	uassert.Equal(t, int64(130), info.Slots)
	uassert.Equal(t, int64(65), info.OnchainN)
	var want int64
	for i := 0; i < 65; i++ {
		want += int64(len(files[i]))
	}
	uassert.Equal(t, want, info.OnchainBytes)
	uassert.True(t, strings.Contains(Store(id), `"received":`+strconv.FormatInt(want, 10)+","), Store(id))
	uassert.True(t, ArtworkBytes(id, 64) == files[64])
	uassert.PanicsContains(t, cur, "no artwork 65", func() { ArtworkAt(id, 65) })
	// the dropped files can be added again (sha index cleaned), and the log continues
	add(cur, id, lines[65])
	appendAll(cur, id, 65, files[65], 333)
	uassert.True(t, ArtworkBytes(id, 65) == files[65])
	testing.SetRealm(testing.NewUserRealm(owner))
	Truncate(cross(cur), id, 64) // bucket boundary
	uassert.Equal(t, int64(64), Info(id).Artworks)
	testing.SetRealm(testing.NewUserRealm(owner))
	Truncate(cross(cur), id, 0)
	info = Info(id)
	uassert.Equal(t, int64(0), info.Artworks+info.Slots+info.OnchainBytes+info.OnchainN)
	uassert.True(t, strings.Contains(Store(id), `"received":0`))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "keep must be", func() { Truncate(cross(cur), id, 0) })
	add(cur, id, lines[0])
	appendAll(cur, id, 0, files[0], 100000)
	uassert.True(t, ArtworkBytes(id, 0) == files[0])
}

func TestSealRulesAndImmutability(cur realm, t *testing.T) {
	id := newStore(cur, "", "", "")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "at least one artwork", func() { Seal(cross(cur), id) })
	p := pngFile(16, 16, 200, "seal")
	add(cur, id, line("chain", "png", 200, shaHex(p), "", 1, "", ""))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "incomplete", func() { Seal(cross(cur), id) })
	appendAll(cur, id, 0, p, 64)
	seal(cur, id)
	uassert.True(t, Info(id).Sealed)
	uassert.True(t, strings.Contains(Store(id), `"state":"sealed"`))
	before := Store(id) + Artworks(id, 0, 50) + ArtworkBytes(id, 0)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "is sealed", func() { AddArtworks(cross(cur), id, "x") })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "is sealed", func() { AppendBytes(cross(cur), id, 0, 200, []byte("x")) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "is sealed", func() { Truncate(cross(cur), id, 0) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "is sealed", func() { Seal(cross(cur), id) })
	uassert.Equal(t, before, Store(id)+Artworks(id, 0, 50)+ArtworkBytes(id, 0))
}

// --- slots, composition ----------------------------------------------------------------

func TestSlotArtworkAndComposition(cur realm, t *testing.T) {
	id := newStore(cur, "", "Bg|Eyes", "Common|Rare|Legendary")
	editions := []int{1, 4, 2, 3, 1}
	tiers := []string{"Legendary", "Common", "", "Common", "Rare"}
	var lines []string
	for i, e := range editions {
		lines = append(lines, line("ipfs", "png", 10+i, shaHex("c"+strconv.Itoa(i)), rawCID("c"+strconv.Itoa(i)), e,
			tiers[i], "", []string{"Blue", "Red", "Blue", "", "Red"}[i], ""))
	}
	add(cur, id, strings.Join(lines, "\n"))
	slot := int64(0)
	for i, e := range editions {
		for k := 1; k <= e; k++ {
			idx, ed := SlotArtwork(id, slot)
			uassert.Equal(t, int64(i), idx)
			uassert.Equal(t, int64(k), ed)
			slot++
		}
	}
	uassert.PanicsContains(t, cur, "out of range", func() { SlotArtwork(id, 11) })
	uassert.PanicsContains(t, cur, "out of range", func() { SlotArtwork(id, -1) })
	c := Composition(id)
	for _, want := range []string{
		`"artworks":5,"slots":11`,
		`{"name":"Common","artworks":2,"slots":7}`,
		`{"name":"Rare","artworks":1,"slots":1}`,
		`{"name":"Legendary","artworks":1,"slots":1}`,
		`"untiered":{"artworks":1,"slots":2}`,
		`{"trait_type":"Bg","values":[{"value":"Blue","artworks":2,"slots":3},{"value":"Red","artworks":2,"slots":5}],"none":{"artworks":1,"slots":3}}`,
		`{"trait_type":"Eyes","values":[],"none":{"artworks":5,"slots":11}}`,
	} {
		uassert.True(t, strings.Contains(c, want), c+" lacks "+want)
	}
	// one edition each: identity fast path
	id2 := newStore(cur, "", "", "")
	add(cur, id2, line("ipfs", "png", 1, shaHex("f0"), rawCID("f0"), 1, "", "")+"\n"+
		line("ipfs", "png", 1, shaHex("f1"), rawCID("f1"), 1, "", ""))
	idx, ed := SlotArtwork(id2, 1)
	uassert.Equal(t, int64(1), idx)
	uassert.Equal(t, int64(1), ed)
	uassert.True(t, strings.Contains(Store(id2), `"badge":"ipfs"`))
	uassert.True(t, strings.Contains(Render("s/"+id2), "Storage: ipfs"))
}

func TestLimits(cur realm, t *testing.T) {
	id := newStore(cur, "", "", "")
	var lines []string
	for i := 0; i < 101; i++ {
		lines = append(lines, line("ipfs", "png", 1, shaHex("l"+strconv.Itoa(i)), rawCID("l"+strconv.Itoa(i)), 1, "", ""))
	}
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "at most 100", func() { AddArtworks(cross(cur), id, strings.Join(lines, "\n")) })
	// slots cap (sum of editions <= 10,000)
	add(cur, id, line("ipfs", "png", 1, shaHex("e1"), rawCID("e1"), 9999, "", ""))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "10000 slots", func() {
		AddArtworks(cross(cur), id, line("ipfs", "png", 1, shaHex("e2"), rawCID("e2"), 2, "", ""))
	})
	// dictionary caps: 100 distinct values per trait type, 255 over all types of a store
	d := newStore(cur, "", "V|W|X", "")
	var ls []string
	for n := 0; n < 100; n++ {
		ls = append(ls, line("ipfs", "png", 1, shaHex("d"+strconv.Itoa(n)), rawCID("d"+strconv.Itoa(n)), 1, "", "",
			"v"+strconv.Itoa(n), "w"+strconv.Itoa(n), "x"+strconv.Itoa(n%55)))
	}
	add(cur, d, strings.Join(ls, "\n")) // 100 + 100 + 55 = 255 values
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "100 distinct values", func() {
		AddArtworks(cross(cur), d, line("ipfs", "png", 1, shaHex("d999"), rawCID("d999"), 1, "", "", "new", "", ""))
	})
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "255 distinct trait values", func() {
		AddArtworks(cross(cur), d, line("ipfs", "png", 1, shaHex("d997"), rawCID("d997"), 1, "", "", "", "", "x99"))
	})
	add(cur, d, line("ipfs", "png", 1, shaHex("d998"), rawCID("d998"), 1, "", "", "v7", "w8", "x9")) // existing values are fine
	// value length: 32 bytes
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "too long", func() {
		AddArtworks(cross(cur), d, line("ipfs", "png", 1, shaHex("d996"), rawCID("d996"), 1, "", "", strings.Repeat("y", 33), "", ""))
	})
}

func TestStoreOnchainCap(cur realm, t *testing.T) {
	id := newStore(cur, "", "", "")
	var lines []string
	for i := 0; i < 16; i++ { // 16 x 256 KiB = 4 MiB exactly
		lines = append(lines, line("chain", "png", 262144, shaHex("cap"+strconv.Itoa(i)), "", 1, "", ""))
	}
	add(cur, id, strings.Join(lines, "\n"))
	uassert.Equal(t, int64(4<<20), Info(id).OnchainBytes)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsContains(t, cur, "on-chain bytes", func() {
		AddArtworks(cross(cur), id, line("chain", "png", 100, shaHex("capx"), "", 1, "", ""))
	})
	add(cur, id, line("ipfs", "png", 100, shaHex("capy"), rawCID("capy"), 1, "", "")) // IPFS does not count
}
