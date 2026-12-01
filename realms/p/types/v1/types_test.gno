package types

import (
	"testing"

	"gno.land/p/nt/uassert/v0"
)

func dutch() Phase {
	return Phase{
		Kind: PhasePublic, StartHeight: 100, EndHeight: 1000,
		StartPrice: 3000, FloorPrice: 1000, StepBlocks: 10, StepAmount: 500,
	}
}

func TestPriceAtDutchCurve(t *testing.T) {
	p := dutch()
	cases := []struct{ h, want int64 }{
		{50, 3000},   // before start: start price
		{100, 3000},  // first block
		{109, 3000},  // still step 0
		{110, 2500},  // step 1
		{129, 2000},  // step 2
		{139, 1500},  // step 3
		{140, 1000},  // step 4 reaches the floor
		{999, 1000},  // stays on the floor
		{1 << 62, 1000},
	}
	for _, c := range cases {
		uassert.Equal(t, c.want, p.PriceAt(c.h))
	}
}

// A step that does not divide (start-floor) still lands exactly on floor.
func TestPriceAtUnevenStep(t *testing.T) {
	p := Phase{Kind: PhasePublic, StartHeight: 1, EndHeight: 99, StartPrice: 1000, FloorPrice: 300, StepBlocks: 1, StepAmount: 400}
	uassert.Equal(t, int64(600), p.PriceAt(2))
	uassert.Equal(t, int64(300), p.PriceAt(3))
}

func TestPriceAtFixed(t *testing.T) {
	p := Phase{Kind: PhasePublic, StartHeight: 1, EndHeight: 9, StartPrice: 7, FloorPrice: 7}
	uassert.NoError(t, p.Validate())
	uassert.Equal(t, int64(7), p.PriceAt(5))
}

func TestPhaseValidate(t *testing.T) {
	uassert.NoError(t, dutch().Validate())

	bad := []func(p *Phase){
		func(p *Phase) { p.Kind = "vip" },
		func(p *Phase) { p.Set = "users" },              // public with a set
		func(p *Phase) { p.Kind = PhaseAllow },          // allow without a set
		func(p *Phase) { p.EndHeight = p.StartHeight - 1 },
		func(p *Phase) { p.StartHeight = 0 },
		func(p *Phase) { p.FloorPrice = p.StartPrice + 1 },
		func(p *Phase) { p.FloorPrice = -1 },
		func(p *Phase) { p.StartPrice = MaxUnitPrice + 1 },
		func(p *Phase) { p.StepBlocks = 0 },
		func(p *Phase) { p.StepAmount = 0 },
		func(p *Phase) { p.WalletCap = -1 },
		func(p *Phase) { p.FloorPrice = p.StartPrice }, // fixed price with steps left
	}
	for i, mutate := range bad {
		p := dutch()
		mutate(&p)
		uassert.Error(t, p.Validate(), "case "+string(rune('a'+i)))
	}
}

func TestCovers(t *testing.T) {
	p := dutch()
	uassert.False(t, p.Covers(99))
	uassert.True(t, p.Covers(100))
	uassert.True(t, p.Covers(1000))
	uassert.False(t, p.Covers(1001))
}

func TestStateString(t *testing.T) {
	uassert.Equal(t, "final", StateFinal.String())
	uassert.Equal(t, "draft", StateDraft.String())
}
