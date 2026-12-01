import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/states";
import { TokenView } from "@/components/token/TokenView";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.token);

export default function TokenPage() {
  return (
    <Suspense fallback={<div className="wrap py-14"><Skeleton className="aspect-square max-w-xl" label="Loading token" /></div>}>
      <TokenView />
    </Suspense>
  );
}
