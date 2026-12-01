package core

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Per-call test-VM gas for the mainnet plan §2.5 budgets. Read "--- GAS:"
// of each TestGasV4_NN from `gno test -v`; the marginal cost is the test
// minus TestGasV4_01_Empty. TestGasV4_00_Setup builds every fixture first.
// On chain add the ~20M cold-load offset (hypothesis, WP0). Budgets (core
// part only): Launch <= 19M, ReserveFingerprint <= 15M, Create <= 33M
// (I-19: within +10 % of the pre-policy 7.35M)
// (incl. mint/v1), TokenURI 256 KiB PNG <= 1.3B, TokenMetadata 256 KiB
// <= 1.4B.

var gv4 struct {
	draft, draft2, png256, svg string
	reserveCommit, licensed    string
	sink                       int
}

func TestGasV4_00_Setup(cur realm, t *testing.T) {
	mediaSetup(cur)
	gv4.draft = newCollection(cur, 10)
	gv4.png256 = finalMedia(cur, "png256", 1)
	gv4.svg = finalCollection(cur, 1)
	gv4.reserveCommit = ReservationCommit(runtime.ChainID(), tagFP("gas"), tCarol, strings.Repeat("g", 32))
	// I-19: a licensed engine, tCreator holds a licence with a fee of its own
	gv4.licensed = polEngine(cur, "gas-licensed", PolicyLicensed)
	asAuthor(cur)
	GrantLicence(cross(cur), gv4.licensed, tCreator, 10, 200)
}

func TestGasV4_01_Empty(cur realm, t *testing.T) {}

func TestGasV4_02_CreateCollection(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	gv4.draft2 = CreateCollection(cross(cur), tCreator, spec(10, 500))
}

func TestGasV4_03_CreateMediaTraits(cur realm, t *testing.T) {
	s := spec(10, 500)
	s.EngineID, s.Params = tMediaEngine, "png"
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	CreateCollection(cross(cur), tCreator, s)
}

func TestGasV4_04_Launch(cur realm, t *testing.T) {
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), gv4.draft, types.LaunchSpec{
		StartHeight: h + 10, EndHeight: h + 110, RevealWindow: RevealWindowMin,
		CreatorCommit: commitFor(gv4.draft, roleCreator, secretFor(gv4.draft)), UseBeacon: true,
	})
}

func TestGasV4_05_LaunchOpen(cur realm, t *testing.T) {
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), gv4.draft2, types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 110, Mode: types.ModeOpen})
}

func TestGasV4_06_ReserveFingerprint(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(tCarol))
	ReserveFingerprint(cross(cur), gv4.reserveCommit)
}

func TestGasV4_07_MintTo10(cur realm, t *testing.T) {
	beaconCommit(cur, gv4.draft)
	skip(10)
	mintTo(cur, gv4.draft, tAlice, 10)
}

func TestGasV4_08_TokenURI_SVG(cur realm, t *testing.T) {
	uri, _ := TokenURI(gv4.svg, "1")
	gv4.sink += len(uri)
}

func TestGasV4_09_TokenURI_PNG256(cur realm, t *testing.T) {
	uri, _ := TokenURI(gv4.png256, "1")
	gv4.sink += len(uri)
}

func TestGasV4_10_TokenMetadata_PNG256(cur realm, t *testing.T) {
	gv4.sink += len(TokenMetadata(gv4.png256, "1"))
}

func TestGasV4_11_TokenMediaInfo_PNG256(cur realm, t *testing.T) {
	gv4.sink += len(TokenMediaInfo(gv4.png256, "1"))
}

func TestGasV4_12_RegisterEngine(cur realm, t *testing.T) {
	register(cur, "gno.land/r/test/gasengine", tAuthor, tagEngine{tag: "gas-register", author: tAuthor}, "")
}

// I-19 worst path: licence lookup + count, params hash + index entry.
func TestGasV4_13_CreateLicensedParams(cur realm, t *testing.T) {
	s := spec(10, 500)
	s.EngineID, s.Params = gv4.licensed, "gas=1"
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	CreateCollection(cross(cur), tCreator, s)
}

func TestGasV4_14_GrantLicence(cur realm, t *testing.T) {
	asAuthor(cur)
	GrantLicence(cross(cur), gv4.licensed, tAlice, 10, LicenceFeeDefault)
}

func TestGasV4_15_SetEnginePolicy(cur realm, t *testing.T) {
	asAuthor(cur)
	SetEnginePolicy(cross(cur), gv4.licensed, PolicyOpen)
}
