package safe

// Security audit regression (2026-10-31, internal security audit).
// SA-M3: the four audit bypasses of the old substring blacklist, plus
// variants, must all be rejected by the allowlist parser; real engine
// output must still pass.

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

const ns = `xmlns="http://www.w3.org/2000/svg"`

func TestRegress_M3_AssertSVGRejectsBypasses(t *testing.T) {
	vectors := []string{
		// the four audit PoC vectors
		`<svg ` + ns + ` xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(document.domain)</s:script></svg>`,
		"<svg " + ns + "><a><set attributeName=\"href\" to=\"java\tscript:alert(1)\"/><text y=\"20\">claim</text></a></svg>",
		`<svg ` + ns + `><f:foreignObject xmlns:f="http://www.w3.org/2000/svg" width="9" height="9"><h:iframe xmlns:h="http://www.w3.org/1999/xhtml" src="https://evil.example/"></h:iframe></f:foreignObject></svg>`,
		`<svg ` + ns + `><style>@font-face{font-family:x;src:u\72l(https://evil.example/f)}</style><text font-family="x">x</text></svg>`,
		// namespace-prefixed elements and attributes in other spellings
		`<svg ` + ns + `><svg:script xmlns:svg="http://www.w3.org/2000/svg">x</svg:script></svg>`,
		`<svg ` + ns + `><rect x:onload="alert(1)" xmlns:x="http://www.w3.org/2000/svg"/></svg>`,
		`<svg ` + ns + ` xmlns:h="http://www.w3.org/1999/xhtml"><h:img src="https://evil.example/p.png"/></svg>`,
		`<svg ` + ns + `><SCRIPT>alert(1)</SCRIPT></svg>`,
		`<svg ` + ns + `><foreignObject><div>x</div></foreignObject></svg>`,
		`<svg ` + ns + `><foreignobject/></svg>`,
		// whitespace / control characters inside URL schemes, SMIL href and values
		"<svg " + ns + "><use href=\"java\tscript:alert(1)\"/></svg>",
		"<svg " + ns + "><use href=\"java\nscript:alert(1)\"/></svg>",
		"<svg " + ns + "><use href=\" javascript:alert(1)\"/></svg>",
		"<svg " + ns + "><use href=\"#a\x01\"/></svg>",
		`<svg ` + ns + `><animate attributeName="href" values="javascript:alert(1)"/></svg>`,
		`<svg ` + ns + `><animate attributeName="href" values="data:text/html,x"/></svg>`,
		`<svg ` + ns + `><set attributeName="xlink:href" to="data:image/svg+xml,x"/></svg>`,
		`<svg ` + ns + `><a href="#a"><text>x</text></a></svg>`,
		`<svg ` + ns + `><use xlink:href="data:image/svg+xml;base64,AAAA"/></svg>`,
		`<svg ` + ns + `><use href="https://evil.example/x.svg#a"/></svg>`,
		`<svg ` + ns + `><use href="//evil.example/x.svg#a"/></svg>`,
		// CSS: url( variants, escapes, style attribute
		`<svg ` + ns + `><rect fill="url(https://evil.example/p)"/></svg>`,
		`<svg ` + ns + `><rect fill="URL( 'https://evil.example/p' )"/></svg>`,
		`<svg ` + ns + `><rect fill="url(//evil.example/p)"/></svg>`,
		`<svg ` + ns + `><rect fill="u\rl(#a)"/></svg>`,
		`<svg ` + ns + `><rect fill="url(&quot;https&quot;)"/></svg>`,
		`<svg ` + ns + `><rect style="fill:url(https://evil.example/p)"/></svg>`,
		`<svg ` + ns + `><rect style="background:red"/></svg>`,
		`<svg ` + ns + `><style>rect{fill:red}</style></svg>`,
		// entities, comments, doctype, CDATA, processing instructions
		`<svg ` + ns + `><use href="&#106;avascript:x"/></svg>`,
		`<svg ` + ns + `><use href="&#x6a;avascript:x"/></svg>`,
		`<svg ` + ns + `><text>&nbsp;</text></svg>`,
		`<svg ` + ns + `><!-- x --></svg>`,
		`<svg ` + ns + `><![CDATA[<script>alert(1)</script>]]></svg>`,
		`<svg ` + ns + `><?xml-stylesheet href="https://evil.example/s.css"?></svg>`,
		`<svg><!DOCTYPE svg [<!ENTITY x "y">]></svg>`,
		// active and loading elements
		`<svg ` + ns + `><script>alert(1)</script></svg>`,
		`<svg ` + ns + `><image href="#a"/></svg>`,
		`<svg ` + ns + `><feImage href="#a"/></svg>`,
		`<svg ` + ns + `><iframe src="https://evil.example/"/></svg>`,
		`<svg ` + ns + `><textPath href="#a">x</textPath></svg>`,
		// event handlers in any form
		`<svg onload="x()"></svg>`,
		`<svg ` + ns + `><rect onClick = "x()"/></svg>`,
		`<svg ` + ns + `><rect/onload="x()"/></svg>`,
		// malformed documents
		`<svg ` + ns + `><rect></svg>`,
		`<svg ` + ns + `></svg><svg></svg>`,
		`<svg ` + ns + `><rect x=1/></svg>`,
		`<svg ` + ns + `><rect x="1" x="2"/></svg>`,
		`<svg ` + ns + `><rect x="1"y="2"/></svg>`,
		`<svg xmlns="http://evil.example/ns"></svg>`,
		`<svgx></svgx></svg>`,
	}
	for i, v := range vectors {
		if err := AssertSVG(v, 4096); err == nil {
			t.Errorf("SA-M3 vector %d accepted: %s", i+1, JSONString(v))
		}
	}
}

func TestRegress_M3_AssertSVGAcceptsDrawings(t *testing.T) {
	good := []string{
		`<svg>seed</svg>`,
		`<svg ` + ns + `><desc>abc|1</desc></svg>`,
		`<svg ` + ns + ` viewBox="0 0 512 512" width="512" height="512"><rect width="512" height="512" fill="#111"/>` +
			`<g transform="rotate(45 256 256)"><circle cx="1" cy="2" r="3" fill="none" stroke="#abc" stroke-width="1" opacity="0.35"/>` +
			`<polygon points="1,2 3,4 5,6" fill="#fff"/><path d="M1 2 l 3 4 q 5 6 7 8" fill="none"/>` +
			`<line x1="0" y1="0" x2="1" y2="1"/></g></svg>`,
		`<svg ` + ns + ` xmlns:xlink="http://www.w3.org/1999/xlink"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient>` +
			`<filter id="f"><feGaussianBlur stdDeviation="2"/></filter></defs>` +
			`<rect fill="url(#g)" filter="url( #f )"/><use href="#g"/><use xlink:href="#g"/></svg>`,
		"<svg " + ns + ">\n  <text x=\"256\" y=\"236\" font-family=\"monospace\" text-anchor=\"middle\">Çiçek &amp; &lt;東京&gt; &quot;x&quot; &apos;y&apos;</text>\n</svg>",
	}
	for _, s := range good {
		uassert.NoError(t, AssertSVG(s, 4096), "should accept "+JSONString(s))
	}
	uassert.Error(t, AssertSVG("<svg>"+strings.Repeat("a", 100)+"</svg>", 50))
}
