// PKGPATH: gno.land/r/test/reservedfp

// The in-source reserved fingerprints (config.gno, ENG-M1 rule 1, I-14)
// against the real art packages: each table entry must equal
// sha256(Render(SampleInput())) of the published art, a squatter wrapping
// that art is refused from the first block, and the platform author
// registers it. The v2 and new engines (2026-11-11) are checked the same
// way against their own art packages. The upload card's entry must equal the adapter's
// CardFingerprint (sha256 of its v2 card, checked in the adapter's own
// TestCardFingerprint).
package reservedfp

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"

	"gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engine/v2"

	cantiere "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v1"
	genesis "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/genesis/v1"
	giornate "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v1"
	kilim "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v1"
	rubrica "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v1"
	strata "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v1"
	cantierev2 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cantiere/v2"
	cinar "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/cinar/v1"
	ebru "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/ebru/v1"
	giornatev2 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/giornate/v2"
	katman "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/katman/v1"
	kilimv2 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/kilim/v2"
	pafta "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/pafta/v1"
	rubricav2 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/rubrica/v2"
	sima "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/sima/v1"
	stratav2 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/art/strata/v2"

	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/core"
	"gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/engines/upload"
)

var (
	platform = address("g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06") // config.gno platformAuthor (Onyx source)
	squatter = testutils.TestAddress("squatter")
)

func sha(s string) string {
	sum := sha256.Sum256([]byte(s))
	return hex.EncodeToString(sum[:])
}

// genesisV2 wraps the genesis art as an engine/v2 adapter naming author.
type genesisV2 struct{ author address }

func (g genesisV2) Manifest() engine.Manifest {
	m := genesis.Manifest()
	m.Author = g.author
	m.FeeBps = 0
	return m
}
func (genesisV2) ValidateParams(p string) error            { return genesis.ValidateParams(p) }
func (genesisV2) TraitTypes(p string) []string             { return genesis.Manifest().TraitTypes }
func (genesisV2) CheckLaunch(cid, p string, n int64) error { return nil }
func (genesisV2) Media(in engine.Input) engine.Media       { return engine.Media{} }
func (genesisV2) Render(in engine.Input) string            { return genesis.Render(in) }
func (genesisV2) Traits(in engine.Input) []engine.Trait    { return genesis.Traits(in) }

func main(cur realm) {
	in := engine.SampleInput()
	arts := []struct {
		name string
		fp   string
	}{
		{"genesis", sha(genesis.Render(in))},
		{"kilim", sha(kilim.Render(in))},
		{"strata", sha(strata.Render(in))},
		{"rubrica", sha(rubrica.Render(in))},
		{"cantiere", sha(cantiere.Render(in))},
		{"giornate", sha(giornate.Render(in))},
		{"upload", upload.CardFingerprint},
		{"kilimv2", sha(kilimv2.Render(in))},
		{"stratav2", sha(stratav2.Render(in))},
		{"rubricav2", sha(rubricav2.Render(in))},
		{"cantierev2", sha(cantierev2.Render(in))},
		{"giornatev2", sha(giornatev2.Render(in))},
		{"sima", sha(sima.Render(in))},
		{"cinar", sha(cinar.Render(in))},
		{"katman", sha(katman.Render(in))},
		{"pafta", sha(pafta.Render(in))},
		{"ebru", sha(ebru.Render(in))},
	}
	table := core.ReservedFingerprints()
	println("table rows:", strings.Count(table, `"name":`), "checked:", len(arts))
	for _, a := range arts {
		println(a.name, "reserved:", core.ReservedAuthor(a.fp) == platform,
			strings.Contains(table, `"name":"`+a.name+`","fingerprint":"`+a.fp+`"`))
	}

	// a squatter wrapping genesis is refused, whatever author it names
	testing.SetOriginCaller(squatter)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/squat/genesis"))
	r := revive(func() { core.RegisterEngine(cross(cur), genesisV2{author: squatter}, "") })
	println("squat refused:", r != nil)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/squat/genesis2"))
	r = revive(func() { core.RegisterEngine(cross(cur), genesisV2{author: platform}, "") })
	println("squat naming our author refused:", r != nil)

	// the platform author registers it
	testing.SetOriginCaller(platform)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/reservedfp"))
	id := core.RegisterEngine(cross(cur), genesisV2{author: platform}, "")
	println("registered:", id, core.VerifyEngine(id), strings.Contains(core.Engine(id), `"reservation":"source"`))
}

// Output:
// table rows: 17 checked: 17
// genesis reserved: true true
// kilim reserved: true true
// strata reserved: true true
// rubrica reserved: true true
// cantiere reserved: true true
// giornate reserved: true true
// upload reserved: true true
// kilimv2 reserved: true true
// stratav2 reserved: true true
// rubricav2 reserved: true true
// cantierev2 reserved: true true
// giornatev2 reserved: true true
// sima reserved: true true
// cinar reserved: true true
// katman reserved: true true
// pafta reserved: true true
// ebru reserved: true true
// squat refused: true
// squat naming our author refused: true
// registered: gno.land/r/test/reservedfp true true
