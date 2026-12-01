// PKGPATH: gno.land/r/test/katgas

// Worst core.TokenURI of a Katman token: z2's setup plus one TokenURI of the
// token that drew the big part (3,500 B inner) of all 8 layers: TierSlots,
// 8 x (SlotArtwork + ArtworkBytes), ComposeParts, core's AssertSVG and
// base64. TokenURI gas = this minus z2_worst_tokenuri_base.
package katgas

import (
	"chain"
	"chain/runtime"
	"chain/runtime/unsafe"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	assets "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/assets/v1"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	adapter "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/katman"
)

const self = "gno.land/r/test/katgas"

var (
	admin  = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")
	artist = testutils.TestAddress("kg-artist")
	buyer  = testutils.TestAddress("kg-buyer")
	_      = strconv.Itoa
	_      = art.Root
)

func shaHex(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// name is s padded to n bytes (the longest names assets/v1 accepts: layer
// names 20, part names 32).
func name(s string, n int) string { return s + strings.Repeat("x", n-len(s)) }

// filler is an allowlisted inner run of exactly n bytes (n >= 48): short
// rects (many attributes per byte, the dear case for AssertSVG), then one
// path that pads to n.
func filler(n int, tag string) string {
	el := `<rect x="12" y="34" width="5" height="7" fill="#a1b2c3"/>`
	pad := `<path d="M` + tag + `h"/>`
	k := (n - len(pad) - 12) / len(el)
	body := strings.Repeat(el, k)
	rest := n - len(body) - len(`<path d="M`) - len(`"/>`)
	return body + `<path d="M` + tag + `h` + strings.Repeat("0", rest-len(tag)-1) + `"/>`
}

// buildKit uploads and seals 8 layers x 16 parts: part 0 of every layer is
// big (bigInner bytes, weight bigW), the other 15 small (smallInner bytes,
// weight 1). Returns the store id.
func buildKit(cur realm, bigInner, smallInner int, bigW int) string {
	var types []string
	for k := 0; k < 8; k++ {
		types = append(types, name("Layer"+strconv.Itoa(k), 20))
	}
	tt := strings.Join(types, "|")
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(artist))
	id := assets.NewStore(cross(cur), "worst kit", tt, tt)
	var files, lines []string
	for k := 0; k < 8; k++ {
		for i := 0; i < 16; i++ {
			n, w := smallInner, 1
			if i == 0 {
				n, w = bigInner, bigW
			}
			f := art.Root(512, 512) + filler(n, strconv.Itoa(k*100+i)) + "</svg>"
			vals := make([]string, 8)
			vals[k] = name("Part"+strconv.Itoa(k*100+i), 32)
			lines = append(lines, strings.Join(append([]string{"chain", "svg", strconv.Itoa(len(f)), shaHex(f), "",
				strconv.Itoa(w), types[k], "part"}, vals...), "|"))
			files = append(files, f)
		}
	}
	for at := 0; at < len(lines); at += 100 {
		end := at + 100
		if end > len(lines) {
			end = len(lines)
		}
		testing.SetRealm(testing.NewUserRealm(artist))
		assets.AddArtworks(cross(cur), id, strings.Join(lines[at:end], "\n"))
	}
	for i, f := range files {
		testing.SetRealm(testing.NewUserRealm(artist))
		assets.AppendBytes(cross(cur), id, int64(i), 0, []byte(f))
	}
	testing.SetRealm(testing.NewUserRealm(artist))
	assets.Seal(cross(cur), id)
	return id
}

func register(cur realm) string {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(admin))
	core.ExecuteOp(cross(cur), core.ProposeOp(cross(cur), core.OpMinterAdd, self))
	testing.SetOriginCaller(adapter.Author())
	testing.SetRealm(testing.NewUserRealm(adapter.Author()))
	id := adapter.Register(cross(cur))
	testing.SetRealm(testing.NewUserRealm(adapter.Author()))
	core.ClaimEngine(cross(cur), id)
	testing.SetRealm(testing.NewUserRealm(adapter.Author()))
	core.SetEnginePolicy(cross(cur), id, core.PolicyOpen)
	return id
}

// final creates, launches, mints n and reveals a collection over params.
func final(cur realm, engineID, params string, n int64) string {
	testing.SetOriginCaller(artist)
	testing.SetRealm(testing.NewCodeRealm(self))
	cid := core.CreateCollection(cross(cur), artist, types.CollectionSpec{
		Name: "Worst Kit", Symbol: "WK", EngineID: engineID, Params: params, MaxSupply: n, RoyaltyBps: 500,
		PrimaryPayees: artist.String() + ":10000", RoyaltyPayees: artist.String() + ":10000",
	})
	secret := strings.Repeat("w", 40)
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(self))
	core.Launch(cross(cur), cid, types.LaunchSpec{StartHeight: h + 1, EndHeight: h + 40,
		RevealWindow: core.RevealWindowMin, CreatorCommit: safe.Commit(runtime.ChainID(), cid, "creator", secret)})
	skip(1)
	testing.SetOriginCaller(artist)
	testing.SetRealm(testing.NewCodeRealm(self))
	core.MintTo(cross(cur), cid, buyer, n)
	testing.SetRealm(testing.NewUserRealm(artist))
	core.RevealCreatorSecret(cross(cur), cid, secret)
	return cid
}

// skip advances n blocks and keeps the rest of the test context
// (testing.SkipHeights alone blanks the chain id and caller).
func skip(n int64) {
	ctx := testing.GetContext()
	ctx.CurrentRealm = unsafe.CurrentRealm()
	testing.SkipHeights(n)
	after := testing.GetContext()
	ctx.Height, ctx.Time = after.Height, after.Time
	testing.SetContext(ctx)
}

// worstToken is the first token whose every layer drew its big part.
func worstToken(cid string, totals []int64, n int) string {
	for t := 1; t <= n; t++ {
		at := art.Draw(core.TokenSeed(cid, strconv.Itoa(t)), totals)
		ok := true
		for _, x := range at {
			ok = ok && x < totals[0]-15
		}
		if ok {
			return strconv.Itoa(t)
		}
	}
	return ""
}

func main(cur realm) {
	id := register(cur)
	store := buildKit(cur, 3500, 200, 1000)
	params := `{"store":` + store + `,"palette":"Terracotta"}`
	cid := final(cur, id, params, 10)
	_, totals, _ := assets.TierSlots(store)
	tid := worstToken(cid, totals, 10)
	testing.SetOriginCaller(address(""))
	uri, _ := core.TokenURI(cid, tid)
	println(tid != "", len(uri))
}

// Output:
// true 37758

// Gas:
// 1435929358
