package upload

import (
	"chain"
	"encoding/base64"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/media/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

func contains(t *testing.T, s, sub string) {
	t.Helper()
	if !strings.Contains(s, sub) {
		t.Fatalf("%q\n  does not contain %q", s, sub)
	}
}

// --- engine/v2 conformance, registration, the card's fingerprint ----------------

func TestManifestAndConformance(t *testing.T) {
	uassert.NoError(t, engine.Conformance(impl{}, 20))
	m := impl{}.Manifest()
	uassert.Equal(t, engine.KindMedia, m.Kind)
	uassert.Equal(t, int64(engine.MaxMediaBytes), m.MaxMediaBytes)
	uassert.Equal(t, int64(media.MaxRasterBytes), m.MaxMediaBytes)
	uassert.Equal(t, "Tier,Edition,Storage", strings.Join(m.TraitTypes, ","))
	uassert.Equal(t, "Tier,Edition,Storage", strings.Join(impl{}.TraitTypes(""), ","))
	uassert.Equal(t, int64(16384), m.MaxSVGBytes)
	uassert.Equal(t, int64(engine.MaxMediaSVGBytes), int64(media.MaxSVGBytes))
	uassert.Equal(t, "2.0.0", m.Version)
	uassert.Equal(t, int64(0), m.FeeBps)
	uassert.False(t, m.Living)
	uassert.NoError(t, engine.ValidateManifest(m))
	uassert.NoError(t, safe.AssertSVG(cardSVG, 16384))
	uassert.Equal(t, 0, len(impl{}.Traits(engine.SampleInput())))
	uassert.True(t, impl{}.Media(engine.SampleInput()).IsZero())
	uassert.Equal(t, cardSVG, impl{}.Render(engine.SampleInput()))
	// a caller cannot mutate the manifest's list
	m.TraitTypes[0] = "x"
	uassert.Equal(t, "Tier", impl{}.Manifest().TraitTypes[0])
}

// The v2 card's fingerprint (WP-C reserves it in core's config.gno, I-14).
func TestCardFingerprint(cur realm, t *testing.T) {
	uassert.Equal(t, CardFingerprint, safe.Sha256Hex(cardSVG))
	uassert.Equal(t, CardFingerprint, safe.Sha256Hex(impl{}.Render(engine.SampleInput())))
	setup(cur)
	contains(t, core.Engine(selfID), `"fingerprint":"`+CardFingerprint+`"`)
	contains(t, core.Engine(selfID), `"kind":"media","maxMediaBytes":262144`)
	// once core's source reserves it, the reserved author is this engine's author
	if ra := core.ReservedAuthor(CardFingerprint); ra != "" {
		uassert.Equal(t, author.String(), ra.String())
		contains(t, core.Engine(selfID), `"reservation":"source"`)
	}
}

func TestRegisterClaimRenderWith(cur realm, t *testing.T) {
	setup(cur)
	uassert.Equal(t, "unverified", core.EngineStatus(selfID))
	uassert.True(t, core.VerifyEngine(selfID))
	uassert.Equal(t, assetsID, AssetsPath())
	seed := engine.SampleSeed(4)
	uassert.Equal(t, cardSVG, decodeURI(core.RenderWith(selfID, "", seed)))
	uassert.Equal(t, "[]", core.TraitsWith(selfID, "", seed))
	testing.SetOriginCaller(Author())
	testing.SetRealm(testing.NewUserRealm(admin))
	uassert.AbortsContains(t, cur, "already registered", func() { Register(cross(cur)) })
}

// --- ValidateParams (T1) ------------------------------------------------------------

func TestValidateParams(cur realm, t *testing.T) {
	setup(cur)
	sealed := makeStore(cur, creator, "", "", []art{ipfsArt("vp1", 1, "")}, true)
	draft := makeStore(cur, creator, "", "", []art{ipfsArt("vp2", 1, "")}, false)
	testing.SetOriginCaller(creator)
	e := impl{}
	uassert.NoError(t, e.ValidateParams(""))
	uassert.NoError(t, e.ValidateParams("store:"+sealed))
	for _, p := range []string{"store:", "store:0" + sealed, "store:" + sealed + " ", "Store:" + sealed, "store:x", "{}", "store:-1",
		"store:99999"} {
		uassert.Error(t, e.ValidateParams(p), p)
	}
	uassert.ErrorContains(t, e.ValidateParams("store:"+draft), "not sealed")
	testing.SetOriginCaller(thief)
	uassert.ErrorContains(t, e.ValidateParams("store:"+sealed), "store owner is not the signer")
	testing.SetOriginCaller(address(""))
	uassert.ErrorContains(t, e.ValidateParams("store:"+sealed), "store owner is not the signer")
	// the thief cannot create a collection over the artist's store
	testing.SetOriginCaller(thief)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "store owner is not the signer", func() {
		core.CreateCollection(cross(cur), thief, uploadSpec(thief, selfID, "store:"+sealed, 1))
	})
	// RenderWith with store params never renders art (qeval: no signer -> refused)
	testing.SetOriginCaller(address(""))
	uassert.AbortsContains(t, cur, "params rejected", func() { core.RenderWith(selfID, "store:"+sealed, engine.SampleSeed(1)) })
	testing.SetOriginCaller(creator)
	uassert.Equal(t, cardSVG, decodeURI(core.RenderWith(selfID, "store:"+sealed, engine.SampleSeed(1))))
}

