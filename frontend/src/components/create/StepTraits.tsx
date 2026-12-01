"use client";

import { useState } from "react";
import { checkName, checkPlain, checkStoreSpec, checkText, checkValue, LIMITS } from "@/chain/uploadTx";
import { addTraitType, applyCsv, composition, DEFAULT_TIERS, draftProblems, removeTraitType, renameTraitType, setTiers, slotsOf, toCsv } from "./lib/draft";
import { NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

const PAGE = 50;

export function StepTraits() {
  const w = useWizard();
  const d = w.draft;
  const [page, setPage] = useState(0);
  const [csvMsg, setCsvMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [newType, setNewType] = useState("");
  const [tierText, setTierText] = useState(d.tiers.join(", "));
  const slots = slotsOf(d);
  const comp = composition(d);
  const problems = draftProblems(d);
  const specErr = checkStoreSpec({ label: d.label.trim(), traitTypes: d.traitTypes, tiers: d.tiers });
  const pages = Math.max(1, Math.ceil(d.artworks.length / PAGE));
  const rows = d.artworks.slice(page * PAGE, page * PAGE + PAGE);

  const set = (i: number, f: (a: (typeof d.artworks)[number]) => (typeof d.artworks)[number]) =>
    w.setDraft((cur) => ({ ...cur, artworks: cur.artworks.map((a, k) => (k === i ? f(a) : a)) }));

  const importCsv = (text: string) => {
    const r = applyCsv(d, text);
    if (r.errors.length && r.matched === 0) {
      setCsvMsg({ tone: "danger", text: r.errors.join(" ") });
      return;
    }
    w.setDraft(r.draft);
    setTierText(r.draft.tiers.join(", "));
    setCsvMsg({
      tone: r.errors.length || r.unmatched.length ? "danger" : "ok",
      text: `Updated ${r.matched} artwork(s).${r.unmatched.length ? ` No file matched: ${r.unmatched.slice(0, 5).join(", ")}${r.unmatched.length > 5 ? "…" : ""}.` : ""}${r.errors.length ? ` ${r.errors.join(" ")}` : ""}`,
    });
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(d)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "sinopia-traits.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 4" title="Name, traits and tiers">
        Tiers and traits are yours, labelled <strong>creator-assigned</strong> everywhere. Which token gets which artwork is decided after the sale by the
        shuffle, not by you or by buyers.
      </StepHeader>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="label" className="text-sm font-medium">
            Name of the artwork set
          </label>
          <input id="label" className="field" maxLength={64} value={d.label} onChange={(e) => w.setDraft((c) => ({ ...c, label: e.target.value }))} placeholder="e.g. Harbour studies" />
          <p className="text-xs text-muted">Stored with the set (≤ 64 bytes). The collection gets its own name later.</p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="tiers" className="text-sm font-medium">
            Tiers, lowest first (optional, ≤ {LIMITS.maxTiers})
          </label>
          <input
            id="tiers"
            className="field"
            value={tierText}
            onChange={(e) => {
              setTierText(e.target.value);
              const list = e.target.value.split(",").map((t) => t.trim()).filter(Boolean);
              w.setDraft((c) => setTiers(c, list));
            }}
            placeholder="Common, Rare, Legendary"
          />
          <button
            type="button"
            className="link self-start text-xs"
            onClick={() => {
              setTierText(DEFAULT_TIERS.join(", "));
              w.setDraft((c) => setTiers(c, DEFAULT_TIERS));
            }}
          >
            Use {DEFAULT_TIERS.join(" · ")}
          </button>
        </div>
      </div>
      {specErr && <p className="text-sm text-danger">{specErr}</p>}

      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">Trait types (columns, ≤ {LIMITS.maxTraitTypes})</p>
        <p className="text-xs text-muted">
          Values: ≤ {LIMITS.maxValueLen} bytes each, ≤ {LIMITS.maxDictValues} distinct per trait type and ≤ {LIMITS.maxStoreValues} distinct over the
          whole set.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {d.traitTypes.map((t, k) => {
            const e = checkName(t, LIMITS.maxTraitTypeLen, "Trait type", { reserved: true });
            return (
              <span key={k} className={`flex items-center gap-1 rounded-full border px-2 py-1 ${e ? "border-danger/60" : "border-line-strong"}`}>
                <input aria-label={`Trait type ${k + 1}`} className="w-28 bg-transparent font-mono text-xs outline-none" value={t} onChange={(ev) => w.setDraft((c) => renameTraitType(c, k, ev.target.value))} />
                <button type="button" className="text-xs text-muted hover:text-danger" aria-label={`Remove ${t}`} onClick={() => w.setDraft((c) => removeTraitType(c, k))}>
                  ×
                </button>
              </span>
            );
          })}
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newType.trim()) return;
              w.setDraft((c) => addTraitType(c, newType.trim()));
              setNewType("");
            }}
          >
            <input className="field min-h-9 w-36 text-xs" value={newType} onChange={(e) => setNewType(e.target.value)} placeholder="Background" aria-label="New trait type" />
            <button type="submit" className="btn btn-ghost btn-sm" disabled={!newType.trim() || d.traitTypes.length >= LIMITS.maxTraitTypes}>
              Add column
            </button>
          </form>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3 text-sm">
        <span className="font-medium">CSV</span>
        <label className="btn btn-ghost btn-sm cursor-pointer">
          Import CSV
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importCsv(await f.text());
            }}
          />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={d.artworks.length === 0}>
          Export CSV
        </button>
        <span className="text-xs text-muted">Columns: file (or index), title, tier, editions, then one column per trait type.</span>
      </div>
      {csvMsg && <Notice tone={csvMsg.tone}>{csvMsg.text}</Notice>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="p-2">#</th>
              <th className="p-2">Title</th>
              <th className="p-2">Tier</th>
              <th className="p-2">Editions</th>
              {d.traitTypes.map((t, k) => (
                <th key={k} className="p-2 font-mono">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a, r) => {
              const i = page * PAGE + r;
              const titleErr = checkText(a.title, LIMITS.maxTitleLen) ?? checkPlain(a.title) ?? (a.title.includes("|") ? 'no "|"' : null);
              return (
                <tr key={a.file.key} className="border-t border-line">
                  <td className="p-2 font-mono text-xs text-muted" title={a.file.name}>
                    {i + 1}
                  </td>
                  <td className="p-2">
                    <input aria-label={`Title of artwork ${i + 1}`} aria-invalid={Boolean(titleErr)} className={`field min-h-9 text-xs ${titleErr ? "border-danger" : ""}`} value={a.title} onChange={(e) => set(i, (x) => ({ ...x, title: e.target.value }))} />
                  </td>
                  <td className="p-2">
                    <select aria-label={`Tier of artwork ${i + 1}`} className="field min-h-9 text-xs" value={a.tier} onChange={(e) => set(i, (x) => ({ ...x, tier: e.target.value }))}>
                      <option value="">—</option>
                      {d.tiers.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      aria-label={`Editions of artwork ${i + 1}`}
                      type="number"
                      min={1}
                      max={LIMITS.maxEditions}
                      className="field min-h-9 w-24 text-xs"
                      value={a.editions}
                      onChange={(e) => {
                        const n = Math.floor(Number(e.target.value));
                        set(i, (x) => ({ ...x, editions: Number.isFinite(n) && n >= 1 ? Math.min(n, LIMITS.maxEditions) : 1 }));
                      }}
                    />
                  </td>
                  {d.traitTypes.map((t, k) => {
                    const v = a.values[k] ?? "";
                    const e = checkValue(v);
                    return (
                      <td key={k} className="p-2">
                        <input
                          aria-label={`${t} of artwork ${i + 1}`}
                          aria-invalid={Boolean(e)}
                          className={`field min-h-9 text-xs ${e ? "border-danger" : ""}`}
                          value={v}
                          onChange={(ev) => set(i, (x) => ({ ...x, values: d.traitTypes.map((_, j) => (j === k ? ev.target.value : (x.values[j] ?? ""))) }))}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button type="button" className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span className="font-mono text-xs">
            {page + 1} / {pages}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
        <p className="eyebrow">Set composition · creator-assigned</p>
        <p className="text-sm text-ink-2">
          {slots.toLocaleString("en-US")} token(s) in total ({d.artworks.length} artwork(s), editions summed). Before the reveal the collection page shows this table and
          the odds, not the artworks.
        </p>
        <ul className="flex flex-col gap-1 text-sm">
          {comp.map((r) => (
            <li key={r.tier || "none"} className="flex justify-between gap-4">
              <span>{r.tier || <span className="text-muted">No tier</span>}</span>
              <span className="font-mono text-xs">
                {r.slots} of {slots} slots · {slots && r.slots ? ((r.slots / slots) * 100).toFixed(r.slots / slots < 0.01 ? 2 : 1) : 0}% · {r.artworks} artwork(s)
              </span>
            </li>
          ))}
        </ul>
      </div>

      {problems.length > 0 && (
        <Notice tone="danger" title="Fix these before the summary">
          <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
            {problems.slice(0, 8).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
            {problems.length > 8 && <li>…and {problems.length - 8} more.</li>}
          </ul>
        </Notice>
      )}

      <NavButtons onBack={() => w.go("files")} onNext={() => w.go("summary")} nextDisabled={problems.length > 0} nextLabel="Summary" />
    </div>
  );
}
