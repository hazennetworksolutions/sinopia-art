"use client";

import Link from "next/link";
import { useState } from "react";
import type { Collection } from "@/chain/schemas";
import { useTokenArtView } from "@/data/art";
import { useCards } from "@/data/hooks";
import { useWallet } from "@/wallet/WalletContext";
import { ChainArt } from "../Art";

const SHOWN = 12;

/**
 * The tile's front: the sinopia, a red-ochre underdrawing of the panel
 * (the brand mark's lunette), as a fresco shows before the painting.
 */
function Underdrawing({ tid, mine }: { tid: string; mine: boolean }) {
  return (
    <div className="flip-face art-frame flex flex-col items-center justify-center gap-1.5">
      <svg aria-hidden="true" viewBox="0 0 40 40" className="h-10 w-10">
        <path d="M11 33V19a9 9 0 0 1 18 0v14Z" fill="none" stroke="var(--sinopia)" strokeWidth="1.3" strokeDasharray="2.5 2.5" strokeLinejoin="round" />
        <path d="M8 33h24" stroke="var(--sinopia)" strokeWidth="1" strokeLinecap="round" opacity="0.6" />
      </svg>
      <span className="font-mono text-xs text-muted">#{tid}</span>
      {mine && <span className="pill border-accent/60 text-[10px] text-accent">yours</span>}
      <span className="sr-only">Token {tid}, not revealed yet</span>
    </div>
  );
}

function Tile({ c, tid, index, mine, hold }: { c: Collection; tid: string; index: number; mine: boolean; hold: boolean }) {
  const revealed = c.state === "final";
  const art = useTokenArtView(c, tid, { enabled: revealed });
  // Uploaded art that could not be verified (mismatch / invalid / unavailable) flips to its problem panel, never an endless back face.
  const problem = art.upload && (art.upload.phase === "mismatch" || art.upload.phase === "invalid" || art.upload.phase === "unavailable");
  const flipped = !hold && revealed && (Boolean(art.uri) || Boolean(problem) || Boolean(art.error));
  return (
    <li className={`flip aspect-square ${mine ? "rounded-xl ring-2 ring-accent/70 ring-offset-2 ring-offset-ground" : ""}`} data-flipped={flipped}>
      <div className="flip-inner" style={{ transitionDelay: hold ? "0ms" : `${index * 140}ms` }}>
        <Underdrawing tid={tid} mine={mine} />
        <Link href={`/token/?c=${c.id}&t=${tid}`} className="flip-face back block" tabIndex={flipped ? 0 : -1} aria-hidden={!flipped}>
          <ChainArt uri={art.uri} check={art.check} upload={art.upload} label={`${c.name} #${tid}${mine ? " (yours)" : ""}`} className="h-full" />
        </Link>
      </div>
    </li>
  );
}

/**
 * The reveal ceremony: up to twelve tokens, the connected wallet's first,
 * shown as their underdrawing until the Final state lands, then turned over
 * one after another. "Replay the reveal" turns them back and over again.
 */
export function RevealGrid({ c }: { c: Collection }) {
  const { account } = useWallet();
  const cards = useCards(c);
  const [hold, setHold] = useState(false);
  const me = account?.address;
  // The first page of cards carries owners: the visitor's own tokens lead the grid.
  const firstPage = cards.data?.pages[0] ?? [];
  const mine = me ? firstPage.filter((k) => k.owner === me).map((k) => k.tid) : [];
  const n = Math.min(SHOWN, c.minted);
  const rest = Array.from({ length: c.minted }, (_, i) => String(i + 1)).filter((t) => !mine.includes(t));
  const tids = [...mine, ...rest].slice(0, n);
  const mineSet = new Set(mine);
  const replay = () => {
    setHold(true);
    setTimeout(() => setHold(false), 900);
  };
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6" aria-live="polite">
        {tids.map((tid, i) => (
          <Tile key={tid} c={c} tid={tid} index={i} mine={mineSet.has(tid)} hold={hold} />
        ))}
      </ul>
      {c.state === "final" && (
        <div className="flex flex-wrap gap-3">
          <Link href={`/collection/?c=${c.id}`} className="btn btn-primary btn-sm">
            See all {c.minted}
          </Link>
          <Link href={`/token/?c=${c.id}&t=${tids[0] ?? "1"}`} className="btn btn-ghost btn-sm">
            Verify a token
          </Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={replay} disabled={hold}>
            Replay the reveal
          </button>
        </div>
      )}
    </div>
  );
}
