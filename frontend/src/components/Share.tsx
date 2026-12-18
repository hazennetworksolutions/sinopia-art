"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/config/brand";

/** An X (Twitter) compose link; nothing is sent until the visitor posts it there. */
export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
}

/** The canonical public URL of a site path ("/token/?c=1&t=7"). */
export function shareUrl(path: string): string {
  return new URL(path, BRAND.siteUrl).toString();
}

/**
 * "Share on X" and "Copy link" for a page of this site. With cardPath (a share page the
 * build wrote, e.g. "/s/1/6/", whose preview shows the token itself) the links use that
 * page once a HEAD request finds it; otherwise they use path.
 */
export function ShareButtons({ path, text, cardPath }: { path: string; text: string; cardPath?: string }) {
  const [copied, setCopied] = useState(false);
  // The card page that a HEAD request found; it applies only while cardPath still names it.
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!cardPath) return;
    let live = true;
    fetch(cardPath, { method: "HEAD", cache: "no-store" })
      .then((r) => {
        if (live && r.ok && (r.headers.get("content-type") ?? "").includes("text/html")) setFound(cardPath);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [cardPath]);
  const url = shareUrl(cardPath && found === cardPath ? cardPath : path);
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
