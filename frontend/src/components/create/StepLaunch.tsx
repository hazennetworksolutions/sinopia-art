"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { blocksToDuration, formatGnot } from "@/chain/format";
import { checkPhases, CORE, MIN_START_LEAD_BLOCKS, planLaunch, uploadsDeployed } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { TxStatus } from "../TxStatus";
import { DEFAULT_PHASE, phasesFrom, SHORT_SALE_BLOCKS, type PhaseForm } from "./lib/phases";
import { creatorCommit, newSecret, secretFileName, secretFileText } from "./lib/revealKey";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads, Labeled, NavButtons, Notice, StepHeader } from "./ui";
import { stepNumber, useWizard } from "./WizardContext";
import { blockMs } from "@/chain/blockTime";

/** Sale lengths offered without opening the custom editor. */
const SALE_LENGTHS: { label: string; hours: number }[] = [
  { label: "1 hour", hours: 1 },
  { label: "2 hours", hours: 2 },
  { label: "6 hours", hours: 6 },
  { label: "1 day", hours: 24 },
  { label: "3 days", hours: 72 },
  { label: "7 days", hours: 168 },
];
const hoursToBlocks = (h: number) => Math.round((h * 3_600_000) / blockMs());

export function StepLaunch() {
  const w = useWizard();
  const tx = useCreatorTx();
  // Generative sales default to a short ~2 hour window, so the reveal (and the art) follows the same day.
  const [forms, setForms] = useState<PhaseForm[]>(() => [w.kind === "generative" ? { ...DEFAULT_PHASE, duration: SHORT_SALE_BLOCKS } : DEFAULT_PHASE]);
  const [revealHours, setRevealHours] = useState(2);
  const [downloaded, setDownloaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [show, setShow] = useState(false);
  const height = useQuery({ queryKey: ck.height(), queryFn: () => creatorReads.height(), refetchInterval: 15_000 });
  const commit = useQuery({ queryKey: [...ck.all(), "commit", w.cid, w.secret], queryFn: () => creatorCommit(w.cid, w.secret), enabled: Boolean(w.secret && w.cid), staleTime: Infinity });
  // Formula self-check against the chain with a throw-away probe (never the real secret), as scripts/showcase-onyx.sh does.
  const probe = useQuery({
    queryKey: [...ck.all(), "probe", w.cid],
    queryFn: async () => {
      const p = newSecret();
      const onChain = await creatorReads.commitOnChain(w.cid, p);
      return onChain === null ? "unavailable" : onChain === (await creatorCommit(w.cid, p)) ? "match" : "mismatch";
    },
    enabled: Boolean(w.cid),
    staleTime: Infinity,
  });
  // "Sale & reveal" opens only once the chain shows the collection launched (the Launch tx opens it by itself).
  const onChain = useQuery({
    queryKey: [...ck.collection(w.cid), "launch-state"],
    queryFn: () => creatorReads.collection(w.cid),
    enabled: Boolean(w.cid),
    refetchInterval: 15_000,
  });
  const launched = onChain.data !== undefined && onChain.data !== null && onChain.data.state !== "draft";
  const gen = w.kind === "generative";
  const blocked = !gen && !MOCK_MODE && !uploadsDeployed();
  const revealWindow = Math.max(CORE.revealWindowMin, Math.min(CORE.revealWindowMax, hoursToBlocks(revealHours)));
  // One public, fixed-price phase is edited in the simple card; anything else lives in the custom editor.
  const first = forms[0]!;
  const simple = forms.length === 1 && first.kind === "public" && !first.dutch;
  const [custom, setCustom] = useState(false);
  const lengthBlocks = SALE_LENGTHS.map((l) => hoursToBlocks(l.hours));
  // A default within 1% of a listed length (2,040 blocks ≈ 2 h) shows as that length, not as "custom".
  const lengthValue = lengthBlocks.find((b) => Math.abs(b - first.duration) <= b / 100) ?? first.duration;
  const preview = height.data !== undefined ? phasesFrom(forms, height.data) : null;
  const phaseErr = preview ? (preview.error ?? checkPhases(preview.phases, height.data!)) : null;
  const canLaunch = Boolean(w.secret && commit.data && downloaded && saved && !phaseErr && probe.data !== "mismatch");

  const setForm = (i: number, p: Partial<PhaseForm>) => setForms((fs) => fs.map((f, k) => (k === i ? { ...f, ...p } : f)));

  const download = () => {
    if (!w.secret || !commit.data) return;
    const url = URL.createObjectURL(new Blob([secretFileText(w.cid, w.secret, commit.data, w.collection.name)], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = secretFileName(w.cid);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setDownloaded(true);
  };

  const launch = async () => {
    // Heights are fixed once, here, before the review opens: the pre-flight re-check right before Adena must
    // rebuild exactly the same messages, so the planner never reads the (moving) chain head for them.
    let phases;
    try {
      const p = phasesFrom(forms, await creatorReads.height());
      if (p.error) return;
      phases = p.phases;
    } catch {
      return;
    }
    void tx.start((caller) => planLaunch(caller, creatorReads, { cid: w.cid, phases, revealWindow, creatorCommit: commit.data!, kind: w.kind }), [ck.all()], () => w.go("after"));
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow={`Step ${stepNumber(w.kind, "launch")}`} title={`Sale phases and launch of collection #${w.cid}`}>
        One transaction adds the sale phase(s) and launches: the sale window, the reveal window and your secret&apos;s commitment are frozen. The platform beacon commits
        its own secret, so neither side alone can steer {gen ? "any token's seed, and so its artwork and rarity" : "which token gets which artwork"}.
      </StepHeader>
      <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
        <p className="font-semibold">The sale</p>
        {simple ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Labeled id="simple-price" label="Price per token (GNOT)">
              <input id="simple-price" className="field" inputMode="decimal" value={first.startPrice} onChange={(e) => setForm(0, { startPrice: e.target.value, floorPrice: e.target.value })} />
            </Labeled>
            <Labeled id="simple-length" label="Sale length">
              <select id="simple-length" className="field" value={lengthValue} onChange={(e) => setForm(0, { duration: Number(e.target.value) })}>
                {!lengthBlocks.includes(lengthValue) && <option value={first.duration}>{blocksToDuration(first.duration)} (custom)</option>}
                {SALE_LENGTHS.map((l, i) => (
                  <option key={l.hours} value={lengthBlocks[i]}>
                    {l.label}
                  </option>
                ))}
              </select>
            </Labeled>
          </div>
        ) : (
          <p className="text-sm text-ink-2">A custom sale: {forms.length} phase{forms.length > 1 ? "s" : ""}{forms.some((f) => f.kind === "allow") ? ", with an allowlist" : ""}{forms.some((f) => f.dutch) ? ", with a Dutch auction" : ""}. Edit it below.</p>
        )}
        <p className="text-xs text-muted">
          {simple ? "Everyone can mint" : "Custom phases"} · starts in {blocksToDuration(first.gap)} · lasts {blocksToDuration(forms.reduce((n, f) => n + f.gap, 0) - first.gap + forms.reduce((n, f) => n + f.duration, 0))} · then
          {" "}{blocksToDuration(revealWindow)} for your reveal · {forms.some((f) => f.walletCap > 0) ? "per-wallet cap set" : "no per-wallet cap"}
        </p>
      </div>

      <details className="rounded-xl border border-line p-4" open={custom || !simple} onToggle={(e) => setCustom((e.target as HTMLDetailsElement).open)}>
        <summary className="cursor-pointer text-sm font-semibold">Customize the sale <span className="font-normal text-muted">· phases, allowlist, Dutch auction, wallet cap, start time, reveal window</span></summary>
        <div className="mt-4 flex flex-col gap-6">
      <p className="text-sm text-ink-2">
          The first phase starts at least {MIN_START_LEAD_BLOCKS} blocks ({blocksToDuration(MIN_START_LEAD_BLOCKS)}) after you launch, so the platform beacon can
          commit its secret first; until it has, the chain refuses every mint.
        </p>
  
        {forms.map((f, i) => {
          const p = preview?.phases[i];
          return (
            <fieldset key={i} className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <legend className="px-1 text-sm font-semibold">Phase {i + 1}</legend>
              <div className="grid gap-3 md:grid-cols-3">
                <Labeled id={`k${i}`} label="Who may mint">
                  <select id={`k${i}`} className="field" value={f.kind} onChange={(e) => setForm(i, { kind: e.target.value as PhaseForm["kind"] })}>
                    <option value="public">Everyone</option>
                    <option value="allow">Allowlist</option>
                  </select>
                </Labeled>
                {f.kind === "allow" && (
                  <Labeled id={`s${i}`} label="Allowlist set" hint="users · validators · holders:<collection> · merkle:<root>; up to 4, comma-separated">
                    <input id={`s${i}`} className="field" value={f.set} onChange={(e) => setForm(i, { set: e.target.value })} placeholder="users" />
                  </Labeled>
                )}
                <Labeled id={`g${i}`} label={i === 0 ? "Starts in (blocks)" : "Starts after phase above (blocks)"} hint={`${blocksToDuration(f.gap)}${i === 0 ? ` · at least ${MIN_START_LEAD_BLOCKS + 1}` : ""}`}>
                  <input id={`g${i}`} type="number" min={i === 0 ? MIN_START_LEAD_BLOCKS + 1 : 1} className="field" value={f.gap} onChange={(e) => setForm(i, { gap: Number(e.target.value) })} />
                </Labeled>
                <Labeled id={`d${i}`} label="Lasts (blocks)" hint={blocksToDuration(f.duration)}>
                  <input id={`d${i}`} type="number" min={1} className="field" value={f.duration} onChange={(e) => setForm(i, { duration: Number(e.target.value) })} />
                </Labeled>
                <Labeled id={`p${i}`} label={f.dutch ? "Start price (GNOT)" : "Price (GNOT)"}>
                  <input id={`p${i}`} className="field" inputMode="decimal" value={f.startPrice} onChange={(e) => setForm(i, { startPrice: e.target.value })} />
                </Labeled>
                <Labeled id={`c${i}`} label="Per-wallet cap" hint="0 = no cap">
                  <input id={`c${i}`} type="number" min={0} className="field" value={f.walletCap} onChange={(e) => setForm(i, { walletCap: Number(e.target.value) })} />
                </Labeled>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={f.dutch} onChange={(e) => setForm(i, { dutch: e.target.checked, stepBlocks: e.target.checked ? 600 : 0, stepAmount: e.target.checked ? "0.1" : "0", floorPrice: f.startPrice })} />
                Dutch auction (price steps down to a floor)
              </label>
              {f.dutch && (
                <div className="grid gap-3 md:grid-cols-3">
                  <Labeled id={`f${i}`} label="Floor price (GNOT)">
                    <input id={`f${i}`} className="field" inputMode="decimal" value={f.floorPrice} onChange={(e) => setForm(i, { floorPrice: e.target.value })} />
                  </Labeled>
                  <Labeled id={`sb${i}`} label="Step every (blocks)" hint={blocksToDuration(f.stepBlocks)}>
                    <input id={`sb${i}`} type="number" min={1} className="field" value={f.stepBlocks} onChange={(e) => setForm(i, { stepBlocks: Number(e.target.value) })} />
                  </Labeled>
                  <Labeled id={`sa${i}`} label="Step amount (GNOT)">
                    <input id={`sa${i}`} className="field" inputMode="decimal" value={f.stepAmount} onChange={(e) => setForm(i, { stepAmount: e.target.value })} />
                  </Labeled>
                </div>
              )}
              {p && (
                <p className="text-xs text-muted">
                  Blocks {p.startHeight.toLocaleString("en-US")}–{p.endHeight.toLocaleString("en-US")} ·{" "}
                  {p.startPrice === p.floorPrice ? formatGnot(p.startPrice) : `${formatGnot(p.startPrice)} → ${formatGnot(p.floorPrice)}`}
                </p>
              )}
              {forms.length > 1 && (
                <button type="button" className="link self-start text-xs text-danger" onClick={() => setForms((fs) => fs.filter((_, k) => k !== i))}>
                  Remove phase
                </button>
              )}
            </fieldset>
          );
        })}
        {forms.length < CORE.maxPhases && (
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => setForms((fs) => [...fs, { ...DEFAULT_PHASE, gap: 1 }])}>
            Add a phase
          </button>
        )}
        {phaseErr && <p className="text-sm text-danger">{phaseErr}</p>}
  
        <Labeled id="reveal" label="Reveal window (hours after the sale closes)" hint={`${revealWindow.toLocaleString("en-US")} blocks · 1 hour to 7 days. For a 1/1 or a quick sell-out, keep it short.`}>
          <input id="reveal" type="number" min={1} max={166} step={1} className="field max-w-40" value={revealHours} onChange={(e) => setRevealHours(Number(e.target.value) || 1)} />
        </Labeled>
        </div>
      </details>

      <div className="flex flex-col gap-3 rounded-xl border border-accent/50 p-4">
        <p className="font-semibold">Your creator secret</p>
        <p className="text-sm text-ink-2">
          A random secret made in this tab. Only its commitment goes on chain now; you reveal the secret after the sale. This site does not store it: download the
          file and keep it private. If you lose it, the collection finishes with the beacon alone and its badge drops from “2/2 fair” to “beacon-only”.
        </p>
        {!w.secret ? (
          <button type="button" className="btn btn-ghost btn-sm self-start" onClick={() => w.setSecret(newSecret())}>
            Generate my secret
          </button>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            <p className="break-all font-mono text-xs">
              Commitment {commit.data ?? "…"}
              <br />
              Secret {show ? w.secret : "•".repeat(16)}{" "}
              <button type="button" className="link" onClick={() => setShow(!show)}>
                {show ? "hide" : "show"}
              </button>
            </p>
            <button type="button" className="btn btn-ghost btn-sm self-start" onClick={download} disabled={!commit.data}>
              Download the secret file
            </button>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={saved} disabled={!downloaded} onChange={(e) => setSaved(e.target.checked)} />I saved the file somewhere safe and private
            </label>
          </div>
        )}
        {probe.data === "match" && <p className="text-xs text-ok">Commitment formula checked against the chain (with a throw-away value).</p>}
        {probe.data === "unavailable" && <p className="text-xs text-muted">The chain-side formula check could not run; the commitment uses the same formula as core.</p>}
        {probe.data === "mismatch" && <Notice tone="danger">This site&apos;s commitment formula does not match the chain&apos;s. Do not launch; report this.</Notice>}
      </div>

      {MOCK_MODE || !blocked ? null : <Notice tone="warn">Uploads are not live on this chain yet.</Notice>}
      <button type="button" className="btn btn-primary self-start" disabled={!canLaunch || tx.busy || blocked} onClick={() => void launch()}>
        {simple ? "Launch the sale" : `Launch with ${forms.length} phase${forms.length === 1 ? "" : "s"}`}
      </button>
      <p className="-mt-2 text-xs text-muted">
        One signature: it writes the sale above (price, start, length) and launches the collection. Extra phases are optional, under Customize the sale.
      </p>
      <TxStatus tx={tx} />

      {!launched && w.cid && (
        <p className="text-xs text-muted">
          Not launched yet: press Launch, then <strong>Continue in Adena</strong> and approve. The next step opens by itself.
        </p>
      )}
      <NavButtons onBack={() => w.go("collection")} onNext={() => w.go("after")} nextDisabled={!launched} nextLabel="Sale & reveal" />
    </div>
  );
}
