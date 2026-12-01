"use client";

import { formatInt } from "@/chain/format";
import type { Collection, SetComposition as Composition, UploadStatus, UploadStore } from "@/chain/schemas";
import { formatBytes, oddsLabel, storeIdOf } from "@/chain/upload";
import { chain, gnowebUrl } from "@/config/chain";
import { useIpfsProbe, useSetComposition, useUploadStatus, useUploadStore, type IpfsProbe } from "@/data/hooks";
import { SafeText } from "../SafeText";
import { ErrorState, Skeleton } from "../states";
import { TierChip } from "../TierChip";

/**
 * The "drop table" of an uploaded collection (D8 "CS case"): before Final
 * the site shows how many slots each creator tier holds and the odds per
 * token, never the artworks themselves. The set is sealed on chain before
 * the sale, so these numbers cannot change.
 */

const REASON_TEXT: Record<string, string> = {
  "no-store": "No artwork store is named in this collection's parameters.",
  "store-not-sealed": "The artwork store is not sealed yet, so its files could still change.",
  unbound: "The artwork store is not bound to this collection.",
  "bound-elsewhere": "This artwork store is bound to a different collection.",
  "supply-mismatch": "The collection's supply does not equal the number of slots in the artwork set.",
};

export function NotReadyWarning({ status }: { status: UploadStatus }) {
  return (
    <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-4 text-sm text-danger">
      <p className="font-semibold">Not ready — do not mint</p>
      <p className="mt-1">
        {REASON_TEXT[status.reason] ?? "The artwork set is not locked to this collection."} Other clients could still let you mint, but
        nothing guarantees which artwork a token would show.
      </p>
    </div>
  );
}

/** The drop table could not be read: the odds are unknown, so minting stays off (upload review M1). */
export function OddsUnavailableWarning({ onRetry }: { onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-4 text-sm text-danger" data-testid="odds-unavailable">
      <p className="font-semibold">Odds unavailable — do not mint</p>
      <p className="mt-1">
        The set composition (how many tokens each tier and trait holds) could not be read from the chain right now. This site does not offer the
        mint until you can see the odds.
      </p>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm mt-3" onClick={onRetry}>
          Check again
        </button>
      )}
    </div>
  );
}

/**
 * Pre-sale IPFS check (upload review L2): a live check by this site, not a chain
 * claim — the chain stores each file's sha256 and CID but cannot know whether
 * anyone still serves the file.
 */
export function IpfsProbeNote({ probe, pending }: { probe: IpfsProbe | undefined; pending: boolean }) {
  if (pending) return <p className="text-xs text-muted">Checking that a sample of the IPFS files can be fetched…</p>;
  if (!probe || probe.checked === 0) return null;
  const bad = probe.unreachable + probe.mismatched;
  if (bad === 0) {
    return (
      <p className="text-xs text-muted" data-testid="ipfs-probe">
        IPFS: {probe.verified} of {probe.checked} sampled files ({probe.total} in the set) fetched now and matched their on-chain sha256 — a live
        check by this site; the chain cannot check availability.
      </p>
    );
  }
  return (
    <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-4 text-sm text-danger" data-testid="ipfs-probe">
      <p className="font-semibold">Some IPFS files of this set are missing or wrong</p>
      <p className="mt-1">
        Of {probe.checked} sampled files ({probe.total} on IPFS in the set){probe.unreachable ? `, ${probe.unreachable} could not be fetched from any configured gateway` : ""}
        {probe.mismatched ? `, ${probe.mismatched} did not match the sha256 stored on chain` : ""}. Tokens assigned those artworks would show no
        image after the reveal. The chain cannot check this — IPFS availability depends on whoever pins the files.
      </p>
    </div>
  );
}

