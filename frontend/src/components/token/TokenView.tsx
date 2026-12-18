"use client";

import Link from "next/link";
import { gnoString } from "@/chain/gnoValue";
import { qevalUrl } from "@/chain/rpc";
import { chain, gnowebUrl } from "@/config/chain";
import { useArtPrefetch, useTokenArtView } from "@/data/art";
import { realms } from "@/chain/realms";
import { isSoulbound } from "@/chain/schemas";
import {
  isUploadCollection,
  useCollection,
  useEngine,
  useHeight,
  useHistory,
  useTokenArtwork,
  useTokenDetail,
  useTraitCounts,
} from "@/data/hooks";
import { Address } from "../Address";
import { ART_CHECK_TEXT, ChainArt } from "../Art";
import { FairnessBadge, isOperatorDrop, OperatorDropBadge, SoulboundBadge } from "../Badges";
import { ShareButtons } from "../Share";
import { shareTagline } from "../shareText";
import { ProvenancePanel } from "../provenance/ProvenancePanel";
import { SafeText } from "../SafeText";
import { EmptyState, ErrorBoundary, ErrorState, Skeleton } from "../states";
import { useIdParam } from "../useIdParam";
import { MarketBox } from "./MarketBox";
import { PatinaTimeline } from "./PatinaTimeline";
import { TraitTable } from "./TraitTable";
import { GatewayPrivacyNote, UploadArtCaption, UploadTokenHeading, uploadTraitRows } from "./UploadTokenInfo";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="eyebrow">{title}</h2>
      <ErrorBoundary>{children}</ErrorBoundary>
    </section>
  );
}

export function TokenView() {
  const cid = useIdParam("c");
  const tid = useIdParam("t");
  const collection = useCollection(cid);
  const c = collection.data;
  useArtPrefetch(cid);
  const art = useTokenArtView(c, tid, { priority: 0 });
  const { traits, state, owner, listing } = useTokenDetail(cid, tid);
  const counts = useTraitCounts(c);
  const engine = useEngine(c?.engineID);
  const { data: head } = useHeight();
  const history = useHistory(cid, tid, head);
  const upload = isUploadCollection(c);
  const artwork = useTokenArtwork(c, tid);
  const revealedArtwork = artwork.data?.revealed ? artwork.data : undefined;
  // Uploaded tokens: real trait names from the adapter (core.TokenTraits only has fixed slots).
  const traitRows = upload && revealedArtwork ? uploadTraitRows(revealedArtwork) : traits.data;

  if (!cid || !tid) {
    return (
      <div className="wrap py-16">
        <EmptyState title="No token selected" action={<Link href="/explore/" className="btn btn-ghost btn-sm">Browse collections</Link>} />
      </div>
    );
  }
  if (collection.error) return <div className="wrap py-16"><ErrorState error={collection.error} onRetry={() => void collection.refetch()} /></div>;
  if (art.error) return <div className="wrap py-16"><ErrorState error={art.error} onRetry={art.refetch} /></div>;

  const label = c ? `${c.name} #${tid}` : `Token #${tid}`;

  return (
    <div className="wrap flex flex-col gap-12 py-10 md:py-14">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
        <div className="flex flex-col gap-3">
          <ChainArt uri={art.uri} check={art.check} upload={art.upload} label={label} className="rounded-[14px]" loadingNote="Drawing the artwork from on-chain inputs…" />
          {upload ? (
            <>
              <UploadArtCaption cid={cid} tid={tid} state={art.upload} gateways={realms.mediaGateways()} />
              {revealedArtwork?.kind === "ipfs" && <GatewayPrivacyNote gateways={realms.mediaGateways()} />}
            </>
          ) : (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className={art.check === "mismatch" ? "text-danger" : undefined} aria-live="polite">
              {art.check === "chain" ? `Artwork read from core.TokenURI on ${chain.chainId}` : `${ART_CHECK_TEXT[art.check]} (core.TokenURI on ${chain.chainId})`}
            </span>
            <a className="link" href={qevalUrl(chain.realms.core, `TokenURI(${gnoString(cid)}, ${gnoString(tid)})`)} target="_blank" rel="noopener noreferrer">
              raw query
            </a>
            <a className="link" href={gnowebUrl(`${chain.realms.gallery}:c/${cid}/t/${tid}`)} target="_blank" rel="noopener noreferrer">
              View on gno.land
            </a>
          </p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          {c ? (
            <div className="flex flex-col gap-2">
              <Link href={`/collection/?c=${c.id}`} className="link self-start text-sm">
                <SafeText value={c.name} />
              </Link>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">#{tid}</h1>
              <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
                <span>
                  owned by {owner.data ? <Address address={owner.data} /> : <Skeleton className="inline-block h-4 w-24 align-middle" />}
                </span>
                <FairnessBadge badge={c.badge} />
                {isOperatorDrop(c.id) && <OperatorDropBadge />}
                {isSoulbound(c) && <SoulboundBadge />}
              </div>
              <div>
                <ShareButtons
                  path={`/token/?c=${c.id}&t=${tid}`}
                  cardPath={c.state === "final" ? `/s/${c.id}/${tid}/` : undefined}
                  text={`${c.name} #${tid} on Sinopia: ${shareTagline(c)}`}
                />
              </div>
              {state.data?.firstOwner && owner.data && state.data.firstOwner !== owner.data && (
                <p className="text-sm text-ink-2">
                  first owner <Address address={state.data.firstOwner} />
                </p>
              )}
              {upload && <UploadTokenHeading artwork={revealedArtwork} final={c.state === "final"} />}
            </div>
          ) : (
            <Skeleton className="h-24" label="Loading token" />
          )}

          {c && <MarketBox c={c} tid={tid} owner={owner.data} listing={listing.data} />}

          <Section title="Traits">
            {traitRows ? (
              <TraitTable traits={traitRows} counts={counts.data} tierSource={upload ? "creator" : "engine"} />
            ) : traits.isPending ? (
              <Skeleton className="h-40" />
            ) : traits.error ? (
              <ErrorState error={traits.error} compact />
            ) : null}
          </Section>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-2">
        <Section title="Patina · holding history">
          {state.isPending ? (
            <Skeleton className="h-40" />
          ) : state.error ? (
            <ErrorState error={state.error} compact />
          ) : (
            <PatinaTimeline state={state.data} head={head} history={history.data} historyPending={history.isPending && Boolean(head)} living={engine.data?.manifest.living ?? false} />
          )}
        </Section>
        <Section title="Provenance">
          {c ? (
            <ProvenancePanel
              collection={c}
              token={art.uri ? { tid, displayedUri: art.uri } : undefined}
              uploadToken={upload ? { tid, artwork: revealedArtwork, displayed: art.upload?.media } : undefined}
            />
          ) : (
            <Skeleton className="h-40" />
          )}
        </Section>
      </div>
    </div>
  );
}
