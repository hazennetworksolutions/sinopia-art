"use client";

import type { ParamValues, ParsedSchema } from "@/engines/paramsSchema";

export function ParamsForm({ schema, values, onChange }: { schema: ParsedSchema; values: ParamValues; onChange: (v: ParamValues) => void }) {
  if (schema.props.length === 0) {
    return <p className="text-sm text-muted">This engine takes no parameters — every token’s look comes from its seed alone.</p>;
  }
  const set = (k: string, v: number | string | boolean) => onChange({ ...values, [k]: v });
  return (
    <div className="flex flex-col gap-4">
      {schema.props.map(([key, p]) => {
        const id = `param-${key}`;
        const label = p.title ?? key;
        if (p.type === "integer") {
          const v = Number(values[key] ?? p.minimum);
          return (
            <div key={key} className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor={id} className="text-sm">
                  {label}
                </label>
                <output htmlFor={id} className="font-mono text-sm text-accent">
                  {v}
                </output>
              </div>
              <input id={id} type="range" min={p.minimum} max={p.maximum} step={1} value={v} onChange={(e) => set(key, Number(e.target.value))} className="accent-[var(--accent)]" />
            </div>
          );
        }
        if (p.type === "string") {
          return (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={id} className="text-sm">
                {label}
              </label>
              <select id={id} className="field" value={String(values[key])} onChange={(e) => set(key, e.target.value)}>
                {p.enum.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </div>
          );
        }
        return (
          <label key={key} htmlFor={id} className="flex items-center gap-2 text-sm">
            <input id={id} type="checkbox" checked={Boolean(values[key])} onChange={(e) => set(key, e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            {label}
          </label>
        );
      })}
      {schema.ignored.length > 0 && <p className="text-xs text-muted">Not editable here: {schema.ignored.join(", ")}</p>}
    </div>
  );
}
