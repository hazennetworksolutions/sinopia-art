"use client";

import { useId } from "react";
import { STORAGE_EXPLAINER, STORAGE_LABEL, type StorageBadgeKind } from "@/chain/upload";

/**
 * Where a collection's (or a token's) art lives (design §9). The label is
 * computed by the upload adapter from what the sealed store holds; generative
 * engines are "computed" without a read. An explainer opens on hover and on
 * keyboard focus.
 */

const TONE: Record<StorageBadgeKind, string> = {
  computed: "border-ok/50 text-ok",
  onchain: "border-ok/50 text-ok",
  ipfs: "border-accent/50 text-accent",
  mixed: "border-accent/50 text-accent",
  unbound: "border-danger/60 text-danger",
};

function Icon({ kind }: { kind: StorageBadgeKind }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.2, strokeLinejoin: "round" as const };
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3">
      {kind === "computed" ? (
        <path d="M4 3 1.5 6 4 9M8 3l2.5 3L8 9" {...common} />
      ) : kind === "onchain" ? (
        <path d="M2 4.5h3v3H2zM7 4.5h3v3H7zM5 6h2" {...common} />
      ) : kind === "unbound" ? (
        <path d="M6 1.5 11 10.5H1L6 1.5ZM6 5v2.5M6 9v.2" {...common} />
      ) : (
        <path d="M6 1.2 10.2 3.6v4.8L6 10.8 1.8 8.4V3.6Z M6 6v4.8M6 6l4.2-2.4M6 6 1.8 3.6" {...common} />
      )}
    </svg>
  );
}

interface Props {
  kind: StorageBadgeKind | undefined;
  /** Extra line for the explainer, e.g. "10 files · 61 KB on chain". */
  detail?: string;
  /** Mixed collections: "n on-chain · m IPFS" next to the label. */
  counts?: { onchain: number; ipfs: number };
  /** Inside a link (cards): no focus stop of its own, the explainer is the title. */
  inert?: boolean;
  /**
   * "computed" only: the engine record is not reviewed by the platform. An
   * unreviewed adapter can serve any public file (e.g. an artist's stored
   * SVG) through core, so the badge says so (upload review I3).
   */
  unreviewed?: boolean;
}

export function StorageBadge(props: Props) {
  const badge = <StorageBadgeOnly {...props} />;
  if (props.kind !== "computed" || !props.unreviewed) return badge;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {badge}
      <span
        className="pill border-line-strong text-muted"
        title="The platform has not reviewed this engine. The art is computed on chain by its code, which you can read on the engine page."
        data-testid="unreviewed-engine"
      >
        unreviewed engine
      </span>
    </span>
  );
}

function StorageBadgeOnly({ kind, detail, counts, inert = false }: Props) {
  const id = useId();
  if (!kind) return <span className="pill text-muted" aria-busy="true">storage…</span>;
  const label = kind === "mixed" && counts ? `${STORAGE_LABEL.mixed} · ${counts.onchain} on-chain · ${counts.ipfs} IPFS` : STORAGE_LABEL[kind];
  const explainer = detail ? `${STORAGE_EXPLAINER[kind]} ${detail}` : STORAGE_EXPLAINER[kind];

  if (inert) {
    return (
      <span className={`pill ${TONE[kind]}`} title={explainer} data-storage={kind}>
        <Icon kind={kind} />
        {label}
        <span className="sr-only">. {explainer}</span>
      </span>
    );
  }
  return (
    <span className="group relative inline-flex" data-storage={kind}>
      <span tabIndex={0} aria-describedby={id} className={`pill cursor-help ${TONE[kind]} focus-visible:outline-2 focus-visible:outline-accent`}>
        <Icon kind={kind} />
        {label}
      </span>
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none invisible absolute left-0 top-full z-20 mt-2 w-72 rounded-lg border border-line bg-raised p-3 text-xs leading-relaxed text-ink-2 opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        <span className="block font-semibold text-ink">{STORAGE_LABEL[kind]}</span>
        {explainer}
      </span>
    </span>
  );
}