// --- TraitTypes(params): the collection's own trait list (M-6) -------------------------

func TestTraitTypesPerCollection(cur realm, t *testing.T) {
	setup(cur)
	e := impl{}
	full := makeStore(cur, creator, "Background|Shape", "Common|Rare", []art{ipfsArt("tt1", 2, "Rare", "Blue", "")}, true)
	uassert.Equal(t, "Tier,Background,Shape,Edition,Storage", strings.Join(e.TraitTypes("store:"+full), ","))
	plain := makeStore(cur, creator, "Mood", "", []art{ipfsArt("tt2", 1, "", "calm"), ipfsArt("tt3", 1, "", "")}, true)
	uassert.Equal(t, "Mood,Storage", strings.Join(e.TraitTypes("store:"+plain), ","))
	bare := makeStore(cur, creator, "", "", []art{ipfsArt("tt4", 1, "")}, true)
	uassert.Equal(t, "Storage", strings.Join(e.TraitTypes("store:"+bare), ","))
	same := makeStore(cur, creator, "", "A|B", []art{ipfsArt("tt5", 3, "A")}, true)
	uassert.Equal(t, "Tier,Edition,Storage", strings.Join(e.TraitTypes("store:"+same), ","))
	for _, p := range []string{"", "store:", "store:999999", "x"} {
		uassert.Equal(t, "Tier,Edition,Storage", strings.Join(e.TraitTypes(p), ","), p)
	}
	for _, st := range []string{full, plain, bare, same} {
		uassert.NoError(t, engine.ValidateTraitTypes(e.TraitTypes("store:"+st)))
	}
	// core stores the list at Create; CollectionTraitTypes / Info carry it
	cid := create(cur, creator, "store:"+full, 2)
	uassert.Equal(t, `["Tier","Background","Shape","Edition","Storage"]`, core.CollectionTraitTypes(cid))
	uassert.Equal(t, "Tier,Background,Shape,Edition,Storage", strings.Join(core.Info(cid).TraitTypes, ","))
	cid2 := create(cur, creator, "store:"+same, 3)
	uassert.Equal(t, `["Tier","Edition","Storage"]`, core.CollectionTraitTypes(cid2))
}

// --- T14: core refuses to launch an unbound upload collection -------------------------

func TestLaunchGateT14(cur realm, t *testing.T) {
	setup(cur)
	st := makeStore(cur, creator, "", "", []art{chainSVG("t14", 1, "")}, true)
	cid := create(cur, creator, "store:"+st, 1)
	e := impl{}
	uassert.ErrorContains(t, e.CheckLaunch(cid, "store:"+st, 1), "is not bound to store "+st)
	testing.SetOriginCaller(creator)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "launch refused by engine: collection "+cid+" is not bound", func() {
		core.Launch(cross(cur), cid, launchSpec(cid, 20))
	})
	uassert.Equal(t, "draft", core.Info(cid).State.String())
	// no store params at all
	empty := create(cur, creator, "", 1)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "names no store", func() { core.Launch(cross(cur), empty, launchSpec(empty, 20)) })
	// bound: the gate passes; AbortLaunch -> Unbind -> Launch is refused again
	bind(cur, creator, cid)
	uassert.NoError(t, e.CheckLaunch(cid, "store:"+st, 1))
	uassert.ErrorContains(t, e.CheckLaunch(cid, "store:"+st, 2), "must equal the store's slots 1")
	uassert.ErrorContains(t, e.CheckLaunch(cid, "store:999", 1), "is bound to store "+st+", not 999")
	launch(cur, creator, cid, 20)
	uassert.Equal(t, "scheduled", core.Info(cid).State.String())
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	core.AbortLaunch(cross(cur), cid)
	testing.SetRealm(testing.NewUserRealm(creator))
	Unbind(cross(cur), cid)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "launch refused by engine", func() { core.Launch(cross(cur), cid, launchSpec(cid, 20)) })
	// rebind and sell: the normal path
	bind(cur, creator, cid)
	launch(cur, creator, cid, 20)
	skip(1)
	mintN(cur, alice, cid, 1)
	reveal(cur, creator, cid)
	uri, _ := core.TokenURI(cid, "1")
	uassert.Equal(t, "data:image/svg+xml;base64,"+base64.StdEncoding.EncodeToString([]byte(svgFile("t14"))), uri)
}

