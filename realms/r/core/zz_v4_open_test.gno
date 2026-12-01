package core

import (
	"chain/runtime"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/types/v2"
)

// Open seed mode (mainnet plan §2.4, decision §6-6, I-17).

func openSpec(start, end int64) types.LaunchSpec {
	return types.LaunchSpec{StartHeight: start, EndHeight: end, Mode: types.ModeOpen}
}

func openLaunch(cur realm, cid string) {
	h := runtime.ChainHeight()
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	Launch(cross(cur), cid, openSpec(h+10, h+110))
}

func TestOpenLaunchRules(cur realm, t *testing.T) {
	setup(cur)
	uassert.True(t, beaconAvailable()) // open mode is allowed even with a beacon (it is labelled, SA-M2 n/a)
	cid := newCollection(cur, 5)
	h := runtime.ChainHeight()
	bad := []struct {
		msg string
		l   types.LaunchSpec
	}{
		{"no creatorCommit", types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 20, Mode: types.ModeOpen,
			CreatorCommit: commitFor(cid, roleCreator, secretFor(cid))}},
		{"no creatorCommit", types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 20, Mode: types.ModeOpen, UseBeacon: true}},
		{"no creatorCommit", types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 20, Mode: types.ModeOpen, BeaconSource: "committed"}},
		{"revealWindow 0", types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 20, Mode: types.ModeOpen, RevealWindow: RevealWindowMin}},
		{"mode must be", types.LaunchSpec{StartHeight: h + 10, EndHeight: h + 20, Mode: "Open"}},
		{"startHeight", types.LaunchSpec{StartHeight: h, EndHeight: h + 20, Mode: types.ModeOpen}},
	}
	for _, b := range bad {
		testing.SetRealm(testing.NewCodeRealm(tMinter))
		uassert.AbortsContains(t, cur, b.msg, func() { Launch(cross(cur), cid, b.l) })
		uassert.Equal(t, "draft", Info(cid).State.String(), b.msg)
	}
	openLaunch(cur, cid)
	info := Info(cid)
	uassert.Equal(t, types.ModeOpen, info.Mode)
	uassert.True(t, strings.Contains(Collection(cid), `"mode":"open"`))
	uassert.True(t, strings.Contains(Provenance(cid), `"mode":"open"`))

	// no reserve, no beacon, no secrets
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	uassert.AbortsContains(t, cur, "no creator reserve", func() { ReserveTo(cross(cur), cid, tCreator, 1) })
	testing.SetRealm(testing.NewUserRealm(tBeacon))
	uassert.AbortsContains(t, cur, "not waiting for a beacon", func() {
		BeaconCommit(cross(cur), cid, commitFor(cid, roleBeacon, beaconSecretFor(cid)))
	})
	skip(10)
	// minting opens without any beacon commitment
	mintTo(cur, cid, tAlice, 2)
	testing.SetRealm(testing.NewUserRealm(tCreator))
	uassert.AbortsContains(t, cur, "no secrets", func() { RevealCreatorSecret(cross(cur), cid, secretFor(cid)) })
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "only a closed collection", func() { Finalize(cross(cur), cid) })
	// I-9 exact while locked
	uassert.Equal(t, int64(2), MintedBy(cid, tAlice))
	uassert.Equal(t, "", TokenSeed(cid, "1"))
	uassert.Equal(t, "", Salt(cid))

	skip(101)
	testing.SetRealm(testing.NewUserRealm(tBob)) // anyone, right after close
	Finalize(cross(cur), cid)
	info = Info(cid)
	uassert.Equal(t, "final", info.State.String())
	uassert.Equal(t, BadgeOpen, info.Badge)
	uassert.False(t, FairLaunch(cid))
	uassert.True(t, VerifyProvenance(cid))
	salt := safe.Sha256Hex("art|open|v1|" + runtime.ChainID() + "|" + cid)
	uassert.Equal(t, salt, Salt(cid))
	uassert.Equal(t, safe.Seed(cid, "2", salt), TokenSeed(cid, "2"))
	uassert.True(t, strings.Contains(Collection(cid), `"badge":"open","fair":false,"salt":"`+salt+`"`))
	// transfers are open after Final
	testing.SetRealm(testing.NewUserRealm(tAlice))
	TransferFrom(cross(cur), cid, tAlice, tBob, "1")
	owner, _ := OwnerOf(cid, "1")
	uassert.Equal(t, tBob, owner)
}

func TestOpenSoldOutFinalizesAtOnce(cur realm, t *testing.T) {
	cid := newCollection(cur, 3)
	openLaunch(cur, cid)
	skip(10)
	mintTo(cur, cid, tAlice, 3) // sells out: Closed now
	testing.SetRealm(testing.NewUserRealm(tCarol))
	Finalize(cross(cur), cid)
	uassert.Equal(t, BadgeOpen, Info(cid).Badge)
	uri, _ := TokenURI(cid, "3")
	uassert.True(t, strings.HasPrefix(uri, "data:image/svg+xml;base64,"))
}

func TestOpenZeroMintStaysAbortable(cur realm, t *testing.T) {
	cid := newCollection(cur, 3)
	openLaunch(cur, cid)
	skip(111)
	testing.SetRealm(testing.NewUserRealm(tBob))
	uassert.AbortsContains(t, cur, "nothing was minted", func() { Finalize(cross(cur), cid) })
	testing.SetRealm(testing.NewCodeRealm(tMinter))
	AbortLaunch(cross(cur), cid)
	uassert.Equal(t, "draft", Info(cid).State.String())
	uassert.Equal(t, "", Info(cid).Mode)
	// relaunch as a fair (reveal) collection
	launch(cur, cid, true)
	uassert.True(t, strings.Contains(Collection(cid), `"mode":"reveal"`))
}
