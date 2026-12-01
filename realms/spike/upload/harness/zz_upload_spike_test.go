package vm

// WP0 upload spike keeper harness (Sinopia, docs/uploaded-collections.md §19).
// Not part of the platform build: copied into
// gno.land/pkg/sdk/vm/ of a gno v1.7.0 checkout and run with
//   go test ./gno.land/pkg/sdk/vm -run TestUploadSpike -v -count=1
// It deploys the real examples tree (core, safe, engine, types + the spike
// realms) into an in-memory VMKeeper and measures real MsgCall gas, storage
// deposit and real QueryEval (qeval) behaviour. No network, no node.

import (
	"encoding/base64"
	"fmt"
	"go/parser"
	"go/token"
	"math/rand"
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"
	"time"

	bft "github.com/gnolang/gno/tm2/pkg/bft/types"
	"github.com/gnolang/gno/tm2/pkg/crypto"
	"github.com/gnolang/gno/tm2/pkg/sdk"
	"github.com/gnolang/gno/tm2/pkg/std"
	"github.com/gnolang/gno/tm2/pkg/store"
)

const (
	upNS      = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06"
	upCore    = "gno.land/r/" + upNS + "/sinopia/core"
	upStore   = "gno.land/r/" + upNS + "/sinopia/spike/upload/store"
	upAdapter = "gno.land/r/" + upNS + "/sinopia/spike/upload/adapter"
	upProbe   = "gno.land/r/" + upNS + "/sinopia/spike/upload/probe"
	upChain   = "test-chain-id"
)

type upH struct {
	t        *testing.T
	env      testEnv
	h        int64
	deployed map[string]bool
	ns       crypto.Address
}

func (u *upH) ctx() sdk.Context {
	return u.env.ctx.WithBlockHeader(&bft.Header{ChainID: upChain, Height: u.h, Time: time.Unix(1_760_000_000+u.h, 0)})
}

func importsOf(body string) []string {
	f, err := parser.ParseFile(token.NewFileSet(), "", body, parser.ImportsOnly)
	if err != nil {
		return nil
	}
	var out []string
	for _, im := range f.Imports {
		p, _ := strconv.Unquote(im.Path.Value)
		out = append(out, p)
	}
	return out
}

func (u *upH) deploy(path string) {
	if u.deployed[path] {
		return
	}
	u.deployed[path] = true
	files := loadExamplePackage(path)
	for _, f := range files {
		if strings.HasSuffix(f.Name, ".gno") {
			for _, imp := range importsOf(f.Body) {
				if strings.HasPrefix(imp, "gno.land/") {
					u.deploy(imp)
				}
			}
		}
	}
	gm := store.NewInfiniteGasMeter()
	ctx := u.env.vmk.MakeGnoTransactionStore(u.ctx().WithGasMeter(gm))
	before := u.env.bankk.GetCoins(ctx, u.ns).AmountOf("ugnot")
	msg := NewMsgAddPackage(u.ns, path, files)
	msg.MaxDeposit = std.MustParseCoins("1000000000ugnot")
	if err := u.env.vmk.AddPackage(ctx, msg); err != nil {
		u.t.Fatalf("addpkg %s: %v", path, err)
	}
	u.env.vmk.CommitGnoTransactionStore(ctx)
	after := u.env.bankk.GetCoins(ctx, u.ns).AmountOf("ugnot")
	if strings.Contains(path, "/sinopia/") {
		u.t.Logf("ADDPKG %-70s gas=%d deposit=%d (%d B)", path, gm.GasConsumed(), before-after, (before-after)/100)
	}
}

type upRes struct {
	res     string
	gas     int64
	deposit int64
	err     error
}

func (u *upH) call(caller crypto.Address, pkg, fn string, args ...string) upRes {
	gm := store.NewGasMeter(3_000_000_000)
	ctx := u.env.vmk.MakeGnoTransactionStore(u.ctx().WithGasMeter(gm))
	before := u.env.bankk.GetCoins(ctx, caller).AmountOf("ugnot")
	msg := NewMsgCall(caller, nil, pkg, fn, args)
	msg.MaxDeposit = std.MustParseCoins("1000000000ugnot")
	var r upRes
	func() {
		defer func() {
			if x := recover(); x != nil {
				r.err = fmt.Errorf("panic: %v", x)
			}
		}()
		r.res, r.err = u.env.vmk.Call(ctx, msg)
	}()
	r.gas = gm.GasConsumed()
	if r.err == nil {
		u.env.vmk.CommitGnoTransactionStore(ctx)
	}
	after := u.env.bankk.GetCoins(ctx, caller).AmountOf("ugnot")
	r.deposit = before - after
	return r
}