// --- Bind / Unbind rule matrix (T1, T2, T3, T13, SA-L5) -----------------------------------

func TestBindRefusals(cur realm, t *testing.T) {
	setup(cur)
	arts := []art{ipfsArt("b1", 2, ""), ipfsArt("b2", 1, "")}
	st := makeStore(cur, creator, "", "", arts, true)

	// stranger, realm caller, coins
	cid := create(cur, creator, "store:"+st, 3)
	testing.SetRealm(testing.NewUserRealm(thief))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() { Bind(cross(cur), cid) })
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/proxy"))
	uassert.AbortsContains(t, cur, "directly from a wallet", func() { Bind(cross(cur), cid) })
	testing.SetOriginSend(chain.Coins{{"ugnot", 5}})
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "does not accept coins", func() { Bind(cross(cur), cid) })
	testing.SetOriginSend(chain.Coins{})

	// supply mismatch (T13)
	bad := create(cur, creator, "store:"+st, 2)
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "must equal the store's slots 3", func() { Bind(cross(cur), bad) })
	uassert.Equal(t, ReasonSupply, reasonOf(bad))

	// no store params
	empty := create(cur, creator, "", 3)
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "no store params", func() { Bind(cross(cur), empty) })
	uassert.Equal(t, ReasonNoStore, reasonOf(empty))

	// SA-L5: core's static deny list refuses assets/v1 and this adapter as payees
	testing.SetOriginCaller(creator)
	for _, p := range []address{assetsAd, chain.PackageAddress(selfID)} {
		primary := uploadSpec(creator, selfID, "store:"+st, 3)
		primary.PrimaryPayees = p.String() + ":10000"
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, "cannot spend", func() { core.CreateCollection(cross(cur), creator, primary) })
		royal := uploadSpec(creator, selfID, "store:"+st, 3)
		royal.RoyaltyPayees = creator.String() + ":5000," + p.String() + ":5000"
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, "cannot spend", func() { core.CreateCollection(cross(cur), creator, royal) })
	}

	// bind; a second collection over the same store cannot bind (T3) and new ones cannot even be created
	other := create(cur, creator, "store:"+st, 3)
	bind(cur, creator, cid)
	uassert.Equal(t, ReasonReady, reasonOf(cid))
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "already bound", func() { Bind(cross(cur), cid) })
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "already bound to collection "+cid, func() { Bind(cross(cur), other) })
	uassert.Equal(t, ReasonBoundElsewhere, reasonOf(other))
	testing.SetOriginCaller(creator)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "already bound", func() {
		core.CreateCollection(cross(cur), creator, uploadSpec(creator, selfID, "store:"+st, 3))
	})

	// unsealed store: a collection over it cannot even be created
	draft := makeStore(cur, creator, "", "", []art{ipfsArt("b3", 1, "")}, false)
	testing.SetOriginCaller(creator)
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "not sealed", func() {
		core.CreateCollection(cross(cur), creator, uploadSpec(creator, selfID, "store:"+draft, 1))
	})

	// store owner != collection creator: the creator role moved in Draft
	st2 := makeStore(cur, creator, "", "", []art{ipfsArt("b4", 1, "")}, true)
	moved := create(cur, creator, "store:"+st2, 1)
	testing.SetRealm(testing.NewUserRealm(creator))
	core.TransferCreator(cross(cur), moved, bob)
	testing.SetRealm(testing.NewUserRealm(bob))
	core.AcceptCreator(cross(cur), moved)
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "only the owner of store", func() { Bind(cross(cur), moved) })
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() { Bind(cross(cur), moved) })

	// after Launch the binding is frozen (T2)
	st3 := makeStore(cur, creator, "", "", []art{ipfsArt("b5", 1, "")}, true)
	late := create(cur, creator, "store:"+st3, 1)
	bind(cur, creator, late)
	launch(cur, creator, late, 20)
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "only while it is a draft", func() { Unbind(cross(cur), late) })
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "only while it is a draft", func() { Bind(cross(cur), late) })
	uassert.Equal(t, ReasonReady, reasonOf(late))
}

