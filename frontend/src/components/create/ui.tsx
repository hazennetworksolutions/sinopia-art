"use client";

import type { ReactNode } from "react";
import { liveCreatorReads, type CreatorReads } from "@/chain/uploadTx";
import { MOCK_MODE } from "@/config/chain";
import { qk } from "@/data/keys";
import { mockCreatorReads } from "./lib/mockChain";

/** Chain reads for the wizard: the mock creator chain in mock mode, qeval otherwise. */
export const creatorReads: CreatorReads = MOCK_MODE ? mockCreatorReads : liveCreatorReads;

/** Query keys of the wizard, under the chain/core scope (data/keys.ts). */
export const ck = {
  all: () => [...qk.all(), "create"] as const,
  store: (id: string) => [...qk.all(), "create", "store", id] as const,
  progress: (id: string, fingerprint: string) => [...qk.all(), "create", "progress", id, fingerprint] as const,
  collection: (cid: string) => [...qk.all(), "create", "collection", cid] as const,
  fees: () => [...qk.all(), "create", "fees"] as const,
  height: () => [...qk.all(), "create", "height"] as const,
  refusal: (engineID: string, creator: string, params: string) => [...qk.all(), "create", "refusal", engineID, creator, params] as const,
};

export function StepHeader({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-2">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
      {children && <div className="max-w-3xl text-sm text-ink-2">{children}</div>}
    </header>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "danger" | "ok"; title?: string; children: ReactNode }) {
  const cls =
    tone === "danger" ? "border-danger/50 bg-danger-soft" : tone === "warn" ? "border-accent/50 bg-accent-soft" : tone === "ok" ? "border-ok/50 bg-ok-soft" : "border-line bg-panel";
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-lg border p-3 text-sm ${cls}`}>
      {title && <p className={`font-semibold ${tone === "danger" ? "text-danger" : tone === "ok" ? "text-ok" : "text-ink"}`}>{title}</p>}
      <div className="text-ink-2">{children}</div>
    </div>
  );
}

export function NavButtons({ onBack, onNext, nextLabel = "Continue", nextDisabled, children }: { onBack?: () => void; onNext?: () => void; nextLabel?: string; nextDisabled?: boolean; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
      {onBack && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          Back
        </button>
      )}
      {children}
      {onNext && (
        <button type="button" className="btn btn-primary ml-auto" onClick={onNext} disabled={nextDisabled}>
          {nextLabel}
        </button>
      )}
    </div>
  );
}

export function Labeled({ id, label, hint, children }: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / 1024 / 1024).toFixed(2)} MiB`;
}

export { parseGnotInput } from "./lib/phases";