func (u *upH) must(label string, caller crypto.Address, pkg, fn string, args ...string) upRes {
	r := u.call(caller, pkg, fn, args...)
	if r.err != nil {
		u.t.Fatalf("%s: %v", label, r.err)
	}
	u.t.Logf("CALL %-34s gas=%11d deposit=%9d ugnot (%7d B)", label, r.gas, r.deposit, r.deposit/100)
	return r
}

func (u *upH) try(label string, caller crypto.Address, pkg, fn string, args ...string) upRes {
	r := u.call(caller, pkg, fn, args...)
	e := "ok"
	if r.err != nil {
		e = r.err.Error()
		if len(e) > 160 {
			e = e[:160]
		}
	}
	u.t.Logf("TRY  %-34s gas=%11d deposit=%9d ugnot -> %s", label, r.gas, r.deposit, e)
	return r
}

func unq(res string) string {
	// `("1" string)` -> 1
	res = strings.TrimSpace(res)
	i := strings.Index(res, `"`)
	j := strings.LastIndex(res, `"`)
	if i < 0 || j <= i {
		return res
	}
	return res[i+1 : j]
}

func (u *upH) newAccount(seed string) crypto.Address {
	addr := crypto.AddressFromPreimage([]byte(seed))
	u.fund(addr)
	return addr
}

func (u *upH) fund(addr crypto.Address) {
	ctx := u.ctx()
	acc := u.env.acck.NewAccountWithAddress(ctx, addr)
	u.env.acck.SetAccount(ctx, acc)
	u.env.bankk.SetCoins(ctx, addr, std.MustParseCoins("100000000000000ugnot"))
}