func reasonOf(cid string) string {
	_, reason, _, _ := Readiness(cid)
	return reason
}

// K-1: "c/<cid>" (the token sub-path key) works everywhere; keys stay bare.
func TestCollectionKeyAlias(cur realm, t *testing.T) {
	setup(cur)
	st := makeStore(cur, creator, "", "", []art{ipfsArt("k1", 1, ""), ipfsArt("k2", 1, "")}, true)
	cid := create(cur, creator, "store:"+st, 2)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	Bind(cross(cur), "c/"+cid)
	uassert.NoError(t, impl{}.CheckLaunch(cid, "store:"+st, 2))
	contains(t, Status("c/"+cid), `{"cid":"`+cid+`","upload":true`)
	uassert.Equal(t, Status(cid), Status("c/"+cid))
	launch(cur, creator, cid, 20)
	skip(1)
	mintN(cur, alice, cid, 2)
	reveal(cur, creator, cid)
	uassert.Equal(t, TokenArtwork(cid, "1"), TokenArtwork("c/"+cid, "1"))
	uassert.Equal(t, TokenMetadata(cid, "2"), TokenMetadata("c/"+cid, "2"))
	uassert.Equal(t, TraitsBatch(cid, 0, 20), TraitsBatch("c/"+cid, 0, 20))
	testing.SetRealm(testing.NewUserRealm(bob))
	Settle(cross(cur), "c/"+cid)
	contains(t, Status(cid), `"settled":true`)
}

func TestUnbindRebind(cur realm, t *testing.T) {
	setup(cur)
	st := makeStore(cur, creator, "", "", []art{ipfsArt("u1", 1, ""), ipfsArt("u2", 1, "")}, true)
	a := create(cur, creator, "store:"+st, 2)
	b := create(cur, creator, "store:"+st, 2)
	bind(cur, creator, a)
	testing.SetRealm(testing.NewUserRealm(thief))
	uassert.AbortsContains(t, cur, "only the collection's creator", func() { Unbind(cross(cur), a) })
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "is not bound", func() { Unbind(cross(cur), b) })
	testing.SetRealm(testing.NewUserRealm(creator))
	Unbind(cross(cur), a)
	uassert.Equal(t, ReasonUnbound, reasonOf(a))
	bind(cur, creator, b)
	uassert.Equal(t, ReasonReady, reasonOf(b))
	uassert.Equal(t, ReasonBoundElsewhere, reasonOf(a))
	contains(t, Status(b), `"bound":true,"ready":true,"reason":"ready","badge":"ipfs","settled":false,"maxSupply":2,"slots":2`)
}

// --- the reveal flow: placeholder before Final, the file through core after ----------

