package market

// Whole-call test-VM gas of the market's hot calls (mainnet plan §2.5:
// core.Approve, market.List, market.Buy, CancelStale within ±5 % of
// sinopia3). Read "--- GAS:" of each TestGasM_NN from
// `gno test -v -run TestGasM`; the call's cost is the test minus
// TestGasM_01_Empty. The same file against the sinopia3 sources (v1 API)
// gives the baseline (docs/mainnet/wp-d-notes.md). Sorts before
// zz_invariants_test (no beacon configured yet).

import (
	"chain"
	"testing"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

var gm struct{ cid string }

func TestGasM_00_Setup(cur realm, t *testing.T) {
	gm.cid = finalDrop(cur, 10)
	listed(cur, gm.cid, "9", 50_000) // a live listing in the collection
	testing.SetOriginSend(chain.Coins{})
}

func TestGasM_01_Empty(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
}

func TestGasM_02_Approve(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.Approve(cross(cur), gm.cid, marketAddr, "1")
}

func TestGasM_03_List(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	List(cross(cur), gm.cid, "1", 10_000)
}

func TestGasM_04_UpdatePrice(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	UpdatePrice(cross(cur), gm.cid, "1", 12_000)
}

func TestGasM_05_Buy(cur realm, t *testing.T) {
	attachCoins(12_000 + tokenDeposit + 5)
	testing.SetRealm(testing.NewUserRealm(bob))
	Buy(cross(cur), gm.cid, "1", 12_000)
}

func TestGasM_06_SetApprovalForAll(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), gm.cid, marketAddr, true)
}

func TestGasM_07_ListViaAll(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	List(cross(cur), gm.cid, "2", 20_000)
}

func TestGasM_08_Cancel(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	Cancel(cross(cur), gm.cid, "2")
}

func TestGasM_09_TransferFrom(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.TransferFrom(cross(cur), gm.cid, alice, carol, "9") // makes listing 9 stale
}

func TestGasM_10_CancelStale(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(bob))
	CancelStale(cross(cur), gm.cid, "9")
}

func TestGasM_11_Teardown(cur realm, t *testing.T) {
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(alice))
	core.SetApprovalForAll(cross(cur), gm.cid, marketAddr, false)
}
