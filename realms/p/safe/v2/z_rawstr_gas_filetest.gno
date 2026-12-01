// Gas of RawStrField with a 350 KB data URI (mainnet plan §2.1: <= 0.2B),
// including building the string.
package main

import (
	"strings"

	safe "gno.land/p/g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06/sinopia/safe/v2"
)

func main() {
	data := "data:image/png;base64," + strings.Repeat("iVBORw0KGgoAAAANSUhEUgAA", 350000/24)
	w := &safe.JSONWriter{}
	w.BeginObject()
	w.RawStrField("image", data)
	w.EndObject()
	println(len(data), len(w.String()))
}

// Output:
// 350014 350026

// Gas:
// 12686132
