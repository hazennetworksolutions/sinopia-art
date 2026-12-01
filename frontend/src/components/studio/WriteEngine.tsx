import Link from "next/link";
import { SvgCheck } from "./SvgCheck";

const INTERFACE = `type Engine interface {
  Manifest() Manifest                 // name, version, licence, author, fee, params schema, traits, limits
  ValidateParams(params string) error // must accept "" (your defaults)
  TraitTypes(params string) []string  // static engines: Manifest().TraitTypes
  CheckLaunch(cid, params string, maxSupply int64) error // nil for generative engines
  Traits(in Input) []Trait            // each type at most once
  Render(in Input) string             // raw SVG; core base64-encodes it
  Media(in Input) Media               // Media{} for an SVG engine
}`;

const RNG = `// FNV-1a over the 64-hex seed, then splitmix64: integer math only.
func newRNG(seed string) *rng {
  h := uint64(14695981039346656037)
  for i := 0; i < len(seed); i++ {
    h ^= uint64(seed[i])
    h *= 1099511628211
  }
  return &rng{state: h}
}`;

const RULES: { title: string; body: string }[] = [
  {
    title: "Deterministic",
    body: "Same input, same bytes on every node and in every browser. Integer math only: no floats, no time, no map iteration in output order. All randomness comes from the token's seed.",
  },
  {
    title: "Draw order is the art",
    body: "Once collections exist, never reorder or add draws in a published version. Draw the picture from a separate stream so drawing never shifts traits.",
  },
  {
    title: "Allowlisted SVG",
    body: "Shapes, paths, gradients, patterns, filters such as feTurbulence, symbol and use. No style blocks, images, scripts, animation, external references or event attributes. Check a render below.",
  },
  {
    title: "Small and cheap",
    body: "Every token read runs your Render on chain. Targets the platform's engines meet: SVG ≤ 28 KB, worst TokenURI ≤ 1.0B gas, Register ≤ 350M gas.",
  },
  {
    title: "Params",
    body: "\"\" must be valid and mean your defaults. Accept exactly the canonical JSON Studio writes, and apply a creator's choice after all seed draws so a seed's other traits never move.",
  },
  {
    title: "Traits",
    body: "Up to 32 named types, values of at most 64 characters, each type at most once per token. Readable names help collectors.",
  },
];

const PUBLISH: { title: string; body: React.ReactNode }[] = [
  { title: "Set your address", body: <>Put your address in the adapter&apos;s <code>config.gno</code> and choose your fee (0–5 % of every sale).</> },
  { title: "Deploy both packages", body: <>First the <code>p/</code> art package, then the adapter realm, with <code>gnokey maketx addpkg</code>.</> },
  {
    title: "Reserve, then register",
    body: (
      <>
        Optionally commit your fingerprint with <code>core.ReserveFingerprint</code> first, so nobody who sees your package can register the art before you.
        Then sign <code>Register</code> and <code>core.ClaimEngine</code> with your author key.
      </>
    ),
  },
  {
    title: "Choose who may use it",
    body: (
      <>
        <code>core.SetEnginePolicy</code>: closed (only you), licensed (creators you grant) or open (anyone). Every engine starts closed.
      </>
    ),
  },
  {
    title: "Open it in Studio",
    body: (
      <>
        Studio renders samples of your engine through the chain, lists its traits and builds a form from your params schema:{" "}
        <code>/studio/?engine=&lt;adapter path&gt;</code>.
      </>
    ),
  },
];

function Code({ children, label }: { children: string; label: string }) {
  return (
    <pre className="panel overflow-auto p-4 font-mono text-xs leading-relaxed" tabIndex={0} aria-label={label}>
      <code>{children}</code>
    </pre>
  );
}

export function WriteEngine() {
  return (
    <div className="wrap flex flex-col gap-12 py-10 md:py-14">
      <header className="flex max-w-3xl flex-col gap-3">
        <p className="eyebrow">
          <Link href="/studio/" className="link">
            Studio
          </Link>{" "}
          · Write an engine
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">Publish generative art as code</h1>
        <p className="text-ink-2">
          A Sinopia engine is a small Gno program: a token&apos;s seed and the collection&apos;s params go in, an SVG and its traits come out. Creators launch
          collections with it, the chain draws every token, and you earn a fee on every sale.
        </p>
      </header>

      <section aria-labelledby="parts" className="flex flex-col gap-4">
        <h2 id="parts" className="text-xl font-semibold">
          Two packages
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="panel p-5">
            <p className="font-mono text-sm text-accent">p/…/art/&lt;name&gt;/v1</p>
            <p className="mt-2 text-sm text-ink-2">
              The art: manifest, params, traits and <code>Render</code>. Pure functions, no state. A <code>p/</code> package can never change, so every
              token&apos;s art stays fixed forever.
            </p>
          </div>
          <div className="panel p-5">
            <p className="font-mono text-sm text-accent">r/…/engines/&lt;name&gt;</p>
            <p className="mt-2 text-sm text-ink-2">
              The adapter: a zero-size value that implements the interface, your address, your fee and <code>Register</code>. Keep it stateless with no admin; a
              re-deployable adapter is marked “mutable”.
            </p>
          </div>
        </div>
        <p className="text-sm text-ink-2">
          Start from the template engine <strong>Orbits (starter)</strong> in the Sinopia source: <code>realms/p/art/starter/v1</code> and{" "}
          <code>realms/r/engines/starter</code>, with tests and the full guide in <code>docs/engines/write-an-engine.md</code>. Copy, rename, replace the
          drawing.
        </p>
      </section>

      <section aria-labelledby="iface" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h2 id="iface" className="text-xl font-semibold">
            The interface
          </h2>
          <p className="text-sm text-ink-2">
            From <code>p/…/sinopia/engine/v2</code>. <code>Input</code> carries the 64-hex seed, the params and the ids; living engines also get heights and
            transfer counts.
          </p>
          <Code label="engine/v2 interface">{INTERFACE}</Code>
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Seeded randomness</h2>
          <p className="text-sm text-ink-2">The pattern every platform engine uses. Draw traits first, then draw the picture from its own stream.</p>
          <Code label="RNG example">{RNG}</Code>
        </div>
      </section>

      <section aria-labelledby="rules" className="flex flex-col gap-4">
        <h2 id="rules" className="text-xl font-semibold">
          Rules core checks
        </h2>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RULES.map((r) => (
            <li key={r.title} className="panel flex flex-col gap-2 p-5">
              <h3 className="font-semibold">{r.title}</h3>
              <p className="text-sm text-ink-2">{r.body}</p>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-2">
          Before you register, run <code>engine.Conformance(impl{"{}"}, 50)</code> in your tests: it is the same self-test core runs at registration.
        </p>
      </section>

      <section aria-labelledby="check" className="flex flex-col gap-4">
        <div>
          <h2 id="check" className="text-xl font-semibold">
            Check a render
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            Paste one SVG your engine produced. The same allowlist core runs on chain checks it here, in your browser; nothing is sent anywhere.
          </p>
        </div>
        <SvgCheck />
      </section>

      <section aria-labelledby="publish" className="flex flex-col gap-4">
        <h2 id="publish" className="text-xl font-semibold">
          Publish
        </h2>
        <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {PUBLISH.map((s, i) => (
            <li key={s.title} className="panel flex flex-col gap-2 p-5">
              <span className="font-mono text-sm text-accent">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="font-semibold">{s.title}</h3>
              <p className="text-sm text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="text-sm text-ink-2">
          An engine&apos;s registration (fingerprint, manifest, sample render) never changes. To change the art, publish a new version under a new path.
        </p>
      </section>
    </div>
  );
}
