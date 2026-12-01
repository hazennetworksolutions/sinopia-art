import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/states";
import { StudioView } from "@/components/studio/StudioView";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.studio);

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="wrap py-14"><Skeleton className="h-96" label="Loading Studio" /></div>}>
      <StudioView />
    </Suspense>
  );
}