func TestPlaceholderBeforeFinalThenArt(cur realm, t *testing.T) {
	setup(cur)
	big := pngFile(64, 48, 3000, "flowpng")
	arts := []art{
		chainSVG("one", 2, "Rare", "Blue", ""),
		{kind: "chain", mime: "png", body: big, editions: 3, tier: "Common", title: "", values: []string{"Red", "Wide"}},
		ipfsArt("three", 1, "Legendary", "", "Tall"),
	}
	st := makeStore(cur, creator, "Background|Shape", "Common|Rare|Legendary", arts, true)
	cid := create(cur, creator, "store:"+st, 6)
	bind(cur, creator, cid)
	launch(cur, creator, cid, 40)
	skip(1)
	mintN(cur, alice, cid, 6)

	// T4/T5: closed but not Final -> every read is the placeholder
	ph, _ := core.TokenURI(cid, "1")
	for tid := 1; tid <= 6; tid++ {
		s := strconv.Itoa(tid)
		u, err := TokenURI(cid, s)
		uassert.NoError(t, err)
		uassert.Equal(t, ph, u)
		uassert.Equal(t, ph, TokenImage(cid, s))
		contains(t, TokenArtwork(cid, s), `"revealed":false,"ready":false`)
		uassert.Equal(t, `[{"trait_type":"Status","value":"Unrevealed"}]`, TokenTraits(cid, s))
		contains(t, TokenMetadata(cid, s), `"attributes":[{"trait_type":"Status","value":"Unrevealed"}]`)
		contains(t, core.TokenMediaInfo(cid, s), `"source":"placeholder"`)
	}
	uassert.Equal(t, `[{"tid":"1","traits":[{"trait_type":"Status","value":"Unrevealed"}]}]`, TraitsBatch(cid, 0, 1))
	testing.SetRealm(testing.NewUserRealm(bob))
	uassert.AbortsContains(t, cur, "not final yet", func() { Settle(cross(cur), cid) })

	reveal(cur, creator, cid)
	uassert.Equal(t, "final", core.Info(cid).State.String())
	salt := saltOfCID(cid)
	uassert.Equal(t, 64, len(salt))
	uassert.Equal(t, salt, core.Info(cid).Salt)
	key := media.PermKey(cid, salt)
	seen := map[int64]bool{}
	before := map[string]string{}
	for tid := int64(1); tid <= 6; tid++ {
		s := strconv.FormatInt(tid, 10)
		slot := media.Permute(key, 6, tid-1)
		uassert.False(t, seen[slot], "U-2: distinct slots")
		seen[slot] = true
		idx, ed := assets.SlotArtwork(st, slot)
		a := assets.ArtworkAt(st, idx)
		ta := TokenArtwork(cid, s)
		before[s] = ta
		contains(t, ta, `"artwork":`+strconv.FormatInt(idx, 10)+`,"slot":`+strconv.FormatInt(slot, 10)+`,"edition":`+strconv.FormatInt(ed, 10))
		contains(t, ta, `"assignment":"shuffled"`)
		contains(t, ta, `"tierSource":"creator"`)
		uri, err := TokenURI(cid, s)
		uassert.NoError(t, err)
		coreURI, _ := core.TokenURI(cid, s)
		uassert.Equal(t, coreURI, uri, "the adapter's TokenURI is core's")
		card, _ := core.TokenCard(cid, s)
		cardSVGOut := decodeURI(card)
		info := core.TokenMediaInfo(cid, s)
		// core's traits are the real-name traits (M-6), byte-identical to the adapter's
		uassert.Equal(t, TokenTraits(cid, s), core.TokenTraits(cid, s))
		coreMD := core.TokenMetadata(cid, s)
		contains(t, coreMD, `"image":"`+coreURI+`"`)
		contains(t, coreMD, `"traitType":"Storage"`)
		md := TokenMetadata(cid, s)
		contains(t, md, `"image":"`+coreURI+`"`)
		switch idx {
		case 0: // on-chain SVG: core serves the file; the card is the file itself
			uassert.Equal(t, assets.ArtworkDataURI(st, 0), coreURI)
			uassert.Equal(t, arts[0].body, cardSVGOut)
			contains(t, info, `{"source":"data","mime":"image/svg+xml","sha256":"`+a.SHA256+`","uri":"","bytes":`+strconv.Itoa(len(arts[0].body))+`}`)
			contains(t, TokenTraits(cid, s), `[{"trait_type":"Tier","value":"Rare"},{"trait_type":"Background","value":"Blue"},{"trait_type":"Edition","value":"`)
			contains(t, md, `"mimeVerified":true}`)
			contains(t, ta, `"mimeType":"image/svg+xml","mimeVerified":true`)
		case 1: // on-chain PNG: core serves the PNG, the card is the certificate
			uassert.Equal(t, "data:image/png;base64,"+base64.StdEncoding.EncodeToString([]byte(big)), coreURI)
			uassert.Equal(t, coreURI, TokenImage(cid, s))
			contains(t, cardSVGOut, "PNG · 2.9 KB · stored on-chain")
			contains(t, cardSVGOut, "Common — creator tier")
			contains(t, cardSVGOut, "Artwork #2")
			contains(t, cardSVGOut, "full image: core TokenURI")
			contains(t, info, `{"source":"data","mime":"image/png"`)
			contains(t, coreMD, `"image_mime":"image/png","image_sha256":"`+a.SHA256+`"`)
			contains(t, TokenTraits(cid, s), `{"trait_type":"Shape","value":"Wide"},{"trait_type":"Edition","value":"`)
		case 2: // IPFS: ipfs:// from core, certificate card, no inline image
			uassert.Equal(t, "ipfs://"+a.CID, coreURI)
			uassert.Equal(t, "", TokenImage(cid, s))
			contains(t, cardSVGOut, a.CID)
			contains(t, cardSVGOut, "IPFS · PNG")
			uassert.Equal(t, `{"source":"ipfs","mime":"image/png","sha256":"`+a.SHA256+`","uri":"ipfs://`+a.CID+`","bytes":0}`, info)
			contains(t, TokenArtwork(cid, s), `"uri":"ipfs://`+a.CID+`"`)
			contains(t, TokenArtwork(cid, s), `"mimeVerified":false`)
			uassert.Equal(t, `[{"trait_type":"Tier","value":"Legendary"},{"trait_type":"Shape","value":"Tall"},{"trait_type":"Storage","value":"IPFS"}]`,
				TokenTraits(cid, s))
			contains(t, md, `"image":"ipfs://`+a.CID+`","image_mime":"image/png","image_sha256":"`+a.SHA256+`","image_size":4000`)
			contains(t, md, `"storage":"ipfs"`)
			contains(t, md, `"mimeVerified":false}`)
		}
		uassert.NoError(t, safe.AssertSVG(cardSVGOut, 16384), "card is allowlist-clean")
		contains(t, md, `"tierSource":"creator","assignment":"shuffled","fair":false`)
	}
	uassert.Equal(t, "mixed", StorageBadge(cid))
	// lazy K == settled K: nothing changes after Settle (idempotent, anyone)
	testing.SetRealm(testing.NewUserRealm(bob))
	Settle(cross(cur), cid)
	testing.SetRealm(testing.NewUserRealm(thief))
	Settle(cross(cur), cid)
	contains(t, Status(cid), `"settled":true`)
	for s, ta := range before {
		uassert.Equal(t, ta, TokenArtwork(cid, s))
	}
	// TraitsBatch == per-token TokenTraits
	batch := TraitsBatch(cid, 0, 50)
	for tid := 1; tid <= 6; tid++ {
		s := strconv.Itoa(tid)
		contains(t, batch, `{"tid":"`+s+`","traits":`+TokenTraits(cid, s)+`}`)
	}
	tids, lists := TraitLists(cid, 2, 3)
	uassert.Equal(t, "3,4,5", strings.Join(tids, ","))
	uassert.Equal(t, 3, len(lists))
	// set composition (public, creator-assigned)
	sc := SetComposition(cid)
	contains(t, sc, `"ready":true,"reason":"ready","set":{"store":"`+st+`","sealed":true,"artworks":3,"slots":6`)
	contains(t, sc, `{"name":"Legendary","artworks":1,"slots":1}`)
	// U-1: the sealed store is unchanged by the whole flow
	uassert.Equal(t, 3, int(assets.Info(st).Artworks))
}

