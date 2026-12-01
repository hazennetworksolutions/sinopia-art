"use client";

import { useState } from "react";
import { shortAddress } from "@/chain/format";
import { gnowebUrl } from "@/config/chain";
import { useUsername } from "@/data/hooks";

/** Shows @username from r/sys/users when registered, otherwise a short g1 address with copy. */
export function Address({ address, knownName, link = true }: { address: string; knownName?: string; link?: boolean }) {
  const { data: resolved } = useUsername(knownName ? null : address);
  const name = knownName || resolved || null;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the full address is still in the title.
    }
  };

  const label = name ? `@${name}` : shortAddress(address);
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-sm" title={address}>
      {link && name ? (
        <a className="link" href={gnowebUrl(`/u/${name}`)} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
      ) : (
        <span>{label}</span>
      )}
      <button
        type="button"
        onClick={copy}
        className="rounded p-1 text-muted hover:text-ink"
        aria-label={copied ? "Address copied" : `Copy address ${address}`}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5">
          {copied ? (
            <path d="m3 8.5 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.6" />
          ) : (
            <path d="M5 5V2.5h8.5V11H11M2.5 5H11v8.5H2.5z" fill="none" stroke="currentColor" strokeWidth="1.3" />
          )}
        </svg>
      </button>
    </span>
  );
}
