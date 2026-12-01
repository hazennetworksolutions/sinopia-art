package gallery

// Security audit regression (2026-10-31, internal security audit).
// Runs after TestRenderEscapesAndRoutes, which configures core (minter +
// genesis engine) in this package run.

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	mint "gno.land/r/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/mint/v1"
)

// SA-M4 — collection (and engine) descriptions used to go through
// sanitize.Block, which keeps inline links and images verbatim: a creator
// could put a phishing link and a remote tracking image on the platform's
// own gallery page. Every user string is now inert plain text.
func TestRegress_M4_DescriptionCannotLinkOrEmbed(cur realm, t *testing.T) {
	creator := testutils.TestAddress("creator")
	payloads := []string{
		"Mint is live! [Claim your free token here](https://evil.example/claim) ![](https://tracker.example/p.png)",
		"<img src=https://tracker.example/p.png> <a href=\"https://evil.example\">claim</a>",
		"[claim][1] [1]: https://evil.example/ref",
		"<https://evil.example/auto> https://evil.example/bare www.evil.example user@evil.example",
		"`code` ![x](data:image/png;base64,AAAA) [x](javascript:alert(1))",
	}
	for _, desc := range payloads {
		testing.SetOriginSend(chain.Coins{})
		testing.SetRealm(testing.NewUserRealm(creator))
		cid := mint.Create(cross(cur), "Official Drop", "OFF", desc, genesisPath, "", 1, 0, "", "", "")
		page := Render("c/" + cid)
		_, body, _ := strings.Cut(page, "\n\n") // skip the heading
		body, _, _ = strings.Cut(body, "\n- State:")
		for _, bad := range []string{"https://", "www.evil", "javascript:", "data:"} {
			check(t, !strings.Contains(body, bad), page, "SA-M4: "+bad+" must not survive in "+JSONish(desc))
		}
		// every markdown/HTML-active character is backslash-escaped (or gone)
		for i := 0; i < len(body); i++ {
			if strings.IndexByte("[]()!<`:", body[i]) >= 0 && (i == 0 || body[i-1] != '\\') {
				t.Errorf("SA-M4: unescaped %q at %d in %q", body[i], i, body)
				break
			}
		}
		check(t, strings.Contains(body, "Claim your free token here") || !strings.Contains(desc, "Claim"),
			page, "the text itself is still shown")
	}
	uassert.Equal(t, `\[x\]\(https\://e\.x\)`, plainText("[x](https://e.x)"))
}

func JSONish(s string) string { return "\"" + s + "\"" }