// Edition mode: a single-artwork store is sold in order ("Edition 3 of 5").
func TestEditionModeAndOneOfOne(cur realm, t *testing.T) {
	cid, _ := finalDrop(cur, "", "", []art{chainPNG("ed", 600, 5, "")}, 5)
	for tid := 1; tid <= 5; tid++ {
		s := strconv.Itoa(tid)
		contains(t, TokenArtwork(cid, s), `"artwork":0,"slot":`+strconv.Itoa(tid-1)+`,"edition":`+s+`,"editions":5,"assignment":"edition"`)
		contains(t, TokenTraits(cid, s), `{"trait_type":"Edition","value":"`+s+`/5"}`)
		uassert.Equal(t, TokenTraits(cid, s), core.TokenTraits(cid, s))
	}
	uassert.Equal(t, `["Edition","Storage"]`, core.CollectionTraitTypes(cid))
	uassert.Equal(t, "onchain", StorageBadge(cid))
	one, _ := finalDrop(cur, "", "", []art{chainSVG("solo", 1, "")}, 1)
	card, _ := core.TokenCard(one, "1")
	uassert.Equal(t, svgFile("solo"), decodeURI(card))
	coreURI, _ := core.TokenURI(one, "1")
	uassert.Equal(t, card, coreURI) // SVG art: the data URI of the file = the card
	uassert.Equal(t, `[{"trait_type":"Storage","value":"On-chain"}]`, TokenTraits(one, "1"))
	uassert.Equal(t, `[{"trait_type":"Storage","value":"On-chain"}]`, core.TokenTraits(one, "1"))
}

