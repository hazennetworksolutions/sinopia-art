// Package adapter is the WP0 stand-in for engines/upload
// (docs/uploaded-collections.md §5.3). Spike only: never deployed.
//
// It proves the read path core.TokenURI/TokenTraits -> adapter.Render/Traits
// -> core.Info + core.Provenance (re-entrant reads of core) -> store (a third
// realm) under interrealm v2 rules, in a tx and in qeval.
package adapter

import (
	"chain/runtime/unsafe"
	"errors"
	"strings"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/spike/upload/store"
)

var author = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06")

func Author() address { return author }

const card = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#222"/><text x="8" y="36" fill="#eee">upload</text></svg>`

type impl struct{}

func (impl) Manifest() engine.Manifest {
	return engine.Manifest{
		Name: "Spike Upload", Version: "0.0.1", License: "spike", Author: author,
		TraitTypes: []string{"Artwork", "Storage", "Salt"}, MaxSVGBytes: engine.MaxSVGBytes,
		Kind: engine.KindSVG,
	}
}

// engine/v2 methods (sinopia4 core; WP-Z port of this WP0 spike): static
// trait list, no launch gate, no media (Render is the art).
func (impl) TraitTypes(p string) []string             { return []string{"Artwork", "Storage", "Salt"} }
func (impl) CheckLaunch(cid, p string, n int64) error { return nil }
func (impl) Media(in engine.Input) engine.Media       { return engine.Media{} }

// ValidateParams: "" (registration) or "store:<id>" of a sealed store owned
// by the transaction's signer (design §5.3, art-theft guard T1).
func (impl) ValidateParams(p string) error {
	if p == "" {
		return nil
	}
	id, ok := storeID(p)
	if !ok {
		return errors.New("params must be store:<id>")
	}
	if !store.Sealed(id) {
		return errors.New("store not sealed")
	}
	if store.Owner(id) != unsafe.OriginCaller() {
		return errors.New("store owner is not the signer")
	}
	return nil
}

func storeID(p string) (string, bool) {
	if !strings.HasPrefix(p, "store:") || len(p) == len("store:") {
		return "", false
	}
	return p[len("store:"):], true
}

// resolve is the shared consistency check: only core's real call for a Final
// collection yields art (design §7 "Snipe resistance").
func resolve(in engine.Input) (id, salt string, ok bool) {
	if in.Params == "" || in.CollectionID == "0" {
		return "", "", false
	}
	info := core.Info(in.CollectionID) // re-entrant read of core
	if info.State.String() != "final" || info.Params != in.Params {
		return "", "", false
	}
	salt = saltOf(core.Provenance(in.CollectionID)) // second re-entrant read
	if salt == "" || in.Seed != safe.Seed(in.CollectionID, in.TokenID, salt) {
		return "", "", false
	}
	id, ok = storeID(in.Params)
	return id, salt, ok
}

func saltOf(prov string) string {
	const pat = `"salt":"`
	i := strings.Index(prov, pat)
	if i < 0 || len(prov) < i+len(pat)+64 {
		return ""
	}
	return prov[i+len(pat) : i+len(pat)+64]
}

func (impl) Render(in engine.Input) string {
	id, _, ok := resolve(in)
	if !ok {
		return card
	}
	if store.Mime(id) == "image/svg+xml" {
		return store.Bytes(id) // third realm read
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><desc>certificate ` +
		safe.XMLEscape(store.Mime(id)) + `</desc></svg>`
}

func (impl) Traits(in engine.Input) []engine.Trait {
	id, salt, ok := resolve(in)
	if !ok {
		return []engine.Trait{{Type: "Artwork", Value: "none"}}
	}
	return []engine.Trait{
		{Type: "Artwork", Value: "store " + id},
		{Type: "Storage", Value: "On-chain " + store.Mime(id)},
		{Type: "Salt", Value: salt[:16]},
	}
}

func Register(cur realm) string { return core.RegisterEngine(cross(cur), impl{}, "") }

// TokenURI is the adapter's own read surface: the stored file as a data URI
// after Final, core's answer before.
func TokenURI(cid, tid string) string {
	if _, err := core.OwnerOf(cid, tid); err != nil {
		panic(err)
	}
	info := core.Info(cid)
	id, ok := storeID(info.Params)
	if !ok || info.State.String() != "final" {
		uri, _ := core.TokenURI(cid, tid)
		return uri
	}
	return store.DataURI(id)
}
