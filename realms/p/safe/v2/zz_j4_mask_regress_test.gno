package safe

// WP-J J-4 (Medium, pre-existing since safe/v1): CSS <image> functions take a
// URL as a string, so a protocol-relative or path URL needs neither ':' nor
// url(); Chromium 152 fetched it when the SVG was inlined into a page. v2
// rejects them; safe/v1 (live on sinopia3, frozen) still accepts the PoC —
// the residual is documented in realms/README.md.

import (
	"testing"

	"gno.land/p/nt/uassert/v0"

	v1 "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v1"
)

const j4FnErr = " uses a CSS image function (image, image-set, cross-fade, element)"

// The review's PoC (TestWPJMaskImageSet), now a regression test.
func TestRegress_J4_MaskImageSet(t *testing.T) {
	for _, d := range []string{
		`<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="red" mask="image-set('//example.org/wpj-proto-relative.png' 1x)"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9" mask='image-set("/track.png" 1x)'/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><g mask="linear-gradient(red,blue), image-set('//e.example/p.png' 2x)"><rect width="9" height="9"/></g></svg>`,
	} {
		uassert.ErrorContains(t, AssertSVG(d, 65536), "attribute mask"+j4FnErr, d)
		uassert.NoError(t, v1.AssertSVG(d, 65536), "v1 is unchanged (residual)")
	}
}

func TestRegress_J4_ImageFunctionsInAnyValue(t *testing.T) {
	rejected := []string{
		"image('/p.png')", "Image( '/p.png' )", "IMAGE-SET('/p.png' 1x)", "-webkit-image-set('/p.png' 1x)",
		"İmage-set('/p.png' 1x)", "İMAGE('/p.png')", "cross-fade('/a.png', '/b.png', 50%)",
		"-webkit-cross-fade('/a.png', '/b.png')", "element(#a)", "-moz-element(#a)", "ELEMENT(#a)",
		"url(#a) image('/p.png')", "my-image('/p.png')",
	}
	for _, attr := range []string{"fill", "stroke", "filter", "clip-path", "d", "transform", "font-family"} {
		for _, v := range rejected {
			d := `<svg xmlns="http://www.w3.org/2000/svg"><rect ` + attr + `="` + v + `"/></svg>`
			uassert.Equal(t, "svg: attribute "+attr+j4FnErr, errText(AssertSVG(d, 65536)), d)
		}
	}
	// not a function call of those names: same as v1
	for _, v := range []string{
		"image ('/p.png')", "imageset('/p.png')", "image-sets('/p.png')", "ımage('/p.png')",
		"i̇mage('/p.png')", "element", "(image)", "rotate(45) scale(2)", "url(#a)",
	} {
		d := `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="` + v + `"/></svg>`
		uassert.Equal(t, errText(v1.AssertSVG(d, 65536)), errText(AssertSVG(d, 65536)), d)
	}
}

func TestRegress_J4_MaskNoneOrFragment(t *testing.T) {
	ok := `<svg xmlns="http://www.w3.org/2000/svg"><mask id="m"/><rect mask="none"/><rect mask="url(#m)"/><rect mask="url(#a-b.c_d)"/></svg>`
	uassert.NoError(t, AssertSVG(ok, 65536))
	for _, v := range []string{"URL(#m)", "url( #m )", "url(#m) ", " none", "NONE", "inherit", "luminance", "", "url(#m) url(#n)", "u r l(#x"} {
		d := `<svg xmlns="http://www.w3.org/2000/svg"><rect mask="` + v + `"/></svg>`
		uassert.Equal(t, "svg: mask must be none or url(#id)", errText(AssertSVG(d, 65536)), v)
	}
	// v1's own error still comes first within a value and for earlier attributes
	uassert.Equal(t, "svg: references must stay inside the document (url(#id))",
		errText(AssertSVG(`<svg><rect fill="url(//x/p)" mask="image('/p.png')"/></svg>`, 65536)))
	uassert.Equal(t, "svg: attribute mask contains a forbidden character (':', '\\' or '<')",
		errText(AssertSVG(`<svg><rect mask="image('https://x/p.png')"/></svg>`, 65536)))
}