// Unsold supply leaves random slots unassigned; burns keep assignments.
func TestPartialSaleAndBurn(cur realm, t *testing.T) {
	arts := []art{ipfsArt("p1", 2, ""), ipfsArt("p2", 2, ""), ipfsArt("p3", 2, "")}
	cid, st := finalDrop(cur, "", "", arts, 4)
	uassert.Equal(t, int64(4), core.Info(cid).Minted)
	key := media.PermKey(cid, saltOfCID(cid))
	seen := map[int64]bool{}
	for tid := int64(1); tid <= 4; tid++ {
		slot := media.Permute(key, 6, tid-1)
		uassert.False(t, seen[slot])
		seen[slot] = true
		contains(t, TokenArtwork(cid, strconv.FormatInt(tid, 10)), `"slot":`+strconv.FormatInt(slot, 10)+",")
	}
	ta2 := TokenArtwork(cid, "2")
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Burn(cross(cur), cid, "3")
	uassert.PanicsContains(t, cur, "invalid token", func() { TokenArtwork(cid, "3") })
	_, err := TokenURI(cid, "3")
	uassert.Error(t, err)
	uassert.PanicsContains(t, cur, "invalid token", func() { TokenImage(cid, "3") })
	uassert.Equal(t, ta2, TokenArtwork(cid, "2"))
	tids, _ := TraitLists(cid, 0, 10)
	uassert.Equal(t, "1,2,4", strings.Join(tids, ","))
	uassert.PanicsContains(t, cur, "invalid token", func() { TokenArtwork(cid, "5") })
	_ = st
}

// --- snipe resistance: forged inputs get the card and no media -------------------------

func TestForgedInputsGetTheCard(cur realm, t *testing.T) {
	cid, st := finalDrop(cur, "", "", []art{chainSVG("f1", 1, ""), chainPNG("f2", 500, 1, "")}, 2)
	real := core.TokenSeed(cid, "1")
	uassert.Equal(t, 64, len(real))
	in := engine.Input{Seed: real, Params: "store:" + st, CollectionID: cid, TokenID: "1"}
	e := impl{}
	uassert.True(t, e.Render(in) != cardSVG, "core's exact input renders the card of the art")
	md := e.Media(in)
	uassert.False(t, md.IsZero())
	uassert.NoError(t, engine.CheckMedia(e.Manifest(), md))
	for _, f := range []engine.Input{
		{Seed: engine.SampleSeed(1), Params: "store:" + st, CollectionID: cid, TokenID: "1"}, // wrong seed
		{Seed: real, Params: "store:" + st, CollectionID: "0", TokenID: "1"},                  // RenderWith id
		{Seed: real, Params: "", CollectionID: cid, TokenID: "1"},                             // no params
		{Seed: real, Params: "store:" + st, CollectionID: cid, TokenID: "2"},                  // seed of another token
		{Seed: real, Params: "store:999999", CollectionID: cid, TokenID: "1"},                 // other store
		{Seed: real, Params: "store:" + st, CollectionID: "c/" + cid, TokenID: "1"},           // alias is not core's id
	} {
		uassert.Equal(t, cardSVG, e.Render(f))
		uassert.True(t, e.Media(f).IsZero())
	}
	uassert.Equal(t, `[{Storage Not bound}]`, traitsStr(e.Traits(engine.Input{Seed: "x", Params: "store:" + st, CollectionID: cid, TokenID: "1"})))
	// Studio surfaces never see store art
	uassert.Equal(t, cardSVG, decodeURI(core.RenderWith(selfID, "", real)))
}

func traitsStr(ts []engine.Trait) string {
	parts := []string{}
	for _, tr := range ts {
		parts = append(parts, "{"+tr.Type+" "+tr.Value+"}")
	}
	return "[" + strings.Join(parts, ",") + "]"
}

// --- badges, status, other engines -------------------------------------------------------

const svgEnginePath = "gno.land/r/test/upsvgengine"

var svgAuthor = testutils.TestAddress("up-svg-author")

// svgEngine is a minimal generative (KindSVG) engine for "computed" badges.
type svgEngine struct{}