function TierRows({ comp }: { comp: Composition }) {
  const total = comp.slots;
  // Highest tier first: the realm orders tiers low → high; artworks without a tier last.
  const rows = [...comp.tiers].reverse();
  if (comp.untiered.slots > 0) rows.push({ name: "No tier", slots: comp.untiered.slots, artworks: comp.untiered.artworks });
  const max = Math.max(1, ...rows.map((r) => r.slots));
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Slots and odds per creator tier</caption>
      <thead>
        <tr className="text-left">
          <th scope="col" className="eyebrow pb-2 font-normal">Tier</th>
          <th scope="col" className="eyebrow pb-2 font-normal">Artworks</th>
          <th scope="col" className="eyebrow pb-2 text-right font-normal">Tokens</th>
          <th scope="col" className="eyebrow pb-2 text-right font-normal">Odds per token</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((t) => (
          <tr key={t.name}>
            <th scope="row" className="py-2.5 pr-3 text-left font-normal">
              <span className="flex flex-col gap-1.5">
                <SafeText value={t.name} className="font-semibold" />
                <span aria-hidden="true" className="h-1 rounded-full bg-raised">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, (t.slots / max) * 100)}%` }} />
                </span>
              </span>
            </th>
            <td className="py-2.5 pr-3 font-mono text-xs text-ink-2">{t.artworks ? formatInt(t.artworks) : "—"}</td>
            <td className="py-2.5 pr-3 text-right font-mono text-xs">
              {formatInt(t.slots)} <span className="text-muted">/ {formatInt(total)}</span>
            </td>
            <td className={`py-2.5 text-right font-mono text-xs ${t.slots / total < 0.05 ? "text-accent" : "text-ink-2"}`}>{oddsLabel(t.slots, total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TraitBreakdown({ comp }: { comp: Composition }) {
  const types = Object.entries(comp.traits);
  if (types.length === 0) return null;
  return (
    <details className="group rounded-lg border border-line p-3">
      <summary className="cursor-pointer text-sm text-ink-2">Trait values in the set</summary>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {types.map(([type, values]) => (
          <div key={type}>
            <p className="eyebrow">
              <SafeText value={type} />
            </p>
            <ul className="mt-1 flex flex-col gap-0.5 text-sm">
              {Object.entries(values)
                .sort((a, b) => a[1] - b[1])
                .map(([value, n]) => (
                  <li key={value} className="flex justify-between gap-3">
                    <SafeText value={value} />
                    <span className="font-mono text-xs text-muted">{oddsLabel(n, comp.slots)}</span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

function StoreLine({ store }: { store: UploadStore }) {
  const parts = [`${formatInt(store.artworks)} artwork${store.artworks === 1 ? "" : "s"}`];
  if (store.onchainN) parts.push(`${formatInt(store.onchainN)} stored on chain (${formatBytes(store.onchainBytes)})`);
  if (store.ipfsN) parts.push(`${formatInt(store.ipfsN)} on IPFS, sha256-locked`);
  return (
    <p className="text-xs text-muted">
      Artwork store #{store.id} · {parts.join(" · ")} ·{" "}
      {store.sealed ? (
        <>sealed{store.sealedHeight ? <> at block <span className="font-mono">{formatInt(store.sealedHeight)}</span></> : null}</>
      ) : (
        <span className="text-danger">not sealed</span>
      )}
      {chain.realms.assets && (
        <>
          {" · "}
          <a className="link" href={gnowebUrl(chain.realms.assets)} target="_blank" rel="noopener noreferrer">
            assets realm on gno.land
          </a>
        </>
      )}
    </p>
  );
}

export function SetCompositionPanel({ c }: { c: Collection }) {
  const comp = useSetComposition(c);
  const status = useUploadStatus(c);
  const storeID = status.data?.store || storeIdOf(c.params) || undefined;
  const store = useUploadStore(storeID);
  const final = c.state === "final";
  const probe = useIpfsProbe(c, storeID);

  return (
    <div className="flex flex-col gap-5">
      {status.data && !status.data.ready && <NotReadyWarning status={status.data} />}
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg font-semibold">The set</h3>
        <TierChip source="creator" />
      </div>
      <p className="max-w-2xl text-sm text-ink-2">
        {final
          ? "Each token was matched to one artwork by a shuffle keyed with the revealed salt. These are the sealed set's planned odds; the gallery shows what each token got."
          : "The slots each tier holds and the odds for every token. The reveal decides which token gets which artwork; artworks are shown after it."}
      </p>
      {comp.isPending ? (
        <Skeleton className="h-48" label="Loading the set composition" />
      ) : comp.error ? (
        final ? <ErrorState error={comp.error} onRetry={() => void comp.refetch()} compact /> : <OddsUnavailableWarning onRetry={() => void comp.refetch()} />
      ) : (
        <>
          <TierRows comp={comp.data} />
          <TraitBreakdown comp={comp.data} />
        </>
      )}
      {store.data && <StoreLine store={store.data} />}
      {!final && <IpfsProbeNote probe={probe.data} pending={probe.isFetching && !probe.data} />}
      <p className="text-xs text-muted">
        The files are public on chain / IPFS and the sealed store cannot be edited. Tiers are the creator&rsquo;s own labels, not
        computed rarity.
      </p>
    </div>
  );
}
