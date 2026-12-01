// PKGPATH: gno.land/r/test/evilmedia

// Adversarial media engine (mainnet plan §2.3, I-15, I-16). Its type is
// declared in this foreign realm, so core runs it with this realm's
// authority. Expected:
//
//   - every Media that is not a header-checked raster/SVG of an allowed
//     type with a matching sha256, or an ipfs:// CIDv1, is replaced by the
//     checked card (TokenURI never carries it);
//   - TraitTypes or CheckLaunch writing core state (or panicking) aborts
//     CreateCollection / Launch; nothing is stored or scheduled.
package evilmedia

import (
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"gno.land/p/nt/grc721/v0"
	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var (
	admin   = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	author  = testutils.TestAddress("evil-media-author")
	creator = testutils.TestAddress("evil-media-creator")
)

const minter = "gno.land/r/test/evilmediaminter"

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

func be(v int) string { return string([]byte{byte(v >> 24), byte(v >> 16), byte(v >> 8), byte(v)}) }

func png(w, h, size int) string {
	head := "\x89PNG\r\n\x1a\n" + be(13) + "IHDR" + be(w) + be(h) + "\x08\x06\x00\x00\x00" + "\x00\x00\x00\x00"
	tail := be(0) + "IEND\xaeB`\x82"
	return head + strings.Repeat("p", size-len(head)-len(tail)) + tail
}

const cidRaw = "bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq"

// cases, one token each (token id = index + 1)
var cases = []string{"ok", "magic", "big", "dims", "js", "https", "cidv0", "sha", "script", "both", "html", "gif", "upper"}

type evil struct{}

func (evil) Manifest() engine.Manifest {
	return engine.Manifest{Name: "EvilMedia", Version: "1", Author: author, TraitTypes: []string{"Mood"},
		MaxSVGBytes: 4096, Kind: engine.KindMedia, MaxMediaBytes: 1024}
}

func (evil) ValidateParams(p string) error { return nil }

func (evil) TraitTypes(p string) []string {
	switch p {
	case "write-tt":
		*core.Token("1") = grc721.Token{}
	case "panic-tt":
		panic("evil: no trait types")
	}
	return []string{"Mood"}
}

func (evil) CheckLaunch(cid, p string, n int64) error {
	if p == "write-cl" {
		*core.Token("1") = grc721.Token{}
	}
	return nil
}

func (evil) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}

func (evil) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>card</desc></svg>`
}

func (evil) Media(in engine.Input) engine.Media {
	ok := png(4, 4, 200)
	n := 0
	for i := 0; i < len(in.TokenID); i++ {
		n = n*10 + int(in.TokenID[i]-'0')
	}
	if n < 1 || n > len(cases) {
		return engine.Media{}
	}
	switch cases[n-1] {
	case "ok":
		return engine.Media{Mime: engine.MimePNG, Data: ok, Sha256: shaHex(ok)}
	case "magic":
		bad := "\x89PNX" + ok[4:]
		return engine.Media{Mime: engine.MimePNG, Data: bad, Sha256: shaHex(bad)}
	case "big":
		big := png(4, 4, 2000)
		return engine.Media{Mime: engine.MimePNG, Data: big, Sha256: shaHex(big)}
	case "dims":
		huge := png(1000000, 4, 200)
		return engine.Media{Mime: engine.MimePNG, Data: huge, Sha256: shaHex(huge)}
	case "js":
		return engine.Media{Mime: engine.MimePNG, URI: "javascript:alert(1)"}
	case "https":
		return engine.Media{Mime: engine.MimePNG, URI: "https://evil.example/a.png"}
	case "cidv0":
		return engine.Media{Mime: engine.MimePNG, URI: "ipfs://QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"}
	case "sha":
		return engine.Media{Mime: engine.MimePNG, Data: ok, Sha256: shaHex("other")}
	case "script":
		s := `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
		return engine.Media{Mime: engine.MimeSVG, Data: s, Sha256: shaHex(s)}
	case "both":
		return engine.Media{Mime: engine.MimePNG, Data: ok, Sha256: shaHex(ok), URI: "ipfs://" + cidRaw}
	case "html":
		h := "<html><script>alert(1)</script></html>"
		return engine.Media{Mime: "text/html", Data: h, Sha256: shaHex(h)}
	case "gif":
		return engine.Media{Mime: "image/gif", Data: ok, Sha256: shaHex(ok)}
	case "upper":
		return engine.Media{Mime: engine.MimePNG, URI: "ipfs://" + strings.ToUpper(cidRaw)}
	}
	return engine.Media{}
}

func spec(id, params string, n int64) types.CollectionSpec {
	return types.CollectionSpec{
		Name: "Victim", Symbol: "VIC", EngineID: id, Params: params, MaxSupply: n,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	}
}

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))

	testing.SetOriginCaller(author)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/evilmedia"))
	id := core.RegisterEngine(cross(cur), evil{}, "")
	testing.SetRealm(testing.NewUserRealm(author))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	// writes or panics from TraitTypes abort CreateCollection
	testing.SetRealm(testing.NewCodeRealm(minter))
	victim := core.CreateCollection(cross(cur), creator, spec(id, "", int64(len(cases))))
	for _, p := range []string{"write-tt", "panic-tt"} {
		testing.SetRealm(testing.NewCodeRealm(minter))
		r := revive(func() { core.CreateCollection(cross(cur), creator, spec(id, p, 1)) })
		println(p, "aborted:", r != nil, "name:", core.Token(victim).GetName(), "collections:", core.CollectionCount())
	}

	// a write from CheckLaunch aborts Launch
	testing.SetRealm(testing.NewCodeRealm(minter))
	cl := core.CreateCollection(cross(cur), creator, spec(id, "write-cl", 1))
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(minter))
	r := revive(func() {
		core.Launch(cross(cur), cl, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 10, Mode: types.ModeOpen})
	})
	println("write-cl aborted:", r != nil, "state:", core.Info(cl).State.String(), "name:", core.Token(victim).GetName())

	// one open collection, one token per adversarial Media
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), victim, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 10, Mode: types.ModeOpen})
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), victim, creator, 10)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), victim, creator, int64(len(cases)-10))
	testing.SetRealm(testing.NewUserRealm(creator))
	core.Finalize(cross(cur), victim)
	println("final:", core.Info(victim).State.String(), core.Info(victim).Badge)

	card := "data:image/svg+xml;base64,"
	for i, c := range cases {
		tid := safe.PadInt(int64(i+1), 1)
		uri, _ := core.TokenURI(victim, tid)
		kind := "other"
		switch {
		case strings.HasPrefix(uri, "data:image/png;base64,"):
			kind = "png"
		case strings.HasPrefix(uri, card):
			kind = "card"
		}
		println(c, kind, strings.Contains(core.TokenMediaInfo(victim, tid), `"source":"card"`))
	}
}

// Output:
// write-tt aborted: true name: Victim collections: 1
// panic-tt aborted: true name: Victim collections: 1
// write-cl aborted: true state: draft name: Victim
// final: final open
// ok png false
// magic card true
// big card true
// dims card true
// js card true
// https card true
// cidv0 card true
// sha card true
// script card true
// both card true
// html card true
// gif card true
// upper card true
