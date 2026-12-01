"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { BRAND } from "@/config/brand";
import { chain } from "@/config/chain";
import { ThemeToggle } from "./ThemeToggle";
import { WalletButton } from "./WalletButton";

const NAV = [
  { href: "/explore/", label: "Explore" },
  { href: "/mint/", label: "Live drop" },
  { href: "/studio/", label: "Studio" },
  { href: "/create/", label: "Create" },
  { href: "/me/", label: "Profile" },
];

/**
 * The Sinopia mark (brand kit `logo/sinopia-mark-small`): a gold lunette, the finished work, over the red
 * contour drawn first, the sinopia. The red is cut around the gold so both layers read at 28 px.
 */
export function Logo() {
  const mask = `sinopia-ud-${useId().replace(/:/g, "")}`;
  return (
    <svg aria-hidden="true" viewBox="0.6 0.4 30 30" className="h-7 w-7">
      <mask id={mask} maskUnits="userSpaceOnUse" x="-4" y="-4" width="40" height="40">
        <rect x="-4" y="-4" width="40" height="40" fill="#fff" />
        <path d="M11 28V16a8 8 0 0 1 16 0v12Z" fill="#000" stroke="#000" strokeWidth="2.6" strokeLinejoin="round" />
      </mask>
      <g mask={`url(#${mask})`} fill="none" stroke="var(--sinopia)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 24V12a8 8 0 0 1 16 0v12Z" strokeWidth="2.4" />
      </g>
      <path d="M11 28V16a8 8 0 0 1 16 0v12Z" fill="var(--accent)" />
    </svg>
  );
}

/** The hand-drawn lowercase wordmark (brand kit `logo/sinopia-wordmark`); never re-set in a font. */
export function Wordmark() {
  return (
    <svg aria-hidden="true" viewBox="0 9 136 46" className="h-[1.375rem] w-auto">
      <g fill="none" stroke="var(--ink)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13.33 22.13A6.5 5 0 1 0 8 30a6.5 5 0 1 1-5.33 7.87" />
        <path d="M21 20v20" />
        <path d="M28 20v20m0-11a9 9 0 0 1 18 0v11" />
        <circle cx="62.5" cy="30" r="10" />
        <path d="M79.5 20v32" />
        <circle cx="89.5" cy="30" r="10" />
        <path d="M106 20v20" />
        <circle cx="122.5" cy="30" r="10" />
        <path d="M132.5 20v20" />
      </g>
      <circle cx="21" cy="13.4" r="2.5" fill="var(--sinopia)" />
      <circle cx="106" cy="13.4" r="2.5" fill="var(--sinopia)" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ground/85 backdrop-blur">
      <div className="wrap flex h-16 items-center gap-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight" aria-label={`${BRAND.name} home`}>
          <Logo />
          <Wordmark />
        </Link>
        <span className="pill hidden sm:inline-flex" title={`Chain id ${chain.chainId}`}>
          {chain.label}
        </span>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className="rounded-full px-3 py-2 text-sm text-ink-2 hover:text-ink aria-[current=page]:text-accent"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-2">
          <div className="hidden sm:block">
            <WalletButton />
          </div>
          <ThemeToggle />
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4">
              <path d={open ? "M5 5l10 10M15 5 5 15" : "M3 6h14M3 10h14M3 14h14"} stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-line md:hidden">
          <div className="wrap flex flex-col gap-1 py-3">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={isActive(n.href) ? "page" : undefined}
                className="rounded-lg px-3 py-3 text-base text-ink-2 hover:bg-panel aria-[current=page]:text-accent"
              >
                {n.label}
              </Link>
            ))}
            <div className="px-3 pt-2 sm:hidden">
              <WalletButton />
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