func (svgEngine) Manifest() engine.Manifest {
	return engine.Manifest{Name: "SvgTest", Version: "1", Author: svgAuthor, TraitTypes: []string{"Mood"},
		MaxSVGBytes: 4096, Kind: engine.KindSVG}
}
func (svgEngine) ValidateParams(p string) error                    { return nil }
func (svgEngine) TraitTypes(p string) []string                     { return []string{"Mood"} }
func (svgEngine) CheckLaunch(cid, p string, maxSupply int64) error { return nil }
func (svgEngine) Traits(in engine.Input) []engine.Trait {
	return []engine.Trait{{Type: "Mood", Value: "calm"}}
}

func (svgEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>up-svg ` + in.Seed + `</desc></svg>`
}
func (svgEngine) Media(in engine.Input) engine.Media { return engine.Media{} }

func TestBadgesAndStatus(cur realm, t *testing.T) {
	setup(cur)
	testing.SetOriginCaller(svgAuthor)
	testing.SetRealm(testing.NewCodeRealm(svgEnginePath))
	core.RegisterEngine(cross(cur), svgEngine{}, "")
	testing.SetRealm(testing.NewUserRealm(svgAuthor))
	core.ClaimEngine(cross(cur), svgEnginePath)
	core.SetEnginePolicy(cross(cur), svgEnginePath, core.PolicyOpen)
	gen := createSpec(cur, creator, uploadSpec(creator, svgEnginePath, "", 2))
	uassert.False(t, IsUpload(gen))
	uassert.Equal(t, "computed", StorageBadge(gen))
	contains(t, Status(gen), `"upload":false,"state":"draft","store":"","bound":false,"ready":false,"reason":"not-upload","badge":"computed"`)
	uassert.PanicsContains(t, cur, "does not use the upload engine", func() { TokenArtwork(gen, "1") })
	uassert.PanicsContains(t, cur, "does not use the upload engine", func() { TokenImage(gen, "1") })
	_, err := TokenURI(gen, "1")
	uassert.ErrorContains(t, err, "does not use the upload engine")
	testing.SetRealm(testing.NewUserRealm(creator))
	uassert.AbortsContains(t, cur, "does not use the upload engine", func() { Bind(cross(cur), gen) })

	on := makeStore(cur, creator, "", "", []art{chainPNG("bo", 500, 1, "")}, true)
	ip := makeStore(cur, creator, "", "", []art{ipfsArt("bi", 1, "")}, true)
	mx := makeStore(cur, creator, "", "", []art{chainPNG("bm", 500, 1, ""), ipfsArt("bm", 1, "")}, true)
	for _, c := range []struct{ store, badge string }{{on, "onchain"}, {ip, "ipfs"}, {mx, "mixed"}} {
		cid := create(cur, creator, "store:"+c.store, assets.Info(c.store).Slots)
		uassert.Equal(t, "unbound", StorageBadge(cid))
		bind(cur, creator, cid)
		uassert.True(t, IsUpload(cid))
		uassert.Equal(t, c.badge, StorageBadge(cid))
		uassert.Equal(t, c.store, StoreOf(cid))
	}
	contains(t, Render(""), "collections bound to sealed asset stores")
}

func TestHelpers(t *testing.T) {
	uassert.Equal(t, "", finalSalt(""))
	uassert.Equal(t, "", finalSalt(strings.Repeat("A", 64)))
	uassert.Equal(t, "", finalSalt(strings.Repeat("b", 63)))
	uassert.Equal(t, strings.Repeat("b", 64), finalSalt(strings.Repeat("b", 64)))
	for _, p := range []string{"store:1", "store:42"} {
		_, ok := parseParams(p)
		uassert.True(t, ok, p)
	}
	for _, p := range []string{"store:", "store:01", "store:1a", "store:12345678901", " store:1"} {
		_, ok := parseParams(p)
		uassert.False(t, ok, p)
	}
	uassert.Equal(t, "999 B", sizeLabel(999))
	uassert.Equal(t, "1.0 KB", sizeLabel(1024))
	uassert.Equal(t, "256.0 KB", sizeLabel(262144))
	uassert.Equal(t, int64(0), tidNum("01"))
	a := media.Artwork{Kind: media.KindIPFSRaw, Mime: media.MimePNG, CID: "bafk"}
	uassert.Equal(t, "ipfs://bafk", a.URI())
	uassert.False(t, a.MimeVerified())
	a = media.Artwork{Kind: media.KindChain, Mime: media.MimeSVG, Complete: true}
	uassert.Equal(t, "", a.URI())
	uassert.True(t, a.MimeVerified())
	uassert.Equal(t, "image/svg+xml", a.MimeType())
}
