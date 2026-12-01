"use client";

import { useState } from "react";
import { BRAND } from "@/config/brand";

/** An X (Twitter) compose link; nothing is sent until the visitor posts it there. */
export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

/** The canonical public URL of a site path ("/token/?c=1&t=7"). */
export function shareUrl(path: string): string {
  return new URL(path, BRAND.siteUrl).toString();
}

/** "Share on X" and "Copy link" for a page of this site. */
export function ShareButtons({ path, text }: { path: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const url = shareUrl(path);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <a className="btn btn-ghost btn-sm" href={xIntentUrl(text, url)} target="_blank" rel="noopener noreferrer">
        Share on X
      </a>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy()} aria-live="polite">
        {copied ? "Link copied" : "Copy link"}
      </button>
    </span>
  );
}
