import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/states";

// Next.js adds <meta name="robots" content="noindex"> to the 404 page itself; nginx serves it with status 404.
export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="wrap py-20">
      <EmptyState
        title="Nothing at this address"
        action={
          <Link href="/" className="btn btn-ghost btn-sm">
            Back home
          </Link>
        }
      >
        The page you followed does not exist on this site.
      </EmptyState>
    </div>
  );
}
