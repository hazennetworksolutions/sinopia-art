"use client";

import Link from "next/link";
import { useState } from "react";
import { useArtPrefetch } from "@/data/art";
import { isUploadCollection, useCollection, useUploadStatus } from "@/data/hooks";
import { ProvenancePanel } from "../provenance/ProvenancePanel";
import { EmptyState, ErrorState, Skeleton } from "../states";
import { useIdParam } from "../useIdParam";
import { MintCta } from "../mint/MintDay";
import { CreatorRevealPanel } from "../create/CreatorReveal";
import { CollectionHeader } from "./CollectionHeader";
import { Gallery } from "./Gallery";
import { SetCompositionPanel } from "./SetComposition";

type TabId = "set" | "gallery" | "provenance";

const BASE_TABS: { id: TabId; label: string }[] = [
  { id: "gallery", label: "Gallery" },
  { id: "provenance", label: "Provenance" },
];
const UPLOAD_TABS: { id: TabId; label: string }[] = [{ id: "set", label: "The set" }, ...BASE_TABS];

export function CollectionView() {
  const cid = useIdParam("c");
  const { data: c, error, refetch, isPending } = useCollection(cid);
  useArtPrefetch(cid);
  const upload = isUploadCollection(c);
  const status = useUploadStatus(c);
  const [picked, setPicked] = useState<TabId | null>(null);
  const tabs = upload ? UPLOAD_TABS : BASE_TABS;
  // Uploaded collections open on their set composition until the reveal (D8).
  const fallback: TabId = upload && c?.state !== "final" ? "set" : "gallery";
  const tab: TabId = picked && tabs.some((t) => t.id === picked) ? picked : fallback;
  // Mint link hidden for an upload collection that is not ready (T14), or while that is unknown.
  const mintable = !upload || status.data?.ready === true;

  if (!cid) {
    return (
      <div className="wrap py-16">
        <EmptyState title="No collection selected" action={<Link href="/explore/" className="btn btn-ghost btn-sm">Browse collections</Link>} />
      </div>
    );
  }

  return (
    <div className="wrap flex flex-col gap-8 py-10 md:py-14">
      {isPending ? (
        <Skeleton className="h-56" label="Loading collection" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <CollectionHeader c={c} />
          <CreatorRevealPanel c={c} />
          {mintable && (c.state === "minting" || c.state === "scheduled" || c.state === "revealing" || c.state === "closed") && (
            <MintCta c={c} />
          )}
          <div role="tablist" aria-label="Collection sections" className="flex gap-1 border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`panel-${t.id}`}
                type="button"
                onClick={() => setPicked(t.id)}
                className="-mb-px border-b-2 border-transparent px-4 py-3 text-sm text-ink-2 aria-selected:border-accent aria-selected:text-ink"
              >
                {t.label}
              </button>
            ))}
          </div>
          <section role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === "set" ? <SetCompositionPanel c={c} /> : tab === "gallery" ? <Gallery c={c} /> : <ProvenancePanel collection={c} />}
          </section>
        </>
      )}
    </div>
  );
}
