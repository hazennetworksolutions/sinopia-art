# Write an engine for Sinopia

A Sinopia engine is generative art published as Gno code. Creators launch collections with it; every token's
artwork is computed by the chain from the token's seed, and anyone can recompute it. This guide walks through the
template engine **Orbits (starter)** and the rules core checks.

Template: `realms/p/art/starter/v1` (the art) and `realms/r/engines/starter` (the adapter). Copy both, rename them,
replace the drawing.

## 1. Two packages

| Package | What it is | Why |
|---|---|---|
| `p/<you>/…/art/<name>/v1` | The art: manifest, params, traits, `Render`. Pure functions, no state. | A `p/` package can never change, so the art of every token stays fixed forever. |
| `r/<you>/…/engines/<name>` | The adapter: a zero-size `impl` that implements `engine.Engine`, your address, your fee, `Register`. | Core calls an engine through a realm, so the engine runs with the adapter's authority, never core's. |

Keep the adapter stateless and without an admin. A re-deployable (private) adapter could swap the art; the site marks
such an engine "mutable" and warns collectors.

## 2. The interface (`p/…/sinopia/engine/v2`)

```go
type Engine interface {
	Manifest() Manifest                          // name, version, licence, author, fee, ParamsSchema, trait types, limits
	ValidateParams(params string) error          // must accept "" (your defaults)
	TraitTypes(params string) []string           // static engines: Manifest().TraitTypes
	CheckLaunch(cid, params string, maxSupply int64) error // nil for generative engines
	Traits(in Input) []Trait                     // each type at most once, from TraitTypes
	Render(in Input) string                      // raw SVG; core base64-encodes it
	Media(in Input) Media                        // Media{} for an SVG engine
}
```

`Input` carries the 64-hex `Seed`, the collection's `Params`, the ids, and, for "living" engines, heights and
transfer counts. A non-living engine reads only `Seed` and `Params` (and may read `TokenID` for a caption).

## 3. Rules core enforces

- **Deterministic.** Same input, same bytes, on every node. Integer math only: no floats, no time, no maps iterated
  for output order. Derive all randomness from `in.Seed` (the template: FNV-1a then splitmix64).
- **Draw order is part of the art.** Once collections exist, never reorder or add draws in a published version.
  Draw the drawing from a separate stream (the template hashes `seed + "|draw"`) so drawing never shifts traits.
- **SVG allowlist** (`p/…/sinopia/safe/v2`, `AssertSVG`): shapes, paths, gradients, patterns, filters such as
  `feTurbulence`, `symbol`/`use`. Not allowed: `<style>`, `<image>`, `<script>`, animation, external references,
  event attributes; `mask` only as `none` or `url(#id)`.
- **Size.** `Manifest.MaxSVGBytes` is your own cap (core's hard cap is 65,536); every render above it is refused.
  Measure your largest render over many seeds and keep headroom. Smaller SVG means cheaper reads.
- **Traits.** At most 32 types, names and values at most 64 characters, plain text.
- **Params.** `""` must be valid and mean your defaults. Accept exactly the canonical JSON Studio writes
  (`JSON.stringify` of the values in schema order, no spaces), and make the all-default JSON render like `""`.
  Apply a creator's choice after all seed draws, so the other traits of a seed never move.
- **Manifest.** Name ≤ 64, version ≤ 32, description ≤ 1,024, licence ≤ 64 characters; `ParamsSchema` ≤ 4,096
  bytes (a JSON Schema subset: an object of `string` enums or bounded `integer`s; Studio builds its form from it);
  `FeeBps` 0..500 (0–5 %); `Kind` `svg`.

## 4. Gas budgets

Every read of a token runs your `Render` on chain, so cost matters. Rough targets that the platform's engines meet:

- worst-case `TokenURI` through core ≤ 1.0B gas; `Register` ≤ 350M; SVG ≤ 28 KB.
- Hoist `len()` out of loops, avoid `strconv.FormatFloat` and `math` functions, write into one `strings.Builder`,
  and read big tables through pointers instead of copying structs.

Measure with `// Gas:` filetests (see `realms/r/engines/genesis/z1_register_gas_filetest.gno`) and, before you
publish, with a real transaction on the testnet.

## 5. Test

```bash
# a gno v1.8.0 checkout; the helper copies realms/ into it so the packages resolve each other's imports
git clone --branch v1.8.0 --depth 1 https://github.com/gnolang/gno ~/src/gno
bash scripts/gno-test.sh ~/src/gno p/art/starter/v1 r/engines/starter -- -v
```

The template's tests show what to cover:
- `engine.Conformance(impl{}, 50)`: the self-test core runs at registration (manifest, defaults, determinism, size,
  allowlist, traits).
- every render of 200 seeds passes `safe.AssertSVG` and stays under `MaxSVGBytes`;
- params: `""` and the canonical JSON accepted, everything else refused; a forced choice changes only its trait;
- register → claim → `core.RenderWith` returns your SVG.

## 6. Publish

1. Put your address in the adapter's `config.gno` (`author`) and choose your fee.
2. Deploy the `p/` art package, then the adapter realm (`gnokey maketx addpkg`). On Onyx a package approver enables
   new packages; check `vm/qinertpaths` if yours is not callable yet.
3. Optional but recommended: reserve your fingerprint first with `core.ReserveFingerprint`, then pass the same salt
   to `Register`. This stops anyone who saw your package from registering the art before you.
4. Sign `Register` with your author key, then `core.ClaimEngine(<adapter path>)` with the same key.
5. Choose who may create collections with `core.SetEnginePolicy`: `closed` (only you), `licensed` (you grant
   creators), or `open` (anyone). Every engine starts closed.
6. Open your engine in Studio (`/studio/?engine=<adapter path>`): it renders samples through the chain, lists your
   traits and lets creators try your params.

Your fee is paid on every sale of every collection that uses the engine (waived for your own collections). The
engine's registration record (fingerprint, manifest, sample render) never changes; to change the art, publish a new
version under a new path.
