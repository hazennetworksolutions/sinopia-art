import type { Metadata } from "next";
import { Suspense } from "react";
import { MintView } from "@/components/mint/MintView";
import { Skeleton } from "@/components/states";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.mint);

export default function MintPage() {
  return (
    <Suspense fallback={<div className="wrap py-14"><Skeleton className="h-96" label="Loading mint" /></div>}>
      <MintView />
    </Suspense>
  );
}
