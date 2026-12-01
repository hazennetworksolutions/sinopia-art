const STEPS = [
  {
    n: "01",
    title: "An artist publishes an engine",
    body: "Seed and parameters in, SVG and traits out. Anyone can register one; the source is public on chain.",
  },
  {
    n: "02",
    title: "A creator commits before the sale",
    body: "Launch freezes the engine, parameters and phases, with two commitments: the creator's and the platform beacon's.",
  },
  {
    n: "03",
    title: "Collectors mint fairly",
    body: "Dutch-auction pricing instead of a gas race, lifetime wallet caps, allowlists from on-chain contribution.",
  },
  {
    n: "04",
    title: "Reveal, then verify",
    body: "After the sale both secrets open and fix every seed. Anyone can recompute a token’s seed and artwork from the chain.",
  },
];

export function HowItWorks() {
  return (
    <section aria-labelledby="how" className="wrap py-12 md:py-16">
      <p className="eyebrow">How it works</p>
      <h2 id="how" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        Four steps, all on chain
      </h2>
      <ol className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s) => (
          <li key={s.n} className="panel flex flex-col gap-3 p-5">
            <span className="font-mono text-sm text-accent">{s.n}</span>
            <h3 className="font-semibold">{s.title}</h3>
            <p className="text-sm text-ink-2">{s.body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 max-w-3xl text-sm text-muted">
        Trust note: the platform beacon is run by the Sinopia operator. “2/2” means neither the creator nor the beacon alone could steer the
        seeds; “beacon-only” means the creator stayed silent, so fairness rests on trusting the operator. The operator&apos;s own drops are
        labelled “operator drop”.
      </p>
    </section>
  );
}
