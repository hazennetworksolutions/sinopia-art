import type { Metadata } from "next";
import { WriteEngine } from "@/components/studio/WriteEngine";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.studioWrite);

export default function WriteEnginePage() {
  return <WriteEngine />;
}
