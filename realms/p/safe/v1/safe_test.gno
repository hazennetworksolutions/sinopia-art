package safe

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v1"
)

// H-1 regression: every character that could forge a record, a line or a
// visually different string is refused.
func TestCheckTextRejectsInjection(t *testing.T) {
	bad := []string{
		"a\tb", "a\nb", "a\rb", "a\x00b", "a\x7fb", "a\u0085b",
		"a\u2028b", "a\u2029b", "a\u202eb", "a\u2066b", "a\u200bb", "a\ufeffb",
		string([]byte{0xff, 0xfe}),
	}
	for _, s := range bad {
		uassert.Error(t, CheckText(s, 100), "should reject "+JSONString(s))
	}
	uassert.NoError(t, CheckText("Çiçek · 東京 — ok", 100))
	uassert.Error(t, CheckText(strings.Repeat("a", 11), 10))
}

func TestAssertHexAndID(cur realm, t *testing.T) {
	uassert.Equal(t, strings.Repeat("ab", 32), AssertHex("x", strings.Repeat("AB", 32), 32))
	uassert.PanicsContains(t, cur, "hex", func() { AssertHex("x", strings.Repeat("zz", 32), 32) })
	uassert.PanicsContains(t, cur, "64 hex", func() { AssertHex("x", "ab", 32) })

	uassert.Equal(t, int64(42), ParseID("cid", "42"))
	for _, s := range []string{"", "0", "01", "-1", "1a", "+1"} {
		s := s
		uassert.PanicsContains(t, cur, "invalid id", func() { ParseID("cid", s) })
	}
}

func TestSymbol(cur realm, t *testing.T) {
	AssertSymbol("symbol", "GEN-1_a")
	uassert.PanicsContains(t, cur, "1-11", func() { AssertSymbol("symbol", "") })
	uassert.PanicsContains(t, cur, "only", func() { AssertSymbol("symbol", "A B") })
}

func TestAssertSVG(t *testing.T) {
	ok := `<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs>` +
		`<rect fill="url(#g)"/><use href="#g"/><polygon points="1,2"/></svg>`
	uassert.NoError(t, AssertSVG(ok, 1000))

	bad := []string{
		``,
		`<div></div>`,
		`<svg><script>alert(1)</script></svg>`,
		`<svg><a href="javascript:alert(1)"/></svg>`,
		`<svg onload="x()"></svg>`,
		`<svg><rect onClick = "x()"/></svg>`,
		`<svg><use href="https://evil/x.svg#a"/></svg>`,
		`<svg><use xlink:href='http://evil'/></svg>`,
		`<svg><rect fill="url(https://evil/p)"/></svg>`,
		`<svg><image href="#a"/></svg>`,
		`<svg><foreignObject/></svg>`,
		`<svg><a href="&#106;avascript:x"/></svg>`,
		`<svg><style>@import "x";</style></svg>`,
	}
	for _, s := range bad {
		uassert.Error(t, AssertSVG(s, 1000), "should reject "+JSONString(s))
	}
	uassert.Error(t, AssertSVG("<svg>"+strings.Repeat("a", 100)+"</svg>", 50))
}

func TestBpsOfNeverOverflows(t *testing.T) {
	uassert.Equal(t, int64(250), BpsOf(10_000, 250))
	uassert.Equal(t, int64(0), BpsOf(39, 250)) // floor
	const max = int64(9223372036854775807)
	uassert.Equal(t, max, BpsOf(max, 10000))
	uassert.Equal(t, int64(922337203685477580), BpsOf(max, 1000))
}

func TestPayees(cur realm, t *testing.T) {
	a := testutils.TestAddress("a")
	b := testutils.TestAddress("b")
	ps := ParsePayees("p", a.String()+":7000,"+b.String()+":3000", 4)
	uassert.Equal(t, 2, len(ps))
	uassert.Equal(t, a.String()+":7000,"+b.String()+":3000", FormatPayees(ps))

	uassert.PanicsContains(t, cur, "sum to 10000", func() { ParsePayees("p", a.String()+":7000", 4) })
	uassert.PanicsContains(t, cur, "duplicate", func() {
		ParsePayees("p", a.String()+":5000,"+a.String()+":5000", 4)
	})
	uassert.PanicsContains(t, cur, "invalid address", func() { ParsePayees("p", "g1nope:10000", 4) })
	uassert.PanicsContains(t, cur, "at most", func() {
		ParsePayees("p", a.String()+":5000,"+b.String()+":5000", 1)
	})
	uassert.PanicsContains(t, cur, "invalid share", func() {
		ParsePayees("p", a.String()+":0,"+b.String()+":10000", 4)
	})
}

