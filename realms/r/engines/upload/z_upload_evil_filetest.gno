// PKGPATH: gno.land/r/test/uploadevil

// Adversarial scenarios for uploaded collections (§14 T1–T5, T8, T12, T14,
// SA-L5, I-12, I-14, I-15). This realm plays a malicious contract that a
// victim's wallet signs a transaction through (OriginCaller = the victim),
// plus a thief's wallet and a squatter's engine realm. mint/v1 is stood in
// for by an approved test minter realm (core's own calls are what matter
// here). Every attack must fail or stay harmless.
package uploadevil

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	upload "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
)

const (
	ns         = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	minter     = "gno.land/r/test/upminter"
	uploadPath = "gno.land/r/" + ns + "/sinopia/engines/upload"
	squatPath  = "gno.land/r/test/cardsquat"
	assetsPath = "gno.land/r/" + ns + "/sinopia/assets/v1"
)

var (
	admin  = address(ns)
	victim = testutils.TestAddress("ev-victim")
	thief  = testutils.TestAddress("ev-thief")
	buyer  = testutils.TestAddress("ev-buyer")
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="#123456"/></svg>`

func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

func refused(f func()) bool { return revive(f) != nil }

func spec(name, params string, n int64, who address) types.CollectionSpec {
	return types.CollectionSpec{
		Name: name, Symbol: "EVL", EngineID: uploadPath, Params: params, MaxSupply: n,
		PrimaryPayees: who.String() + ":10000", RoyaltyPayees: who.String() + ":10000",
	}
}

// squat re-wraps the upload engine's public card under the thief's name
// (ENG-M1): its sample render is byte-identical to the real adapter's.
type squat struct{}

func (squat) Manifest() engine.Manifest {
	return engine.Manifest{Name: "Sinopia Upload", Version: "2.0.0", Author: thief, TraitTypes: []string{"Tier", "Edition", "Storage"},
		MaxSVGBytes: 16384, Kind: engine.KindMedia, MaxMediaBytes: 262144}
}
func (squat) ValidateParams(p string) error                    { return nil }
func (squat) TraitTypes(p string) []string                     { return []string{"Tier", "Edition", "Storage"} }
func (squat) CheckLaunch(cid, p string, maxSupply int64) error { return nil }
func (squat) Traits(in engine.Input) []engine.Trait            { return []engine.Trait{} }
func (squat) Render(in engine.Input) string { return uploadCard }

// uploadCard is a byte copy of the adapter's public card (render.gno).
const uploadCard = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">` +
	`<rect width="512" height="512" fill="#16130f"/>` +
	`<rect x="20" y="20" width="472" height="472" fill="none" stroke="#b5332e" stroke-width="3"/>` +
	`<text x="256" y="232" fill="#eeeeee" font-family="monospace" font-size="30" text-anchor="middle">Sinopia Upload</text>` +
	`<text x="256" y="272" fill="#999999" font-family="monospace" font-size="15" text-anchor="middle">art from a sealed asset store</text>` +
	`<text x="256" y="300" fill="#777777" font-family="monospace" font-size="12" text-anchor="middle">media engine v2</text>` +
	`</svg>`
func (squat) Media(in engine.Input) engine.Media { return engine.Media{} }

func decode(uri string) string {
	raw, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(uri, "data:image/svg+xml;base64,"))
	return string(raw)
}