func shaHexGo(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func svgRectsGo(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`
	el := `<rect x="12" y="34" width="56" height="78" fill="#a1b2c3"/>`
	return head + strings.Repeat(el, (n-len(head)-6)/len(el)) + `</svg>`
}

func svgPathGo(n int) string {
	head := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#123" d="M0 0`
	tail := `"/></svg>`
	return head + strings.Repeat(" l3 4", (n-len(head)-len(tail))/5) + tail
}

func commitGo(cid, role, secret string) string {
	return shaHexGo([]byte("art|commit|v2|" + upChain + "|" + cid + "|" + role + "|" + secret))
}

func TestUploadSpike(t *testing.T) {
	u := &upH{t: t, env: setupTestEnv(), h: 100, deployed: map[string]bool{}}
	u.ns = crypto.MustAddressFromString(upNS)
	u.fund(u.ns)
	creator := u.newAccount("up-creator")
	buyer := u.newAccount("up-buyer")
	beacon := u.newAccount("up-beacon")

	for _, p := range []string{upCore, upStore, upAdapter, upProbe} {
		u.deploy(p)
	}

	op := unq(u.must("core.ProposeOp minter.add", u.ns, upCore, "ProposeOp", "minter.add", upProbe).res)
	u.must("core.ExecuteOp", u.ns, upCore, "ExecuteOp", op)
	op = unq(u.must("core.ProposeOp beacon", u.ns, upCore, "ProposeOp", "beacon", beacon.String()).res)
	u.must("core.ExecuteOp", u.ns, upCore, "ExecuteOp", op)
	u.must("adapter.Register", buyer, upAdapter, "Register")
	u.must("core.ClaimEngine", u.ns, upCore, "ClaimEngine", upAdapter)

	rng := rand.New(rand.NewSource(7))
	rawN := func(n int) []byte {
		b := make([]byte, n)
		rng.Read(b)
		return b
	}
	stores := map[string]string{}
	newStore := func(label, mime string, body []byte) string {
		id := unq(u.must("NewStore "+label, creator, upStore, "NewStore", mime, strconv.Itoa(len(body)), shaHexGo(body)).res)
		stores[label] = id
		return id
	}

	// --- one-call uploads, []byte argument (keeper-native base64) -------------
	for _, kb := range []int{1, 4, 16, 32, 64, 128, 256, 512, 560} {
		body := rawN(kb * 1024)
		id := newStore(fmt.Sprintf("png%dK", kb), "image/png", body)
		arg := base64.StdEncoding.EncodeToString(body)
		r := u.try(fmt.Sprintf("AppendBytes %dK (arg %d B)", kb, len(arg)), creator, upStore, "AppendBytes", id, "0", arg)
		if r.err == nil {
			t.Logf("  => per KiB: gas %d, deposit %d B", r.gas/int64(kb), r.deposit/100/int64(kb))
		}
	}
	// --- 64 KiB in 4 x 16 KiB chunks (segment rewrite cost) ----------------------
	{
		body := rawN(64 * 1024)
		id := newStore("png64Kx4", "image/png", body)
		for i := 0; i < 4; i++ {
			c := body[i*16384 : (i+1)*16384]
			u.must(fmt.Sprintf("AppendBytes chunk %d/4 16K", i+1), creator, upStore, "AppendBytes", id,
				strconv.Itoa(i*16384), base64.StdEncoding.EncodeToString(c))
		}
		u.must("Seal png64Kx4 (sha only)", creator, upStore, "Seal", id)
	}
	// --- VM base64 decode path and raw text path, 16 KiB ------------------------
	{
		body := rawN(16 * 1024)
		id := newStore("b64-16K", "image/png", body)
		u.try("AppendB64 16K (VM decode)", creator, upStore, "AppendB64", id, "0", base64.StdEncoding.EncodeToString(body))
		svg := svgRectsGo(16 * 1024)
		id = newStore("svg16K", "image/svg+xml", []byte(svg))
		u.must("AppendText svg 16K", creator, upStore, "AppendText", id, "0", svg)
		u.try("Seal svg16K (sha+AssertSVG)", creator, upStore, "Seal", id)
	}
	for _, kb := range []int{8, 24, 32, 48, 63} {
		svg := svgRectsGo(kb * 1024)
		label := fmt.Sprintf("svg%dK", kb)
		id := newStore(label, "image/svg+xml", []byte(svg))
		u.must("AppendText "+label, creator, upStore, "AppendText", id, "0", svg)
		u.try("Seal "+label+" rects", creator, upStore, "Seal", id)
	}
	{
		svg := svgPathGo(40 * 1024)
		id := newStore("path40K", "image/svg+xml", []byte(svg))
		u.must("AppendText path40K", creator, upStore, "AppendText", id, "0", svg)
		u.try("Seal path40K", creator, upStore, "Seal", id)
		svg = svgPathGo(63 * 1024)
		id = newStore("path63K", "image/svg+xml", []byte(svg))
		u.must("AppendText path63K", creator, upStore, "AppendText", id, "0", svg)
		u.try("Seal path63K", creator, upStore, "Seal", id)
	}
	for _, l := range []string{"png64K", "png256K"} {
		u.try("Seal "+l+" (sha only)", creator, upStore, "Seal", stores[l])
	}

	// --- byte-log reads on a tx path (committed state) --------------------------
	pid := stores["png256K"]
	for _, kb := range []int{1, 16, 32, 64, 128, 256} {
		u.try(fmt.Sprintf("ReadRange %dK", kb), buyer, upProbe, "ReadRange", pid, "0", strconv.Itoa(kb*1024))
	}
	u.try("ReadDataURI png64K", buyer, upProbe, "ReadDataURI", stores["png64K"])
	u.try("ReadDataURI png256K", buyer, upProbe, "ReadDataURI", stores["png256K"])

	// --- collections through core ------------------------------------------------
	final := func(label, sid string) string {
		cid := unq(u.must("probe.Create "+label, creator, upProbe, "Create", creator.String(), upAdapter, "store:"+sid, "1").res)
		cs, bs := strings.Repeat("c", 40)+cid, strings.Repeat("b", 40)+cid
		u.must("probe.Launch", creator, upProbe, "Launch", cid, strconv.FormatInt(u.h+10, 10), strconv.FormatInt(u.h+110, 10), commitGo(cid, "creator", cs))
		u.must("core.BeaconCommit", beacon, upCore, "BeaconCommit", cid, commitGo(cid, "beacon", bs))
		u.h += 10
		u.must("probe.Mint", buyer, upProbe, "Mint", cid, buyer.String(), "1")
		u.h++
		u.must("core.RevealCreatorSecret", creator, upCore, "RevealCreatorSecret", cid, cs)
		u.must("core.RevealBeaconSecret", beacon, upCore, "RevealBeaconSecret", cid, bs)
		return cid
	}
	cids := map[string]string{}
	for _, l := range []string{"svg8K", "svg16K", "svg24K", "svg32K", "svg48K", "png64K", "png256K", "path40K"} {
		if !u.sealed(l, stores[l]) {
			t.Logf("skip %s (not sealed)", l)
			continue
		}
		cids[l] = final(l, stores[l])
	}
	// tx-path reads
	for _, l := range []string{"svg8K", "svg16K", "svg24K", "svg32K", "svg48K", "path40K", "png64K"} {
		if cid, ok := cids[l]; ok {
			u.try("probe.URI core.TokenURI "+l, buyer, upProbe, "URI", cid, "1")
		}
	}
	for _, l := range []string{"svg16K", "png64K"} {
		if cid, ok := cids[l]; ok {
			u.try("probe.Traits core.TokenTraits "+l, buyer, upProbe, "Traits", cid, "1")
		}
	}
	for _, l := range []string{"png64K", "png256K"} {
		if cid, ok := cids[l]; ok {
			u.try("probe.AdapterURI "+l, buyer, upProbe, "AdapterURI", cid, "1")
		}
	}

	// --- real qeval ----------------------------------------------------------------
	q := func(label, pkg, expr string) string {
		res, err := u.env.vmk.QueryEval(u.ctx(), pkg, expr)
		if err != nil {
			e := err.Error()
			if len(e) > 200 {
				e = e[:200]
			}
			t.Logf("QEVAL %-40s ERR %s", label, e)
			return ""
		}
		t.Logf("QEVAL %-40s ok, %d B", label, len(res))
		return res
	}
	if cid, ok := cids["svg16K"]; ok {
		res := q("core.TokenURI svg16K", upCore, fmt.Sprintf(`TokenURI(%q, "1")`, cid))
		want := base64.StdEncoding.EncodeToString([]byte(svgRectsGo(16 * 1024)))
		t.Logf("  qeval svg16K byte-identical: %v", strings.Contains(res, want))
		res = q("core.TokenTraits svg16K", upCore, fmt.Sprintf(`TokenTraits(%q, "1")`, cid))
		t.Logf("  traits: %.120s", res)
		q("core.TokenMetadata svg16K", upCore, fmt.Sprintf(`TokenMetadata(%q, "1")`, cid))
		q("adapter.TokenURI svg16K", upAdapter, fmt.Sprintf(`TokenURI(%q, "1")`, cid))
		q("core.RenderWith '' (card)", upCore, fmt.Sprintf(`RenderWith(%q, "", "ab")`, upAdapter))
		q("core.RenderWith store: (expect ERR)", upCore, fmt.Sprintf(`RenderWith(%q, "store:%s", "ab")`, upAdapter, stores["svg16K"]))
	}
	for _, l := range []string{"svg8K", "svg24K", "svg32K", "svg48K", "path40K"} {
		if cid, ok := cids[l]; ok {
			q("core.TokenURI "+l, upCore, fmt.Sprintf(`TokenURI(%q, "1")`, cid))
		}
	}
	for _, l := range []string{"png64K", "png256K"} {
		if cid, ok := cids[l]; ok {
			q("core.TokenURI "+l+" (certificate)", upCore, fmt.Sprintf(`TokenURI(%q, "1")`, cid))
			res := q("adapter.TokenURI "+l+" (data URI)", upAdapter, fmt.Sprintf(`TokenURI(%q, "1")`, cid))
			t.Logf("  %s data:image/png prefix: %v", l, strings.Contains(res, "data:image/png;base64,"))
		}
	}
	q("store.DataURI png256K", upStore, fmt.Sprintf(`DataURI(%q)`, stores["png256K"]))
	q("store.Range png256K 256K", upStore, fmt.Sprintf(`Range(%q, 0, 262144)`, stores["png256K"]))
}

func (u *upH) sealed(label, id string) bool {
	res, err := u.env.vmk.QueryEval(u.ctx(), upStore, fmt.Sprintf(`Sealed(%q)`, id))
	return err == nil && strings.Contains(res, "true")
}
