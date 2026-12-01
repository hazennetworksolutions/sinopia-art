import type { Metadata } from "next";
import { ExploreView } from "@/components/collection/ExploreView";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.explore);

export default function ExplorePage() {
  return <ExploreView />;
}
