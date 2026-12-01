// Package starter is the adapter realm of the template engine (guide:
// docs/engines/write-an-engine.md). Core knows an engine only as this
// realm's package path plus the impl value below.
//
// Keep the adapter stateless and without an admin: what it renders is fixed
// by the p/ package it imports, which can never change. Never deploy it as
// a private or re-deployable realm (a swappable adapter could swap the art;
// the site marks such engines "mutable").
package starter

import (
	art "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/starter/v1"
	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
)

// Author is the key that registers, claims and may deprecate this engine.
func Author() address { return author }

// impl is zero-size and declared here, so core runs it with this realm's
// authority, never core's.
type impl struct{}

func (impl) Manifest() engine.Manifest {
	m := art.Manifest()
	m.Author = author
	m.FeeBps = AuthorFeeBps
	return m
}

func (impl) ValidateParams(params string) error { return art.ValidateParams(params) }

// TraitTypes: a static engine, every collection uses the manifest's list.
func (impl) TraitTypes(params string) []string { return art.Manifest().TraitTypes }

// CheckLaunch: a generative engine has no launch precondition.
func (impl) CheckLaunch(cid, params string, maxSupply int64) error { return nil }

func (impl) Traits(in engine.Input) []engine.Trait { return art.Traits(in) }

func (impl) Render(in engine.Input) string { return art.Render(in) }

// Media: an SVG engine; Render is the art.
func (impl) Media(in engine.Input) engine.Media { return engine.Media{} }

// Register is an explicit call (never init): sign it with the author key.
// salt is "" or the salt of an earlier core.ReserveFingerprint commitment,
// which protects your art from being registered first by someone who saw
// your package before you called this.
func Register(cur realm, salt string) string {
	return core.RegisterEngine(cross(cur), impl{}, salt)
}
