"use client";

import { useState } from "react";
import { useEngineFile, useEngineFiles } from "@/data/hooks";
import { gnowebUrl } from "@/config/chain";
import { ErrorState, Skeleton } from "../states";

/** Engine source read from the chain with vm/qfile. */
export function CodeView({ pkgPath }: { pkgPath: string }) {
  const files = useEngineFiles(pkgPath);
  const [chosen, setChosen] = useState<string | null>(null);
  const file = chosen ?? files.data?.find((f) => f.endsWith(".gno")) ?? files.data?.[0];
  const src = useEngineFile(pkgPath, file);

  if (files.isPending) return <Skeleton className="h-64" label="Loading source" />;
  if (files.error) return <ErrorState error={files.error} compact />;

  const lines = (src.data ?? "").split("\n");
  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-2">
        {files.data.map((f) => (
          <button key={f} type="button" aria-pressed={f === file} onClick={() => setChosen(f)} className="rounded-md px-2.5 py-1.5 font-mono text-xs text-ink-2 aria-pressed:bg-raised aria-pressed:text-ink">
            {f}
          </button>
        ))}
        <a className="link ml-auto px-2 text-xs" href={gnowebUrl(pkgPath)} target="_blank" rel="noopener noreferrer">
          open in gnoweb
        </a>
      </div>
      {src.isPending ? (
        <Skeleton className="m-3 h-48" />
      ) : src.error ? (
        <div className="p-3">
          <ErrorState error={src.error} compact />
        </div>
      ) : (
        <pre className="max-h-[28rem] overflow-auto p-4 font-mono text-xs leading-relaxed" tabIndex={0} aria-label={`Source of ${file}`}>
          <code>
            {lines.map((l, i) => (
              <span key={i} className="block">
                <span aria-hidden="true" className="mr-4 inline-block w-8 text-right text-muted select-none">
                  {i + 1}
                </span>
                {l}
              </span>
            ))}
          </code>
        </pre>
      )}
    </div>
  );
}