func main(cur realm) {
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, minter))
	testing.SetOriginCaller(upload.Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	id := upload.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(upload.Author()))
	core.ClaimEngine(cross(cur), id)
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)

	// I-14: a squatter re-wrapping the public card cannot register it
	testing.SetOriginCaller(thief)
	testing.SetRealm(testing.NewCodeRealm(squatPath))
	println("card squat refused:", shaHex(uploadCard) == upload.CardFingerprint,
		refused(func() { core.RegisterEngine(cross(cur), squat{}, "") }),
		refused(func() { core.EngineStatus(squatPath) }))

	// the victim's sealed store: one SVG, two editions, plus one IPFS artwork
	testing.SetRealm(testing.NewUserRealm(victim))
	st := assets.NewStore(cross(cur), "victim", "Mood", "Common|Rare")
	testing.SetRealm(testing.NewUserRealm(victim))
	assets.AddArtworks(cross(cur), st, strings.Join([]string{"chain", "svg", strconv.Itoa(len(svg)), shaHex(svg), "", "2", "Rare", "Mine", "Calm"}, "|")+"\n"+
		strings.Join([]string{"ipfs", "png", "10", shaHex("i"), media.CIDFromDigest(media.CodecRaw, shaHex("i")), "1", "Common", "", ""}, "|"))
	testing.SetRealm(testing.NewUserRealm(victim))
	assets.AppendBytes(cross(cur), st, 0, 0, []byte(svg))
	testing.SetRealm(testing.NewUserRealm(victim))
	assets.Seal(cross(cur), st)

	// T1: a thief's signature cannot create a collection over it
	testing.SetOriginCaller(thief)
	testing.SetRealm(testing.NewCodeRealm(minter))
	println("thief Create refused:", refused(func() {
		core.CreateCollection(cross(cur), thief, spec("Stolen", "store:"+st, 3, thief))
	}))

	// T1 via a malicious realm the victim signs through (OriginCaller = victim):
	// it is not an approved minter, so core refuses the Create outright.
	testing.SetOriginCaller(victim)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	println("realm Create refused:", refused(func() {
		core.CreateCollection(cross(cur), victim, spec("Proxy", "store:"+st, 3, victim))
	}))

	// T8: nobody but the owner's wallet writes the store (sealed anyway)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	println("realm writes refused:", refused(func() { assets.AddArtworks(cross(cur), st, "x") }),
		refused(func() { assets.Truncate(cross(cur), st, 0) }))
	testing.SetRealm(testing.NewUserRealm(victim))
	println("post-seal writes refused:", refused(func() { assets.Truncate(cross(cur), st, 1) }))
	testing.SetRealm(testing.NewUserRealm(victim))
	println("post-seal append refused:", refused(func() { assets.AppendBytes(cross(cur), st, 0, 113, []byte("x")) }))

	// returned views are read-only for the caller, and the store is unchanged
	a := assets.ArtworkAt(st, 0)
	si := assets.Info(st)
	// (writing a.Traits[0] or si.TraitTypes[0] aborts the tx in the VM: "cannot directly
	// modify readonly tainted object"; not revive-able, so not exercised here)
	_, _ = a, si
	println("store unchanged:", assets.ArtworkAt(st, 0).Traits[0] == "Calm", assets.Info(st).TraitTypes[0] == "Mood",
		assets.Info(st).Tiers[0] == "Common")

	// the real collection
	testing.SetOriginCaller(victim)
	testing.SetRealm(testing.NewCodeRealm(minter))
	cid := core.CreateCollection(cross(cur), victim, spec("Real", "store:"+st, 3, victim))
	// T14: core refuses the launch while the store is not bound
	h := runtime.ChainHeight()
	secret := strings.Repeat("v", 40)
	ls := types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 30, RevealWindow: core.RevealWindowMin,
		CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret)}
	testing.SetRealm(testing.NewCodeRealm(minter))
	println("unbound Launch refused:", refused(func() { core.Launch(cross(cur), cid, ls) }), core.Info(cid).State.String())
	testing.SetRealm(testing.NewUserRealm(thief))
	println("thief Bind refused:", refused(func() { upload.Bind(cross(cur), cid) }))
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	println("realm Bind refused:", refused(func() { upload.Bind(cross(cur), cid) }))
	testing.SetRealm(testing.NewUserRealm(victim))
	upload.Bind(cross(cur), cid)
	testing.SetRealm(testing.NewUserRealm(thief))
	println("thief Unbind refused:", refused(func() { upload.Unbind(cross(cur), cid) }))
	// T3: one collection per store
	testing.SetRealm(testing.NewCodeRealm(minter))
	println("second collection over a bound store refused:", refused(func() {
		core.CreateCollection(cross(cur), victim, spec("Twice", "store:"+st, 3, victim))
	}))
	// SA-L5: a payee that can never spend (this adapter, assets/v1) is refused by core
	bad := spec("Payee", "", 3, victim)
	bad.RoyaltyPayees = chain.PackageAddress(assetsPath).String() + ":10000"
	testing.SetRealm(testing.NewCodeRealm(minter))
	println("assets/v1 as royalty payee refused:", refused(func() { core.CreateCollection(cross(cur), victim, bad) }))

	testing.SetRealm(testing.NewCodeRealm(minter))
	core.Launch(cross(cur), cid, ls)
	// T2: the binding is frozen from Launch on
	testing.SetRealm(testing.NewUserRealm(victim))
	println("Unbind after Launch refused:", refused(func() { upload.Unbind(cross(cur), cid) }))
	skip(1)
	testing.SetRealm(testing.NewCodeRealm(minter))
	core.MintTo(cross(cur), cid, buyer, 3)

	// T4/T5: before Final nothing leaks, and nobody can settle a key
	ph, _ := core.TokenURI(cid, "1")
	u, _ := upload.TokenURI(cid, "2")
	println("pre-final:", u == ph, core.TokenSeed(cid, "1") == "", strings.Contains(upload.TraitsBatch(cid, 0, 3), "Unrevealed"),
		!strings.Contains(upload.TokenMetadata(cid, "3"), "Calm"))
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	println("Settle before Final refused:", refused(func() { upload.Settle(cross(cur), cid) }))
	seed := engine.SampleSeed(9)
	println("RenderWith '' = card:", strings.Contains(decode(core.RenderWith(id, "", seed)), "Sinopia Upload"))
	testing.SetOriginCaller(address(""))
	println("RenderWith store params without a signer refused:", refused(func() { core.RenderWith(id, "store:"+st, seed) }))
	println("pre-final media info:", core.TokenMediaInfo(cid, "1"))
	testing.SetOriginCaller(victim)

	testing.SetRealm(testing.NewUserRealm(victim))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	println("final:", core.Info(cid).State.String(), "not fair (no beacon):", !core.FairLaunch(cid))

	// T12: a read that fails (burned token) is contained; others keep working
	testing.SetRealm(testing.NewUserRealm(buyer))
	core.Burn(cross(cur), cid, "3")
	println("burned token read refused:", refused(func() { upload.TokenArtwork(cid, "3") }))
	u1, err := core.TokenURI(cid, "1")
	println("other tokens still render:", err == nil && (strings.HasPrefix(u1, "data:image/svg+xml;base64,") || strings.HasPrefix(u1, "ipfs://")))
	// I-15: whatever this realm asks, core only serves the checked file or the card
	for _, tid := range []string{"1", "2"} {
		println("token", tid, "media:", core.TokenMediaInfo(cid, tid))
	}
	// Settle by anyone (this realm) is harmless and idempotent
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	upload.Settle(cross(cur), cid)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/uploadevil"))
	upload.Settle(cross(cur), cid)
	println("settled:", strings.Contains(upload.Status(cid), `"settled":true`))
	// T14: a collection that is never bound shows "unbound" and core never launches it
	testing.SetRealm(testing.NewUserRealm(victim))
	st2 := assets.NewStore(cross(cur), "second", "", "")
	testing.SetRealm(testing.NewUserRealm(victim))
	assets.AddArtworks(cross(cur), st2, strings.Join([]string{"ipfs", "png", "10", shaHex("j"), media.CIDFromDigest(media.CodecRaw, shaHex("j")), "1", "", ""}, "|"))
	testing.SetRealm(testing.NewUserRealm(victim))
	assets.Seal(cross(cur), st2)
	testing.SetRealm(testing.NewCodeRealm(minter))
	loose := core.CreateCollection(cross(cur), victim, spec("Loose", "store:"+st2, 1, victim))
	println("unbound collection badge:", upload.StorageBadge(loose))
	h = runtime.ChainHeight()
	ls2 := types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 30, Mode: types.ModeOpen}
	testing.SetRealm(testing.NewCodeRealm(minter))
	println("unbound open Launch refused:", refused(func() { core.Launch(cross(cur), loose, ls2) }), core.Info(loose).State.String())
	println("store still sealed and intact:", assets.Info(st).Sealed, assets.ArtworkBytes(st, 0) == svg)
}

