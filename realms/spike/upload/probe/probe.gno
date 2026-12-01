// Package probe is the WP0 minter and tx-path probe for the upload spike.
// Spike only: never deployed. Core's admin approves it as a minter
// ("minter.add") in the keeper harness and in filetests.
package probe

import (
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/adapter"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/store"
)

func Create(cur realm, creator address, engineID, params string, supply int64) string {
	return core.CreateCollection(cross(cur), creator, types.CollectionSpec{
		Name: "Upload Spike", Symbol: "UPS", EngineID: engineID, Params: params, MaxSupply: supply,
		PrimaryPayees: creator.String() + ":10000", RoyaltyPayees: creator.String() + ":10000",
	})
}

func Launch(cur realm, cid string, start, end int64, creatorCommit string) {
	core.Launch(cross(cur), cid, types.LaunchSpec{
		StartHeight: start, EndHeight: end, RevealWindow: core.RevealWindowMin,
		CreatorCommit: creatorCommit, UseBeacon: true,
	})
}

func Mint(cur realm, cid string, to address, n int64) {
	core.MintTo(cross(cur), cid, to, n)
}

// URI runs core.TokenURI (core -> adapter -> core + store) on a tx path and
// returns its length, so a MsgCall measures the read's gas.
func URI(cur realm, cid, tid string) int {
	uri, err := core.TokenURI(cid, tid)
	if err != nil {
		panic(err)
	}
	return len(uri)
}

func Traits(cur realm, cid, tid string) string { return core.TokenTraits(cid, tid) }

func AdapterURI(cur realm, cid, tid string) int { return len(adapter.TokenURI(cid, tid)) }

// ReadRange / ReadAll measure byte-log reads of the store on a tx path.
func ReadRange(cur realm, id string, off, n int64) int { return len(store.Range(id, off, n)) }

func ReadAll(cur realm, id string) int { return len(store.Bytes(id)) }

func ReadDataURI(cur realm, id string) int { return len(store.DataURI(id)) }
