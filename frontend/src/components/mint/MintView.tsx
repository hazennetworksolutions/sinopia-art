"use client";

import Link from "next/link";
import { currentDrop, endedEmpty } from "@/chain/drops";
import { blocksToDuration, formatInt } from "@/chain/format";
import { UPLOAD_ART_AFTER, UPLOAD_ART_BEFORE } from "@/chain/mintFlow";
import { activePhase, blocksToNextStep, isDutch, nextPhase } from "@/chain/price";
import { isUploadEngine } from "@/chain/upload";
import type { Collection } from "@/chain/schemas";
import { isSoulbound } from "@/chain/schemas";
import { useCollection, useCollections, useEligibility, useHeight, useMintedBy, usePhases, usePrice } from "@/data/hooks";
import { chain } from "@/config/chain";
import { useWallet } from "@/wallet/WalletContext";
import { FairnessBadge, isOperatorDrop, OperatorDropBadge, SoulboundBadge, StatePill } from "../Badges";
import { SafeText } from "../SafeText";
import { EmptyState, ErrorBoundary, ErrorState, Skeleton } from "../states";
import { useIdParam } from "../useIdParam";
import { setLastMint, useLastMint } from "./lastMint";
import { EnginePreview, showPreview } from "./EnginePreview";
import { MintBox } from "./MintBox";
import { MintSuccess } from "./MintSuccess";
import { Countdown, MintDayBar } from "./MintDay";
import { MintWall, showWall } from "./MintWall";
import { PhaseList } from "./PhaseList";
import { FixedPrice, PriceCurve } from "./PriceCurve";
import { RevealGrid } from "./RevealGrid";
import { useWalletStage, WalletGuide } from "./WalletGuide";

