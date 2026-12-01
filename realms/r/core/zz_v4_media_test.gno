package core

import (
	"encoding/base64"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Media engines, per-collection trait types, the launch gate and the typed
// salt (mainnet plan §2.3, I-15, I-16). The adversarial engine in a foreign
// realm is z_evil_media_filetest.gno.

const tMediaEngine = "gno.land/r/test/media"

// mediaEngine serves a file chosen by the collection's params:
// "png" | "png256" | "svg" | "ipfs" | "bad" (fails CheckMedia) | "none" (Media{});
// "unbound" fails CheckLaunch; "dup" has duplicate trait types.
type mediaEngine struct{}

func (mediaEngine) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "Media", Version: "1", Author: tAuthor, TraitTypes: []string{"Head"},
		MaxSVGBytes: 4096, Kind: engine.KindMedia, MaxMediaBytes: engine.MaxMediaBytes,
	}
}

func (mediaEngine) ValidateParams(p string) error { return nil }

func (mediaEngine) TraitTypes(p string) []string {
	switch p {
	case "":
		return []string{"Head"}
	case "dup":
		return []string{"Colour", "Colour"}
	}
	return []string{"Colour", "Mood"}
}

func (mediaEngine) CheckLaunch(cid, p string, maxSupply int64) error {
	if p == "unbound" {
		return errUnbound
	}
	return nil
}

func (mediaEngine) Traits(in engine.Input) []engine.Trait {
	if in.Params == "" {
		return []engine.Trait{{Type: "Head", Value: "x"}}
	}
	return []engine.Trait{{Type: "Colour", Value: "Ochre"}, {Type: "Mood", Value: "calm"}}
}

func (mediaEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>card|` + in.TokenID + `</desc></svg>`
}

func (mediaEngine) Media(in engine.Input) engine.Media {
	switch in.Params {
	case "png":
		return engine.Media{Mime: engine.MimePNG, Data: mPNG, Sha256: safe.Sha256Hex(mPNG)}
	case "png256":
		return engine.Media{Mime: engine.MimePNG, Data: mPNG256, Sha256: mPNG256Sha}
	case "svg":
		return engine.Media{Mime: engine.MimeSVG, Data: mSVG, Sha256: safe.Sha256Hex(mSVG)}
	case "ipfs":
		return engine.Media{Mime: engine.MimeWebP, URI: "ipfs://" + mCID, Sha256: mCIDSha}
	case "bad":
		return engine.Media{Mime: engine.MimePNG, Data: mPNG, Sha256: mCIDSha} // sha mismatch
	}
	return engine.Media{}
}

type unboundErr struct{}

func (unboundErr) Error() string { return "store not bound" }

var errUnbound = unboundErr{}

const (
	mCID    = "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq"
	mCIDSha = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
	mSVG    = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="#c33"/></svg>`
)

var (
	mPNG       = pngOf(8, 8, 400, "m")
	mPNG256    string // built once by mediaSetup (256 KiB)
	mPNG256Sha string
)

