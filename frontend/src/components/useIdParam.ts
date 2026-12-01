"use client";

import { useSearchParams } from "next/navigation";

/** Numeric id from the query string (?c=1&t=42); "" when missing or malformed. */
export function useIdParam(name: string): string {
  const v = useSearchParams().get(name) ?? "";
  return /^\d{1,9}$/.test(v) ? v : "";
}
