"use client";

import Link from "next/link";
import { ErrorState } from "./states";

/** Shared body for every route segment's error.tsx. */
export function RouteError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap flex flex-col gap-4 py-16">
      <ErrorState error={error} onRetry={reset} />
      <p className="text-center text-sm text-muted">
        <Link href="/" className="link">
          Back to the home page
        </Link>
      </p>
    </div>
  );
}
