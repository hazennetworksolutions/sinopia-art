"use client";

import { useMemo, useState } from "react";
import { svgFixHint, svgProblem } from "@/chain/assertSvg";
import { sanitizeSvg, svgToDataUri } from "@/chain/sanitize";

/** Core's hard cap on any engine render (engine/v2 MaxSVGBytes). */
export const ENGINE_MAX_SVG_BYTES = 65_536;
/** The size the platform's own engines stay under (cheap reads). */
export const ENGINE_TARGET_SVG_BYTES = 28_672;

export type SvgVerdict =
  | { kind: "empty" }
  | { kind: "bad"; bytes: number; problem: string; hint: string | null }
  | { kind: "ok"; bytes: number; big: boolean };

/** The chain's own allowlist check (safe.AssertSVG twin) plus the size targets. */
export function checkEngineSvg(text: string): SvgVerdict {
  const svg = text.trim();
  if (!svg) return { kind: "empty" };
  const bytes = new TextEncoder().encode(svg).length;
  const problem = svgProblem(svg, ENGINE_MAX_SVG_BYTES);
  if (problem) return { kind: "bad", bytes, problem, hint: svgFixHint(problem) };
  return { kind: "ok", bytes, big: bytes > ENGINE_TARGET_SVG_BYTES };
}

/**
 * Paste (or load) one render of your engine and see whether core would
 * accept it, before you deploy anything. Runs entirely in the browser.
 */
export function SvgCheck() {
  const [text, setText] = useState("");
  const v = useMemo(() => checkEngineSvg(text), [text]);
  const preview = useMemo(() => {
    if (v.kind !== "ok") return null;
    const s = sanitizeSvg(text.trim());
    return s.ok ? svgToDataUri(s.svg) : null;
  }, [v, text]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_14rem]">
      <div className="flex flex-col gap-2">
        <textarea
          className="field min-h-48 font-mono text-xs"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">…</svg>'}
          spellCheck={false}
          aria-label="SVG to check"
        />
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn btn-ghost btn-sm cursor-pointer">
            Load an .svg file
            <input
              type="file"
              accept=".svg,image/svg+xml"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f && f.size <= 4 * ENGINE_MAX_SVG_BYTES) setText(await f.text());
              }}
            />
          </label>
          {text && (
            <button type="button" className="link text-sm" onClick={() => setText("")}>
              Clear
            </button>
          )}
        </div>
        <div role="status" aria-live="polite" className="text-sm">
          {v.kind === "bad" && (
            <div className="rounded-lg border border-danger/50 bg-danger-soft p-3">
              <p className="font-semibold text-danger">Core would refuse this render</p>
              <p className="mt-1 font-mono text-xs break-words">{v.problem}</p>
              {v.hint && <p className="mt-2 text-ink-2">{v.hint}</p>}
              <p className="mt-1 text-xs text-muted">{v.bytes.toLocaleString("en-US")} bytes</p>
            </div>
          )}
          {v.kind === "ok" && (
            <div className={`rounded-lg border p-3 ${v.big ? "border-accent/60 bg-accent-soft" : "border-ok/60"}`}>
              <p className="font-semibold">Passes core’s SVG allowlist</p>
              <p className="mt-1 text-ink-2">
                {v.bytes.toLocaleString("en-US")} bytes.{" "}
                {v.big
                  ? `Allowed (cap ${ENGINE_MAX_SVG_BYTES.toLocaleString("en-US")}), but above the ${ENGINE_TARGET_SVG_BYTES.toLocaleString("en-US")}-byte target: every read gets more expensive.`
                  : "Within the size target. Set your manifest’s MaxSVGBytes above your largest render, with headroom."}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="panel flex aspect-square items-center justify-center overflow-hidden" aria-label="Preview">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: URI of the sanitized SVG, static export
          <img src={preview} alt="Preview of the pasted SVG" className="h-full w-full object-contain" />
        ) : (
          <span className="text-xs text-muted">Preview</span>
        )}
      </div>
    </div>
  );
}
