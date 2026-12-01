"use client";

import { createContext, useContext } from "react";
import type { Pinner } from "@/chain/pinning";
import type { CollectionSpec } from "@/chain/uploadTx";
import type { Draft } from "./lib/draft";
import type { VerifyResult } from "./lib/gateway";

/** The upload wizard's steps. */
export const STEPS = [
  { id: "kind", label: "Kind" },
  { id: "storage", label: "Storage" },
  { id: "files", label: "Files" },
  { id: "traits", label: "Traits & tiers" },
  { id: "summary", label: "Summary" },
  { id: "upload", label: "Upload" },
  { id: "verify", label: "IPFS check" },
  { id: "seal", label: "Seal" },
  { id: "collection", label: "Collection" },
  { id: "launch", label: "Launch" },
  { id: "after", label: "Sale & reveal" },
] as const;

/** The generative wizard's steps: an engine draws every token, so nothing is uploaded or sealed. */
export const GEN_STEPS = [
  { id: "kind", label: "Kind" },
  { id: "engine", label: "Engine" },
  { id: "collection", label: "Collection" },
  { id: "launch", label: "Launch" },
  { id: "after", label: "Sale & reveal" },
] as const;

export type StepId = (typeof STEPS)[number]["id"] | (typeof GEN_STEPS)[number]["id"];
export type WizardKind = "upload" | "generative";

/** The engine of a generative collection, its encoded params and the supply. */
export interface GenerativeChoice {
  engineID: string;
  params: string;
  maxSupply: number;
}

/** Step number shown in each step's header ("Step 3"). */
export function stepNumber(kind: WizardKind, id: StepId): number {
  const list: readonly { id: StepId }[] = kind === "generative" ? GEN_STEPS : STEPS;
  return list.findIndex((s) => s.id === id) + 1;
}

/**
 * Wizard state. Lives in memory only: no draft, key, store id or secret is
 * written to browser storage. The chain is the record of progress, so a
 * reload resumes from a store / collection id plus the same files.
 */
export interface Wizard {
  kind: WizardKind;
  setKind: (k: WizardKind) => void;
  gen: GenerativeChoice;
  setGen: (g: GenerativeChoice) => void;
  draft: Draft;
  setDraft: (d: Draft | ((d: Draft) => Draft)) => void;
  storeId: string;
  setStoreId: (id: string) => void;
  sealed: boolean;
  setSealed: (b: boolean) => void;
  /** Gateway verification per artwork sha256 (this session). */
  verified: Record<string, VerifyResult>;
  setVerified: (f: (v: Record<string, VerifyResult>) => Record<string, VerifyResult>) => void;
  collection: CollectionSpec;
  setCollection: (c: CollectionSpec) => void;
  cid: string;
  setCid: (cid: string) => void;
  /** Creator secret (memory only; the artist downloads it before Launch). */
  secret: string;
  setSecret: (s: string) => void;
  pinner: Pinner | null;
  setPinner: (p: Pinner | null) => void;
  strip: boolean;
  setStrip: (b: boolean) => void;
  go: (s: StepId) => void;
}

export const WizardCtx = createContext<Wizard | null>(null);

export function useWizard(): Wizard {
  const w = useContext(WizardCtx);
  if (!w) throw new Error("useWizard outside the create wizard");
  return w;
}
