package engine

import (
	"errors"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

type fake struct {
	living bool
	broken string // which rule to break
}

func (f fake) Manifest() Manifest {
	return Manifest{
		Name: "Fake", Version: "1", Author: testutils.TestAddress("author"),
		TraitTypes: []string{"Color"}, Living: f.living, MaxSVGBytes: 1000, Kind: KindSVG,
	}
}

func (f fake) ValidateParams(p string) error {
	if f.broken == "params" {
		return errors.New("no defaults")
	}
	return nil
}

func (f fake) TraitTypes(p string) []string {
	if f.broken == "traittypes" {
		return []string{"Color", "Color"}
	}
	return f.Manifest().TraitTypes
}

func (f fake) CheckLaunch(cid, params string, maxSupply int64) error { return nil }

func (f fake) Traits(in Input) []Trait {
	if f.broken == "traits" {
		return []Trait{{"Shape", "x"}}
	}
	return []Trait{{"Color", in.Seed[:6]}}
}

func (f fake) Render(in Input) string {
	switch f.broken {
	case "script":
		return "<svg><script/></svg>"
	case "living":
		return "<svg>" + in.Seed + itoa(in.Moves) + "</svg>"
	}
	return "<svg>" + in.Seed + "</svg>"
}

func (f fake) Media(in Input) Media {
	if f.broken == "media" {
		return Media{Mime: MimePNG, URI: "ipfs://x"}
	}
	return Media{}
}

// mediaFake is a media engine serving one fixed PNG.
type mediaFake struct{ md Media }

func (f mediaFake) Manifest() Manifest {
	m := fake{}.Manifest()
	m.Kind, m.MaxMediaBytes = KindMedia, 4096
	return m
}
func (f mediaFake) ValidateParams(p string) error                         { return nil }
func (f mediaFake) TraitTypes(p string) []string                          { return []string{"Color"} }
func (f mediaFake) CheckLaunch(cid, params string, maxSupply int64) error { return nil }
func (f mediaFake) Traits(in Input) []Trait                               { return nil }
func (f mediaFake) Render(in Input) string                                { return "<svg>card</svg>" }
func (f mediaFake) Media(in Input) Media                                  { return f.md }

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}

func be32(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }

