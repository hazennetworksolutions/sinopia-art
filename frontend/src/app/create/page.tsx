import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateWizard } from "@/components/create/CreateWizard";
import { Skeleton } from "@/components/states";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.create);

export default function CreatePage() {
  return (
    <Suspense fallback={<div className="wrap py-14"><Skeleton className="h-96" label="Loading" /></div>}>
      <CreateWizard />
    </Suspense>
  );
}
