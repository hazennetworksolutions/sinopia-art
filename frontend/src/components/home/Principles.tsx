const PRINCIPLES = [
  { title: "Your assets, your exits", body: "No admin key can move, approve or freeze your tokens. Cancelling a listing or transferring is never paused." },
  { title: "Every claim has a checker", body: "Prices, eligibility and provenance each have a read-only function on chain. This site only shows what they return." },
  { title: "Lives without this site", body: "Every collection is browsable directly on gno.land. If this website disappeared, the art would not." },
  { title: "Anyone can publish an engine", body: "Write an engine, register it and choose who may use it. Reviewed engines get a badge, not a monopoly; mutable ones are flagged in red." },
];

export function Principles() {
  return (
    <section aria-labelledby="principles" className="wrap py-12 md:py-16">
      <p className="eyebrow">Principles</p>
      <h2 id="principles" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
        What we will not compromise on
      </h2>
      <dl className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2">
        {PRINCIPLES.map((p) => (
          <div key={p.title} className="border-l-2 border-accent/60 pl-4">
            <dt className="font-semibold">{p.title}</dt>
            <dd className="mt-1 text-sm text-ink-2">{p.body}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
