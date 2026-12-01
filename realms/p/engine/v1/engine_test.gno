package engine

import (
	"errors"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

type fake struct {
	living bool
	broken string // which rule to break
}

func (f fake) Manifest() Manifest {
	return Manifest{
		Name: "Fake", Version: "1", Author: testutils.TestAddress("author"),
		TraitTypes: []string{"Color"}, Living: f.living, MaxSVGBytes: 1000,
	}
}

func (f fake) ValidateParams(p string) error {
	if f.broken == "params" {
		return errors.New("no defaults")
	}
	return nil
}

func (f fake) Traits(in Input) []Trait {
	if f.broken == "traits" {
		return []Trait{{"Shape", "x"}}
	}
	return []Trait{{"Color", in.Seed[:6]}}
}

func (f fake) Render(in Input) string {
	switch f.broken {
	case "script":
		return "<svg><script/></svg>"
	case "living":
		return "<svg>" + in.Seed + itoa(in.Moves) + "</svg>"
	}
	return "<svg>" + in.Seed + "</svg>"
}

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}

func TestConformance(t *testing.T) {
	uassert.NoError(t, Conformance(fake{}, 5))
	uassert.NoError(t, Conformance(fake{living: true, broken: "living"}, 5))

	for _, broken := range []string{"params", "traits", "script", "living"} {
		uassert.Error(t, Conformance(fake{broken: broken}, 3), broken)
	}
}

func TestValidateManifest(t *testing.T) {
	m := fake{}.Manifest()
	uassert.NoError(t, ValidateManifest(m))

	bad := m
	bad.Name = "a\nb"
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.Author = ""
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.MaxSVGBytes = MaxSVGBytes + 1
	uassert.Error(t, ValidateManifest(bad))

	bad = m
	bad.TraitTypes = []string{"A", "A"}
	uassert.Error(t, ValidateManifest(bad))

	// engine-author fee: 0..MaxFeeBps
	ok := m
	ok.FeeBps = MaxFeeBps
	uassert.NoError(t, ValidateManifest(ok))
	bad = m
	bad.FeeBps = MaxFeeBps + 1
	uassert.Error(t, ValidateManifest(bad))
	bad.FeeBps = -1
	uassert.Error(t, ValidateManifest(bad))
}

func TestValidateTraits(t *testing.T) {
	m := fake{}.Manifest()
	uassert.NoError(t, ValidateTraits(m, []Trait{{"Color", "red"}}))
	uassert.Error(t, ValidateTraits(m, []Trait{{"Color", "red"}, {"Color", "blue"}}))
	uassert.Error(t, ValidateTraits(m, []Trait{{"Color", "red\tfake"}}))
}

func TestSampleInputIsFixed(t *testing.T) {
	uassert.Equal(t, SampleInput().Seed, SampleInput().Seed)
	uassert.Equal(t, 64, len(SampleInput().Seed))
	uassert.NotEqual(t, SampleSeed(0), SampleSeed(1))
}