function Progress({ c }: { c: Collection }) {
  const ratio = c.maxSupply ? c.minted / c.maxSupply : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-ink-2">Minted</span>
        <span className="font-mono">
          {formatInt(c.minted)} / {formatInt(c.maxSupply)}
        </span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={c.maxSupply}
        aria-valuenow={c.minted}
        aria-label="Mint progress"
      >
        <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${(ratio * 100).toFixed(1)}%` }} />
      </div>
    </div>
  );
}

/** The success panel of a mint that sold the collection out (the mint form is gone by then). */
function LastMintPanel({ c }: { c: Collection }) {
  const last = useLastMint(c.id);
  if (!last) return null;
  return (
    <div className="panel p-5" data-testid="last-mint">
      <MintSuccess c={c} range={last.range} height={last.height} hash={last.hash} onDone={() => setLastMint(c.id, null)} />
    </div>
  );
}

function Sale({ c }: { c: Collection }) {
  const { data: head } = useHeight();
  const phases = usePhases(c.id);
  const { account } = useWallet();
  const addr = account?.address;
  const elig = useEligibility(c.id, addr);
  const mintedBy = useMintedBy(c.id, addr);
  const phase = head && phases.data ? activePhase(phases.data, head) : null;
  const upcoming = head && phases.data ? nextPhase(phases.data, head) : null;
  const shownPhase = phase ?? upcoming ?? phases.data?.at(-1) ?? null;
  const price = usePrice(c.id, head, Boolean(phase));
  const step = phase && head ? blocksToNextStep(phase, head) : null;
  const soldOut = c.minted >= c.maxSupply;

  if (phases.isPending) return <Skeleton className="h-80" label="Loading sale phases" />;
  if (phases.error) return <ErrorState error={phases.error} onRetry={() => void phases.refetch()} />;

  const wallet = addr
    ? {
        mintedBefore: mintedBy.data,
        liveRemaining: elig.data ? (elig.data.eligible ? elig.data.remainingCap : 0) : undefined,
      }
    : undefined;

  return (
    <div className="flex flex-col gap-8">
      <MintDayBar c={c} phases={phases.data} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          {(showWall(c) || showPreview(c)) && (
            <div className={`grid grid-cols-1 gap-6 ${showWall(c) && showPreview(c) ? "sm:grid-cols-2" : ""}`}>
              <MintWall c={c} />
              <EnginePreview c={c} />
            </div>
          )}
          {shownPhase && (
            <div className="panel p-4 sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{phase ? (isDutch(shownPhase) ? "Live price curve" : "Price") : "Next phase"}</h2>
                <p className="font-mono text-xs text-muted">
                  block {head ?? "…"}
                  {step !== null && ` · next step in ${step} blocks (${blocksToDuration(step)})`}
                </p>
              </div>
              {isDutch(shownPhase) ? (
                <PriceCurve phase={shownPhase} head={head} chainPrice={price.data} />
              ) : (
                <FixedPrice phase={shownPhase} head={head} chainPrice={phase === shownPhase ? price.data : undefined} />
              )}
            </div>
          )}
          <PhaseList phases={phases.data} head={head} wallet={wallet} />
        </div>
        <div className="order-first flex flex-col gap-4 lg:order-none">
          {phase && !soldOut ? (
            <ErrorBoundary>
              <MintBox c={c} phase={phase} unitPrice={price.data} />
            </ErrorBoundary>
          ) : (
            <>
              {soldOut && <LastMintPanel c={c} />}
              <div className="panel flex flex-col gap-2 p-5" data-testid="mint-closed">
                <p className="font-semibold">{soldOut ? "Sold out" : upcoming ? "Not open yet" : "The sale has ended"}</p>
                <p className="text-sm text-ink-2">
                  {soldOut
                    ? "Every token has been minted. The reveal follows; this page updates by itself."
                    : upcoming && head
                      ? `Phase ${upcoming.index + 1} opens at block ${upcoming.startHeight}, ${blocksToDuration(upcoming.startHeight - head)} from now. This page switches to the mint form by itself.`
                      : "No more phases are scheduled."}
                </p>
                {upcoming && !soldOut && (
                  <p className="text-sm">
                    Opens in about <Countdown targetHeight={upcoming.startHeight} className="text-lg" />
                  </p>
                )}
                {upcoming && !soldOut && <PrepareWallet />}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * What the reveal section says. Generative engines: the tiles are the chain's
 * own rendering. Uploaded collections: each token holds one of the artist's
 * files, assigned by the reveal, read from the chain or fetched from IPFS and
 * checked against the sha256 on chain.
 */
function RevealNote({ c, head }: { c: Collection; head: number | undefined }) {
  const upload = isUploadEngine(c.engineID);
  const fallback = `If either is late, anyone can finalize after block ${c.revealDeadline}${head ? ` (${blocksToDuration(Math.max(0, c.revealDeadline - head))})` : ""}. This page updates by itself.`;
  if (c.mode === "open") {
    if (c.state !== "final")
      return "Open collection: there are no secrets to reveal. Anyone can finalize now that the sale has ended; this page updates by itself.";
    return upload
      ? `Open collection: the salt was public from launch, so the assignment is final. Each token below holds one of the artist’s uploaded artworks. ${UPLOAD_ART_AFTER}`
      : "Open collection: the salt was public from launch, so the seeds are final. Every tile below is the chain’s own rendering.";
  }
  if (c.state === "final") {
    return upload
      ? `Both secrets are open and the reveal has assigned each token one of the artist’s uploaded artworks; nobody could choose which. ${UPLOAD_ART_AFTER}`
      : "Both secrets are open and the seeds are final. Every tile below is the chain’s own rendering.";
  }
  return upload ? `${UPLOAD_ART_BEFORE} The creator reveals first, then the beacon. ${fallback}` : `The creator reveals first, then the beacon. ${fallback}`;
}

/** For a connected collector: their own tokens of this collection (gallery filter). */
function YourTokensLink({ cid }: { cid: string }) {
  const { account } = useWallet();
  if (!account) return null;
  return (
    <Link href={`/collection/?c=${cid}&mine=1`} className="link self-start text-sm">
      Your tokens in this collection
    </Link>
  );
}

/** Before the sale opens: get the wallet ready now, so mint time is one click. */
function PrepareWallet() {
  const stage = useWalletStage();
  if (stage === "ready") return <p className="text-xs text-ok">✓ Your wallet is connected on the right network.</p>;
  return (
    <div className="mt-2 rounded-lg border border-line bg-ground p-4">
      <p className="eyebrow mb-2">Get ready before it opens</p>
      <WalletGuide stage={stage} />
    </div>
  );
}

/** Without ?c= the page shows the current drop: minting first, then upcoming, then a real sale waiting for its reveal. */
function useCurrentDrop(enabled: boolean): {
  cid: string;
  resolving: boolean;
  error: unknown;
} {
  const all = useCollections();
  if (!enabled) return { cid: "", resolving: false, error: null };
  return {
    cid: currentDrop(all.data, chain.testCollections)?.id ?? "",
    resolving: all.isPending,
    error: all.error,
  };
}

export function MintView() {
  const param = useIdParam("c");
  const drop = useCurrentDrop(!param);
  const cid = param || drop.cid;
  const { data: c, error, refetch, isPending } = useCollection(cid);
  const { data: head } = useHeight();

  if (!cid) {
    if (drop.resolving)
      return (
        <div className="wrap py-14">
          <Skeleton className="h-96" label="Finding the current drop" />
        </div>
      );
    if (drop.error)
      return (
        <div className="wrap py-14">
          <ErrorState error={drop.error} />
        </div>
      );
    return (
      <div className="wrap py-16">
        <EmptyState
          title="No drop is live"
          action={
            <Link href="/explore/" className="btn btn-ghost btn-sm">
              Browse collections
            </Link>
          }
        >
          Nothing is minting, scheduled or revealing right now.
        </EmptyState>
      </div>
    );
  }
  if (isPending)
    return (
      <div className="wrap py-14">
        <Skeleton className="h-96" label="Loading mint" />
      </div>
    );
  if (error)
    return (
      <div className="wrap py-14">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );

  const revealPhase = c.state === "closed" || c.state === "revealing" || c.state === "final";

  return (
    <div className="wrap flex flex-col gap-10 py-10 md:py-14">
      <header className="flex flex-col gap-3">
        <p className="eyebrow">Mint ceremony</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            <SafeText value={c.name} />
          </h1>
          <StatePill state={c.state} minted={c.minted} />
          {!endedEmpty(c) && <FairnessBadge badge={c.badge} />}
          {isOperatorDrop(c.id) && <OperatorDropBadge />}
          {isSoulbound(c) && <SoulboundBadge />}
        </div>
        <Link href={`/collection/?c=${c.id}`} className="link self-start text-sm">
          Collection page
        </Link>
      </header>

      {c.state === "draft" ? (
        <EmptyState title="Not launched yet">The creator is still configuring this collection. Nothing can be minted until it is launched.</EmptyState>
      ) : endedEmpty(c) ? (
        <EmptyState
          title="The sale ended with nothing minted"
          action={
            <Link href="/explore/" className="btn btn-ghost btn-sm">
              Browse collections
            </Link>
          }
        >
          No token was minted, so there is nothing to reveal.
        </EmptyState>
      ) : revealPhase ? (
        <section aria-labelledby="reveal" className="flex flex-col gap-4">
          <LastMintPanel c={c} />
          <h2 id="reveal" className="text-xl font-semibold">
            {c.state === "final" ? "Revealed" : "Waiting for the reveal"}
          </h2>
          <p className="max-w-2xl text-sm text-ink-2">
            <RevealNote c={c} head={head} />
          </p>
          {c.state !== "final" && c.mode !== "open" && head !== undefined && c.revealDeadline > head && (
            <p className="text-sm text-ink-2">
              Fallback opens in about <Countdown targetHeight={c.revealDeadline} />
            </p>
          )}
          <Progress c={c} />
          <RevealGrid c={c} />
          <YourTokensLink cid={c.id} />
        </section>
      ) : (
        <Sale c={c} />
      )}
    </div>
  );
}
