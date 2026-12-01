package core

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Phase-2/3 hooks (mainnet plan §2.4): payee deny list (I-18),
// CollectionsByEngine, RenderWithInput, paged PendingOps, Version.

func TestVersion(cur realm, t *testing.T) {
	uassert.Equal(t, "sinopia-core/4", Version())
}

func TestPayeeDenyList(cur realm, t *testing.T) {
	setup(cur)
	base := strings.TrimSuffix(selfPath, "/core")
	good := spec(1, 0)
	// every static platform realm is refused, as primary and royalty payee and as treasury
	for _, sib := range staticDeniedRealms {
		addr := chain.PackageAddress(base + "/" + sib)
		uassert.True(t, IsDeniedPayee(addr), sib)
		s := good
		s.PrimaryPayees = addr.String() + ":10000"
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, "platform realm", func() { CreateCollection(cross(cur), tCreator, s) })
	}
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "platform realm", func() {
		ProposeOp(cross(cur), OpTreasury, chain.PackageAddress(base+"/assets/v1").String())
	})
	uassert.True(t, IsDeniedPayee(chain.PackageAddress(tMinter)))
	uassert.True(t, strings.Contains(DeniedPayees(0, 50), `"path":"`+tMinter+`","address":"`+chain.PackageAddress(tMinter).String()+`","source":"minter"`))

	// payee.deny adds a realm (timelocked once collections exist)
	const offers = "gno.land/r/test/offers/v9"
	addr := chain.PackageAddress(offers)
	uassert.False(t, IsDeniedPayee(addr))
	newCollection(cur, 1) // leaves bootstrap
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "realm path", func() { ProposeOp(cross(cur), OpPayeeDeny, "g1abc") })
	uassert.AbortsContains(t, cur, "realm path", func() { ProposeOp(cross(cur), OpPayeeDeny, "gno.land/p/test/x") })
	uassert.AbortsContains(t, cur, "already denied", func() { ProposeOp(cross(cur), OpPayeeDeny, base+"/market/v1") })
	op := ProposeOp(cross(cur), OpPayeeDeny, offers)
	skip(TimelockBlocks)
	ExecuteOp(cross(cur), op)
	uassert.True(t, IsDeniedPayee(addr))
	uassert.True(t, strings.Contains(DeniedPayees(0, 50), `"path":"`+offers+`"`))
	s := good
	s.RoyaltyPayees = addr.String() + ":10000"
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "platform realm "+offers, func() { CreateCollection(cross(cur), tCreator, s) })

	// SetPayees after Final is refused too
	cid := finalCollection(cur, 1)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "platform realm", func() { SetPayees(cross(cur), cid, addr.String()+":10000") })

	// I-18: no op removes an entry
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	uassert.AbortsContains(t, cur, "unknown op", func() { ProposeOp(cross(cur), "payee.allow", offers) })
	uassert.AbortsContains(t, cur, "already denied", func() { ProposeOp(cross(cur), OpPayeeDeny, offers) })
	uassert.True(t, IsDeniedPayee(addr))
}

func TestCollectionsByEngine(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/test/byengine"
	register(cur, id, tAuthor, tagEngine{tag: "byengine", author: tAuthor}, "")
	claimOpen(cur, id, tAuthor)
	uassert.True(t, strings.Contains(Engine(id), `"collections":0`))
	var cids []string
	for i := 0; i < 3; i++ {
		s := spec(1, 0)
		s.EngineID = id
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		cids = append(cids, CreateCollection(cross(cur), tCreator, s))
	}
	uassert.True(t, strings.Contains(Engine(id), `"collections":3`))
	all := CollectionsByEngine(id, 0, 10)
	for _, cid := range cids {
		uassert.True(t, strings.Contains(all, `"cid":"`+cid+`"`))
	}
	page := CollectionsByEngine(id, 1, 1)
	uassert.True(t, strings.HasPrefix(page, `[{"cid":"`+cids[1]+`"`))
	uassert.Equal(t, 1, strings.Count(page, `"cid"`))
	uassert.Equal(t, "[]", CollectionsByEngine(id, 3, 10))
	uassert.PanicsContains(t, cur, "unknown engine", func() { CollectionsByEngine("gno.land/r/none", 0, 1) })
}

