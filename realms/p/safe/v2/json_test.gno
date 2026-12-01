package safe

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	v1 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v1"
)

// JSONString's native fast path must not change a single byte of output
// (mainnet plan §2.1: JSON byte-identical to v1).
func TestJSONStringSameAsV1(t *testing.T) {
	cases := []string{
		"", "a", "abcdefg", "abcdefgh", "abcdefghi", "plain ascii text, 0-9 and punctuation !#$%()*+,-./:;=?@[]^_`{|}~",
		"has \"quote\" inside", `back\slash in the middle`, "tag <b> and &amp;", "x>y long enough",
		"tab\there and more", "newline\nhere and more", "cr\rhere and more", "nul\x00here and more", "del\x7fhere and more",
		"unicode Çiçek 東京 and more", "line sep   and   more", "bidi ‮ reversed", "emoji 🎨 art",
		"invalid \xff byte here", "trailing invalid \xc3", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk",
		strings.Repeat("abcdefgh", 100), strings.Repeat("abcdefgh", 100) + "<", "<" + strings.Repeat("abcdefgh", 100),
		"        ", "~~~~~~~~", "\x20\x21\x23\x24\x25\x27\x28\x29", "\x7e\x7d\x7c\x7b\x60\x5f\x5e\x5d",
	}
	for c := 0; c < 128; c++ {
		cases = append(cases, strings.Repeat("a", 8)+string(rune(c)), string(rune(c))+strings.Repeat("b", 9))
	}
	for b := 0x80; b < 0x100; b++ {
		cases = append(cases, "abcdefgh"+string([]byte{byte(b)})+"ijkl")
	}
	for _, s := range cases {
		uassert.Equal(t, v1.JSONString(s), JSONString(s), s)
	}
}

func TestJSONWriterSameAsV1(t *testing.T) {
	build := func(begin, end, beginA, endA func(), key func(string), str func(string), i func(int64), b func(bool)) {
		begin()
		key("name")
		str("Contract \"#1\" <b>")
		key("n")
		i(-3)
		key("list")
		beginA()
		i(1)
		begin()
		key("ok")
		b(true)
		end()
		str("a long plain string value")
		endA()
		key("empty")
		beginA()
		endA()
		end()
	}
	w2 := &JSONWriter{}
	build(w2.BeginObject, w2.EndObject, w2.BeginArray, w2.EndArray, w2.Key, w2.Str, w2.Int, w2.Bool)
	w1 := &v1.JSONWriter{}
	build(w1.BeginObject, w1.EndObject, w1.BeginArray, w1.EndArray, w1.Key, w1.Str, w1.Int, w1.Bool)
	uassert.Equal(t, w1.String(), w2.String())
}

func TestRawStr(cur realm, t *testing.T) {
	uri := "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="
	w := &JSONWriter{}
	w.BeginObject()
	w.RawStrField("image", uri)
	w.StrField("x", "y")
	w.Key("list")
	w.BeginArray()
	w.RawStr("0123456789abcdef")
	w.RawStr("")
	w.RawStr("a-b_c.d,e;f:g=h/i+j")
	w.EndArray()
	w.EndObject()
	uassert.Equal(t, `{"image":"`+uri+`","x":"y","list":["0123456789abcdef","","a-b_c.d,e;f:g=h/i+j"]}`, w.String())
	// same bytes as the escaping writer for every allowed string
	uassert.Equal(t, JSONString(uri), `"`+uri+`"`)
	for _, bad := range []string{`"`, `\`, "<", ">", "&", " ", "\x00", "\n", "{", "}", "'", "%", "?", "#", "\x7f", "é", "\xff", uri + " "} {
		uassert.PanicsContains(t, cur, "RawStr value may only hold", func() {
			w := &JSONWriter{}
			w.RawStrField("k", bad)
		}, bad)
	}
}