func pngOf(w, h, size int, salt string) string {
	be := func(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	pad := size - len(head) - len(tail)
	return head + strings.Repeat(salt+"#", pad/(len(salt)+1)+1)[:pad] + tail
}

func mediaSetup(cur realm) {
	setup(cur)
	if !engines.Has(tMediaEngine) {
		testing.SetOriginCaller(tAuthor)
		testing.SetRealm(testing.NewCodeRealm(tMediaEngine))
		RegisterEngine(cross(cur), mediaEngine{}, "")
		testing.SetRealm(testing.NewUserRealm(tAuthor))
		ClaimEngine(cross(cur), tMediaEngine)
		SetEnginePolicy(cross(cur), tMediaEngine, PolicyOpen)
	}
	if mPNG256 == "" {
		mPNG256 = pngOf(512, 512, 262144, "g256")
		mPNG256Sha = safe.Sha256Hex(mPNG256)
	}
}

func mediaCollection(cur realm, params string, n int64) string {
	mediaSetup(cur)
	s := spec(n, 0)
	s.EngineID, s.Params = tMediaEngine, params
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	return CreateCollection(cross(cur), tCreator, s)
}

// finalMedia: a sold-out 2/2 media collection, tokens 1..n to alice.
func finalMedia(cur realm, params string, n int64) string {
	cid := mediaCollection(cur, params, n)
	launch(cur, cid, true)
	beaconCommit(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, n)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	RevealCreatorSecret(cross(cur), cid, secretFor(cid))
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	RevealBeaconSecret(cross(cur), cid, beaconSecretFor(cid))
	return cid
}

func b64(s string) string { return base64.StdEncoding.EncodeToString([]byte(s)) }

func TestMediaTokenURI(cur realm, t *testing.T) {
	mediaSetup(cur)
	uassert.True(t, strings.Contains(Engine(tMediaEngine), `"kind":"media","maxMediaBytes":262144`))

	// before Final: placeholder, no engine output (unchanged)
	pre := mediaCollection(cur, "png", 1)
	launch(cur, pre, true)
	beaconCommit(cur, pre)
	skip(10)
	mintTo(cur, pre, tAlice, 1)
	uri, _ := TokenURI(pre, "1")
	uassert.Equal(t, dataURI(placeholderSVG("Test", "Unrevealed")), uri)
	uassert.True(t, strings.Contains(TokenMediaInfo(pre, "1"), `"source":"placeholder"`))
	uassert.Equal(t, "", Salt(pre))

	png := finalMedia(cur, "png", 1)
	uri, _ = TokenURI(png, "1")
	uassert.Equal(t, "data:image/png;base64,"+b64(mPNG), uri)
	card, _ := TokenCard(png, "1")
	uassert.Equal(t, dataURI(mediaEngine{}.Render(engine.Input{TokenID: "1"})), card)
	uassert.Equal(t, `{"source":"data","mime":"image/png","sha256":"`+safe.Sha256Hex(mPNG)+`","uri":"","bytes":400}`,
		TokenMediaInfo(png, "1"))
	meta := TokenMetadata(png, "1")
	uassert.True(t, strings.Contains(meta, `"image":"data:image/png;base64,`+b64(mPNG)+`","image_mime":"image/png","image_sha256":"`+safe.Sha256Hex(mPNG)+`"`))

	svg := finalMedia(cur, "svg", 1)
	uri, _ = TokenURI(svg, "1")
	uassert.Equal(t, "data:image/svg+xml;base64,"+b64(mSVG), uri)

	ipfs := finalMedia(cur, "ipfs", 1)
	uri, _ = TokenURI(ipfs, "1")
	uassert.Equal(t, "ipfs://"+mCID, uri)
	uassert.True(t, strings.Contains(TokenMediaInfo(ipfs, "1"), `"source":"ipfs","mime":"image/webp","sha256":"`+mCIDSha+`","uri":"ipfs://`+mCID+`"`))
	uassert.True(t, strings.Contains(TokenMetadata(ipfs, "1"), `"image":"ipfs://`+mCID+`","image_mime":"image/webp"`))

	// a Media that fails the check, or none: the checked card (I-15)
	for _, p := range []string{"bad", "none"} {
		cid := finalMedia(cur, p, 1)
		uri, _ = TokenURI(cid, "1")
		uassert.Equal(t, dataURI(mediaEngine{}.Render(engine.Input{TokenID: "1"})), uri, p)
		uassert.True(t, strings.Contains(TokenMediaInfo(cid, "1"), `"source":"card"`), p)
		uassert.False(t, strings.Contains(TokenMetadata(cid, "1"), "image_mime"), p)
	}

	// typed salt
	uassert.Equal(t, mustCollection(png).prov.salt, Salt(png))
	uassert.Equal(t, Salt(png), Info(png).Salt)
	uassert.Equal(t, 64, len(Salt(png)))
	uassert.True(t, strings.Contains(Collection(png), `"salt":"`+Salt(png)+`"`))
}

func TestPerCollectionTraitTypes(cur realm, t *testing.T) {
	mediaSetup(cur)
	cid := finalMedia(cur, "png", 1)
	uassert.Equal(t, `["Colour","Mood"]`, CollectionTraitTypes(cid))
	info := Info(cid)
	uassert.Equal(t, 2, len(info.TraitTypes))
	uassert.Equal(t, "Colour", info.TraitTypes[0])
	uassert.Equal(t, `[{"trait_type":"Colour","value":"Ochre"},{"trait_type":"Mood","value":"calm"}]`, TokenTraits(cid, "1"))
	uassert.True(t, strings.Contains(Collection(cid), `"traitTypes":["Colour","Mood"]`))
	uassert.Equal(t, `[{"trait_type":"Colour","value":"Ochre"},{"trait_type":"Mood","value":"calm"}]`,
		TraitsWith(tMediaEngine, "png", engine.SampleSeed(1)))

	// the manifest's own list is not stored again
	def := mediaCollection(cur, "", 1)
	uassert.True(t, mustCollection(def).traitTypes == nil)
	uassert.Equal(t, `["Head"]`, CollectionTraitTypes(def))

	// static engines: unchanged
	plain := newCollection(cur, 1)
	uassert.Equal(t, `["Head"]`, CollectionTraitTypes(plain))

	// invalid lists are refused at Create
	mediaSetup(cur)
	s := spec(1, 0)
	s.EngineID, s.Params = tMediaEngine, "dup"
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "trait types rejected", func() { CreateCollection(cross(cur), tCreator, s) })
}

// T14: the engine's launch gate refuses Launch (e.g. an unbound upload
// collection); nothing is scheduled.
func TestLaunchGate(cur realm, t *testing.T) {
	cid := mediaCollection(cur, "unbound", 1)
	h := height()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "launch refused by engine: store not bound", func() {
		Launch(cross(cur), cid, types.LaunchSpec{
			StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
			CreatorCommit: commitFor(cid, roleCreator, secretFor(cid)), UseBeacon: true,
		})
	})
	uassert.Equal(t, "draft", Info(cid).State.String())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "launch refused by engine", func() {
		Launch(cross(cur), cid, types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 110, Mode: types.ModeOpen})
	})
	uassert.Equal(t, "draft", Info(cid).State.String())
}

// badMediaManifest declares no media budget.
type badMediaManifest struct{ mediaEngine }

func (badMediaManifest) Manifest() engine.Manifest {
	m := mediaEngine{}.Manifest()
	m.MaxMediaBytes = 0
	return m
}

type noKind struct{ testEngine }

func (noKind) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.Kind = ""
	return m
}

func TestRegisterKindRules(cur realm, t *testing.T) {
	setup(cur)
	testing.SetOriginCaller(tAuthor)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/badmedia"))
	uassert.AbortsContains(t, cur, "maxMediaBytes", func() { RegisterEngine(cross(cur), badMediaManifest{}, "") })
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/nokind"))
	uassert.AbortsContains(t, cur, "manifest kind", func() { RegisterEngine(cross(cur), noKind{}, "") })
}