// I-4 building block: a split never creates or loses a unit.
func TestSplitByBpsSumsExactly(t *testing.T) {
	ps := []types.Payee{
		{Addr: testutils.TestAddress("a"), Bps: 3333},
		{Addr: testutils.TestAddress("b"), Bps: 3333},
		{Addr: testutils.TestAddress("c"), Bps: 3334},
	}
	for _, amount := range []int64{0, 1, 2, 7, 9999, 10001, 123456789} {
		parts := SplitByBps(amount, ps)
		var sum int64
		for _, p := range parts {
			uassert.True(t, p >= 0)
			sum += p
		}
		uassert.Equal(t, amount, sum)
	}
}

// FIPS 180-2 vector: pins that Sha256Hex is plain sha256 over the bytes.
func TestSha256Vector(t *testing.T) {
	uassert.Equal(t, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", Sha256Hex("abc"))
}

func TestProvenanceFormulasAreDomainSeparated(t *testing.T) {
	s := strings.Repeat("s", 32)
	uassert.NotEqual(t, Commit("onyx-1", "1", "creator", s), Commit("onyx-1", "1", "beacon", s))
	uassert.NotEqual(t, Commit("onyx-1", "1", "creator", s), Commit("onyx-1", "2", "creator", s))
	uassert.NotEqual(t, Commit("onyx-1", "1", "creator", s), Commit("gnoland-1", "1", "creator", s))
	uassert.Equal(t, Sha256Hex("art|commit|v2|onyx-1|1|creator|"+s), Commit("onyx-1", "1", "creator", s))
	uassert.Equal(t, Sha256Hex("art|seed|v1|1|7|salt"), Seed("1", "7", "salt"))
}

func TestMerkle(t *testing.T) {
	a := AllowlistLeaf("1", testutils.TestAddress("a"))
	b := AllowlistLeaf("1", testutils.TestAddress("b"))
	c := AllowlistLeaf("1", testutils.TestAddress("c"))
	ab := MerkleParent(a, b)
	root := MerkleParent(ab, c)

	uassert.True(t, MerkleVerify(root, a, b+","+c))
	uassert.True(t, MerkleVerify(root, b, a+","+c))
	uassert.True(t, MerkleVerify(root, c, ab))
	uassert.True(t, MerkleVerify(a, a, ""))

	d := AllowlistLeaf("1", testutils.TestAddress("d"))
	uassert.False(t, MerkleVerify(root, d, b+","+c))
	uassert.False(t, MerkleVerify(root, a, c+","+b)) // wrong order of levels
	uassert.False(t, MerkleVerify(root, a, "zz"))
	uassert.False(t, MerkleVerify("nothex", a, b))
	// a leaf for another collection does not verify against this root
	uassert.False(t, MerkleVerify(root, AllowlistLeaf("2", testutils.TestAddress("a")), b+","+c))
}

func TestJSON(t *testing.T) {
	uassert.Equal(t, `"a\"b\\c\n\t\u003c\u2028\u0001"`, JSONString("a\"b\\c\n\t<\u2028\x01"))

	w := &JSONWriter{}
	w.BeginObject()
	w.StrField("name", "x\ty")
	w.IntField("n", -3)
	w.Key("list")
	w.BeginArray()
	w.Int(1)
	w.BeginObject()
	w.BoolField("ok", true)
	w.EndObject()
	w.Str("z")
	w.EndArray()
	w.Key("empty")
	w.BeginArray()
	w.EndArray()
	w.EndObject()
	uassert.Equal(t, `{"name":"x\ty","n":-3,"list":[1,{"ok":true},"z"],"empty":[]}`, w.String())
}

func TestFormatHelpers(t *testing.T) {
	uassert.Equal(t, "000042", PadInt(42, 6))
	uassert.Equal(t, "1234567", PadInt(1234567, 6))
	uassert.Equal(t, "&lt;a href=&quot;x&quot;&gt;&amp;&apos;", XMLEscape(`<a href="x">&'`))
	uassert.Equal(t, int64(1017), BlocksFor(3600))
	uassert.Equal(t, int64(0), BlocksFor(0))
}
