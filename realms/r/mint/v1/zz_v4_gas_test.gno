package mint

// Whole-call test-VM gas of the minter's hot calls (mainnet plan §2.5:
// mint.Create <= 33M, AddPhase <= 12M, Launch <= 19M, Mint 1/2 ±5 %,
// Mint 10 measured). Read "--- GAS:" of each TestGasD_NN from
// `gno test -v -run TestGasD`; the call's cost is the test minus
// TestGasD_01_Empty (TestGasD_01b_EmptySkip for the Mint tests, which move
// the height first: the test context resets between tests). On chain add
// the ≈ 20M cold-load offset (hypothesis, WP0) — §2.5's "today" column is
// on-chain gas used. Paid sale (1000
// ugnot/token, protocol + engine fee + one payee + refund), no beacon (core
// in these tests has none; the beacon path adds no per-mint work in MintTo).
// Runs before zz_v4_mint_test (file order), after the bootstrap.

import (
	"chain"
	"chain/runtime"
	"testing"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

var gd struct {
	cid, open, phased string
	h                 int64
}

func TestGasD_00_Setup(cur realm, t *testing.T) {
	setup(cur)
	gd.phased = create(cur, 100)
	gd.h = runtime.ChainHeight()
	testing.SetRealm(testing.NewUserRealm(creator))
	AddPhase(cross(cur), gd.phased, "public", "", gd.h+5, gd.h+400, 1000, 1000, 0, 0, 0)
	gd.open = create(cur, 100)
	testing.SetRealm(testing.NewUserRealm(creator))
	AddPhase(cross(cur), gd.open, "public", "", gd.h+5, gd.h+400, 1000, 1000, 0, 0, 0)
	testing.SetOriginSend(chain.Coins{})
}

func TestGasD_01_Empty(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
}

func TestGasD_01b_EmptySkip(cur realm, t *testing.T) {
	skip(5)
	attachCoins(1000)
	testing.SetRealm(testing.NewUserRealm(alice))
}

// mint.Create with the create fee attached (fee to the treasury + refund).
func TestGasD_02_Create(cur realm, t *testing.T) {
	attachCoins(createFee + 1)
	testing.SetRealm(testing.NewUserRealm(creator))
	gd.cid = Create(cross(cur), "Gas Test", "GAS", "a collection for gas", genesisPath, "", 100, 500, "", "", "")
}

func TestGasD_03_AddPhase(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	AddPhase(cross(cur), gd.cid, "public", "", gd.h+5, gd.h+400, 1000, 1000, 0, 0, 0)
}

func TestGasD_04_Launch(cur realm, t *testing.T) {
	commit := safe.Commit(runtime.ChainID(), gd.phased, "creator", secretFor(gd.phased))
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	Launch(cross(cur), gd.phased, commit, 1017, false, "", "")
}

func TestGasD_05_LaunchOpen(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(creator))
	Launch(cross(cur), gd.open, "", 0, false, "", types.ModeOpen)
}

func TestGasD_06_Mint1(cur realm, t *testing.T) {
	skip(5)
	attachCoins(1000)
	testing.SetRealm(testing.NewUserRealm(alice))
	Mint(cross(cur), gd.phased, 1, 1000, "")
}

func TestGasD_07_Mint2(cur realm, t *testing.T) {
	skip(5)
	attachCoins(2000)
	testing.SetRealm(testing.NewUserRealm(bob))
	Mint(cross(cur), gd.phased, 2, 1000, "")
}

func TestGasD_08_Mint10(cur realm, t *testing.T) {
	skip(5)
	attachCoins(10_000)
	testing.SetRealm(testing.NewUserRealm(carol))
	Mint(cross(cur), gd.phased, 10, 1000, "")
}

func TestGasD_09_Mint10Open(cur realm, t *testing.T) {
	skip(5)
	attachCoins(10_000)
	testing.SetRealm(testing.NewUserRealm(carol))
	Mint(cross(cur), gd.open, 10, 1000, "")
}

func TestGasD_10_Mint10Again(cur realm, t *testing.T) {
	skip(5)
	attachCoins(10_007) // + refund
	testing.SetRealm(testing.NewUserRealm(alice))
	Mint(cross(cur), gd.phased, 10, 1000, "")
	testing.SetOriginSend(chain.Coins{})
}
