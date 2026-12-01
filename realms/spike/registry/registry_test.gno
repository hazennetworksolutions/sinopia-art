package registry

import (
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

// testEngine is declared in this package, so in these unit tests it runs
// with registry authority; the adversarial case needs a foreign realm and
// lives in filetests/z_evil_filetest.gno.
type testEngine struct{}

func (testEngine) Name() string { return "test" }

func (testEngine) Render(seed string) string { return "<svg>" + seed + "</svg>" }

const testEngineID = "gno.land/r/test/spikeengine"

func TestRegisterAndRender(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm(testEngineID))
	id := Register(cross(cur), testEngine{})

	uassert.Equal(t, testEngineID, id)
	uassert.Equal(t, "<svg>abc</svg>", RenderWith(id, "abc"))
	uassert.Equal(t, sha256Hex("<svg>"+SampleSeed+"</svg>"), Fingerprint(id))
	uassert.True(t, VerifyFingerprint(id))
	uassert.AbortsContains(t, cur, "already registered", func() {
		Register(cross(cur), testEngine{})
	})
}

func TestWalletCannotRegister(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("alice")))
	uassert.AbortsContains(t, cur, "only a code realm", func() {
		Register(cross(cur), testEngine{})
	})
}

func TestUnknownEngine(cur realm, t *testing.T) {
	uassert.PanicsContains(t, cur, "unknown engine", func() {
		RenderWith("gno.land/r/test/missing", "x")
	})
}