// Output:
// card squat refused: true true true
// thief Create refused: true
// realm Create refused: true
// realm writes refused: true true
// post-seal writes refused: true
// post-seal append refused: true
// store unchanged: true true true
// unbound Launch refused: true draft
// thief Bind refused: true
// realm Bind refused: true
// thief Unbind refused: true
// second collection over a bound store refused: true
// assets/v1 as royalty payee refused: true
// Unbind after Launch refused: true
// pre-final: true true true true
// Settle before Final refused: true
// RenderWith '' = card: true
// RenderWith store params without a signer refused: true
// pre-final media info: {"source":"placeholder","mime":"image/svg+xml","sha256":"","uri":"","bytes":0}
// final: final not fair (no beacon): true
// burned token read refused: true
// other tokens still render: true
// token 1 media: {"source":"ipfs","mime":"image/png","sha256":"de7d1b721a1e0632b7cf04edf5032c8ecffa9f9a08492152b926f1a5a7e765d7","uri":"ipfs://bafkreig6punxegq6ayzlptye5x2qgleoz75j7gqijeqvfojg6gs2pz3f24","bytes":0}
// token 2 media: {"source":"data","mime":"image/svg+xml","sha256":"25e7cc575a0229cca78b38945c523264e24e03a08dd58481cb8754dcbe8a7604","uri":"","bytes":107}
// settled: true
// unbound collection badge: unbound
// unbound open Launch refused: true draft
// store still sealed and intact: true true
