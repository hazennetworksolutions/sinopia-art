import type { Metadata } from "next";
import { EnginesSection } from "@/components/home/EnginesSection";
import { Hero } from "@/components/home/Hero";
import { HowItWorks } from "@/components/home/HowItWorks";
import { LiveDrop } from "@/components/home/LiveDrop";
import { Principles } from "@/components/home/Principles";
import { PAGES, pageMetadata } from "@/config/seo";

export const metadata: Metadata = pageMetadata(PAGES.home);

export default function HomePage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <LiveDrop />
      <EnginesSection />
      <Principles />
    </>
  );
}
