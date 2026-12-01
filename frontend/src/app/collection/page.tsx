import type { Metadata } from "next";
import { Suspense } from "react";
import { CollectionView } from "@/components/collection/CollectionView";
import { Skeleton } from "@/components/states";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.collection);

export default function CollectionPage() {
  return (
    <Suspense fallback={<div className="wrap py-14"><Skeleton className="h-56" label="Loading collection" /></div>}>
      <CollectionView />
    </Suspense>
  );
}