// livingEngine depends on the living fields.
type livingEngine struct{ testEngine }

func (livingEngine) Manifest() engine.Manifest {
	m := testEngine{}.Manifest()
	m.Living = true
	return m
}

func (livingEngine) Render(in engine.Input) string {
	return `<svg xmlns="http://www.w3.org/2000/svg"><desc>living|` + itoa(in.MintHeight) + "|" + itoa(in.LastMoveHeight) +
		"|" + itoa(in.Moves) + "|" + itoa(in.Height) + `</desc></svg>`
}

func TestRenderWithInput(cur realm, t *testing.T) {
	setup(cur)
	const id = "gno.land/r/test/living"
	register(cur, id, tAuthor, livingEngine{}, "")
	got := RenderWithInput(id, "", engine.SampleSeed(2), 5, 7, 3, 99, "")
	uassert.Equal(t, dataURI(`<svg xmlns="http://www.w3.org/2000/svg"><desc>living|5|7|3|99</desc></svg>`), got)
	uassert.PanicsContains(t, cur, "params rejected", func() { RenderWithInput(id, "bad", "", 1, 1, 0, 1, "") })
	// the same check as every render
	const sid = "gno.land/r/test/scripty2"
	register(cur, sid, tAuthor, scriptEngine{}, "")
	uassert.Equal(t, dataURI(placeholderSVG("Test", "Engine output rejected")),
		RenderWithInput(sid, "", engine.SampleSeed(1), 1, 1, 0, 1, ""))
}

func TestPendingOpsPaged(cur realm, t *testing.T) {
	newCollection(cur, 1)
	testing.SetRealm(testing.NewUserRealm(tAdmin))
	var ids []string
	for i := 0; i < 3; i++ {
		ids = append(ids, ProposeOp(cross(cur), OpFeeSecondary, itoa(int64(200+i))))
	}
	page := PendingOps(1, 1)
	uassert.Equal(t, 1, strings.Count(page, `"id"`))
	all := PendingOps(0, 50)
	for _, id := range ids {
		uassert.True(t, strings.Contains(all, `"id":"`+id+`"`))
	}
	for _, id := range ids {
		CancelOp(cross(cur), id)
	}
	uassert.False(t, strings.Contains(PendingOps(0, 50), `"op":"fee.secondary"`))
}

// typed views carry copies: a caller cannot change core's trait list.
func TestInfoTraitTypesIsACopy(cur realm, t *testing.T) {
	cid := newCollection(cur, 1)
	info := Info(cid)
	info.TraitTypes[0] = "Hacked"
	uassert.Equal(t, `["Head"]`, CollectionTraitTypes(cid))
	var _ types.CollectionInfo = info
}

// K-1 (Onbloc option A): the collection key also as its token sub-path
// "c/<cid>", grc721 argument order with the key first, Name/Symbol, and
// metadata attributes with both trait_type and traitType.
func TestWalletShape(cur realm, t *testing.T) {
	cid := finalCollection(cur, 2)
	key := "c/" + cid
	uassert.True(t, strings.Contains(Token(cid).ID(), "/core#"+key+".TST."))
	uassert.Equal(t, "Test", Name(key))
	uassert.Equal(t, "TST", Symbol(key))
	owner, err := OwnerOf(key, "1")
	uassert.NoError(t, err)
	uassert.Equal(t, tAlice, owner)
	a, _ := TokenURI(cid, "1")
	b, _ := TokenURI(key, "1")
	uassert.Equal(t, a, b)
	uassert.Equal(t, RoyaltyAddress(cid), RoyaltyAddress(key))
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), key, tAlice, tBob, "1")
	owner, _ = OwnerOf(cid, "1")
	uassert.Equal(t, tBob, owner)
	testing.SetRealm(testing.NewUserRealm(tBob))
	Approve(cross(cur), key, tAlice, "1")
	meta := TokenMetadata(key, "1")
	uassert.True(t, strings.Contains(meta, `"attributes":[{"trait_type":"Head","traitType":"Head","value":"`))
	uassert.PanicsContains(t, cur, "cid", func() { Name("c/") })
	uassert.PanicsContains(t, cur, "cid", func() { Name("c/c/1") })
}