func pngFile(w, h, size int) string {
	head := "\x89PNG\r\n\x1a\n" + be32(13) + "IHDR" + be32(w) + be32(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be32(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("x", size-len(head)-len(tail)) + tail
}

// A raw-leaf CIDv1 whose digest is sha256("hello") (generated off chain
// with multiformats; also in docs/test-vectors/upload-v1.json style).
const (
	helloSha   = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
	helloRaw   = "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq" // codec raw
	helloDagPB = "bafybeibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq" // codec dag-pb
)

func TestConformance(t *testing.T) {
	uassert.NoError(t, Conformance(fake{}, 5))
	uassert.NoError(t, Conformance(fake{living: true, broken: "living"}, 5))

	for _, broken := range []string{"params", "traits", "script", "living", "traittypes", "media"} {
		uassert.Error(t, Conformance(fake{broken: broken}, 3), broken)
	}
	png := pngFile(4, 4, 200)
	uassert.NoError(t, Conformance(mediaFake{Media{Mime: MimePNG, Data: png, Sha256: safe.Sha256Hex(png)}}, 2))
	uassert.NoError(t, Conformance(mediaFake{}, 2)) // Media{} = the card
	uassert.Error(t, Conformance(mediaFake{Media{Mime: MimePNG, Data: png}}, 2))
}

func TestValidateManifest(t *testing.T) {
	m := fake{}.Manifest()
	uassert.NoError(t, ValidateManifest(m))

	bad := m
	bad.Name = "a\nb"
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.Author = ""
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.MaxSVGBytes = MaxSVGBytes + 1
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.TraitTypes = []string{"A", "A"}
	uassert.Error(t, ValidateManifest(bad))

	ok := m
	ok.FeeBps = MaxFeeBps
	uassert.NoError(t, ValidateManifest(ok))
	bad = m
	bad.FeeBps = MaxFeeBps + 1
	uassert.Error(t, ValidateManifest(bad))
	bad.FeeBps = -1
	uassert.Error(t, ValidateManifest(bad))

	// kind
	bad = m
	bad.Kind = ""
	uassert.Error(t, ValidateManifest(bad))
	bad.Kind = "SVG"
	uassert.Error(t, ValidateManifest(bad))
	bad = m
	bad.MaxMediaBytes = 1
	uassert.Error(t, ValidateManifest(bad), "svg engine with media bytes")
	med := m
	med.Kind = KindMedia
	uassert.Error(t, ValidateManifest(med), "media engine without media bytes")
	med.MaxMediaBytes = MaxMediaBytes
	uassert.NoError(t, ValidateManifest(med))
	med.MaxMediaBytes = MaxMediaBytes + 1
	uassert.Error(t, ValidateManifest(med))
}

func TestValidateTraits(t *testing.T) {
	m := fake{}.Manifest()
	uassert.NoError(t, ValidateTraits(m, []Trait{{"Color", "red"}}))
	uassert.Error(t, ValidateTraits(m, []Trait{{"Color", "red"}, {"Color", "blue"}}))
	uassert.Error(t, ValidateTraits(m, []Trait{{"Color", "red\tfake"}}))

	tts := []string{"Mood", "Tier"}
	uassert.NoError(t, ValidateTraitsFor(tts, []Trait{{"Tier", "Rare"}, {"Mood", "calm"}}))
	uassert.Error(t, ValidateTraitsFor(tts, []Trait{{"Color", "red"}}))

	uassert.NoError(t, ValidateTraitTypes(nil))
	uassert.Error(t, ValidateTraitTypes([]string{""}))
	uassert.Error(t, ValidateTraitTypes([]string{"a‮b"}))
	many := make([]string, MaxTraits+1)
	for i := range many {
		many[i] = "T" + itoa(int64(i))
	}
	uassert.Error(t, ValidateTraitTypes(many))
	uassert.NoError(t, ValidateTraitTypes(many[:MaxTraits]))
}

func TestCheckMedia(t *testing.T) {
	m := mediaFake{}.Manifest() // MaxMediaBytes 4096
	png := pngFile(4, 4, 300)
	ok := Media{Mime: MimePNG, Data: png, Sha256: safe.Sha256Hex(png)}
	uassert.NoError(t, CheckMedia(m, ok))

	cases := map[string]Media{
		"no sha":       {Mime: MimePNG, Data: png},
		"sha mismatch": {Mime: MimePNG, Data: png, Sha256: helloSha},
		"upper sha":    {Mime: MimePNG, Data: png, Sha256: strings.ToUpper(safe.Sha256Hex(png))},
		"wrong mime":   {Mime: MimeJPEG, Data: png, Sha256: safe.Sha256Hex(png)},
		"gif":          {Mime: "image/gif", Data: png, Sha256: safe.Sha256Hex(png)},
		"html":         {Mime: "text/html", Data: png, Sha256: safe.Sha256Hex(png)},
		"both":         {Mime: MimePNG, Data: png, Sha256: safe.Sha256Hex(png), URI: "ipfs://b"},
		"neither":      {Mime: MimePNG},
		"https":        {Mime: MimePNG, URI: "https://example.com/a.png"},
		"javascript":   {Mime: MimePNG, URI: "javascript:alert(1)"},
		"cidv0":        {Mime: MimePNG, URI: "ipfs://QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"},
	}
	for name, md := range cases {
		uassert.Error(t, CheckMedia(m, md), name)
	}
	big := pngFile(4, 4, 5000)
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, Data: big, Sha256: safe.Sha256Hex(big)}), "over MaxMediaBytes")
	huge := pngFile(1000000, 4, 300)
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, Data: huge, Sha256: safe.Sha256Hex(huge)}), "dims")

	// ipfs
	uassert.NoError(t, CheckMedia(m, Media{Mime: MimePNG, URI: "ipfs://" + helloRaw}))
	uassert.NoError(t, CheckMedia(m, Media{Mime: MimePNG, URI: "ipfs://" + helloRaw, Sha256: helloSha}))
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, URI: "ipfs://" + helloRaw, Sha256: safe.Sha256Hex("x")}))
	uassert.NoError(t, CheckMedia(m, Media{Mime: MimeWebP, URI: "ipfs://" + helloDagPB, Sha256: safe.Sha256Hex("x")}))
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, URI: "ipfs://" + strings.ToUpper(helloRaw)}))
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, URI: "IPFS://" + helloRaw}))
	uassert.Error(t, CheckMedia(m, Media{Mime: MimePNG, URI: "ipfs://" + helloRaw + "/x"}))

	svg := `<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`
	uassert.NoError(t, CheckMedia(m, Media{Mime: MimeSVG, Data: svg, Sha256: safe.Sha256Hex(svg)}))
	evil := `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
	uassert.Error(t, CheckMedia(m, Media{Mime: MimeSVG, Data: evil, Sha256: safe.Sha256Hex(evil)}))
}

func TestSampleInputIsFixed(t *testing.T) {
	uassert.Equal(t, SampleInput().Seed, SampleInput().Seed)
	uassert.Equal(t, 64, len(SampleInput().Seed))
	uassert.NotEqual(t, SampleSeed(0), SampleSeed(1))
	// identical to engine/v1 (fingerprints must not move)
	uassert.Equal(t, safe.Sha256Hex("art|engine-sample|v1"), SampleInput().Seed)
	uassert.Equal(t, safe.Sha256Hex("art|sample|v1|3"), SampleSeed(3))
}
