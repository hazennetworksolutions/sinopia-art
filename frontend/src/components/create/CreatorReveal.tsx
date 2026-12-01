"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { blocksToDuration } from "@/chain/format";
import { creatorUntil, isUrgent, revealDuty, type RevealDuty } from "@/chain/revealDuty";
import type { Collection } from "@/chain/schemas";
import { planFinalize, planRevealCreatorSecret } from "@/chain/uploadTx";
import { useWallet } from "@/wallet/WalletContext";
import { TxStatus } from "../TxStatus";
import { CalendarButton } from "../CalendarButton";
import { shareUrl } from "../Share";
import { heightToDate } from "@/chain/ics";
import { chain } from "@/config/chain";
import { SafeText } from "../SafeText";
import { parseSecret } from "./lib/revealKey";
import { useCreatorTx } from "./useCreatorTx";
import { ck, creatorReads } from "./ui";

const POLL = 10_000;

/** The creator's reveal duty for one collection, from the chain (provenance + head), polled while it matters. */
export function useRevealDuty(c: Collection | undefined, enabled = true): { duty: RevealDuty | null; head: number | undefined } {
  const on = Boolean(c) && enabled && c!.state !== "draft" && c!.state !== "final";
  const q = useQuery({
    queryKey: [...ck.collection(c?.id ?? ""), "duty"],
    queryFn: async () => {
      const [p, h] = await Promise.all([creatorReads.provenance(c!.id), creatorReads.height()]);
      return { p, h };
    },
    enabled: on,
    refetchInterval: POLL,
  });
  if (!on || !q.data) return { duty: null, head: q.data?.h };
  return { duty: revealDuty(c!, q.data.p, q.data.h), head: q.data.h };
}

const until = (target: number, head: number | undefined) => (head === undefined ? "" : blocksToDuration(Math.max(0, target - head)));

/**
 * The creator's side of the reveal: what is asked now, a countdown, the secret
 * file and the Reveal / Finalize buttons. Shown to the collection's creator only
 * (`always` for the create wizard, where the creator is the one walking it).
 */
export function CreatorRevealPanel({ c, memorySecret = "", always = false }: { c: Collection; memorySecret?: string; always?: boolean }) {
  const { account } = useWallet();
  const mine = always || account?.address === c.creator;
  const { duty, head } = useRevealDuty(c, mine);
  const tx = useCreatorTx();
  const [secretText, setSecretText] = useState("");
  if (!mine || !duty) return null;
  const secret = parseSecret(secretText) ?? (memorySecret || null);

  if (duty.kind === "upcoming") {
    return (
      <section id="reveal" aria-label="Your reveal" className="rounded-xl border border-line p-4 text-sm">
        <p className="font-semibold">You are the creator: keep your secret file ready</p>
        <p className="mt-1 text-ink-2">
          The sale ends at block {duty.saleEnd.toLocaleString("en-US")}
          {head !== undefined && head < duty.saleEnd ? ` (in ${until(duty.saleEnd, head)})` : ""}. From then you have until block{" "}
          {duty.until.toLocaleString("en-US")} ({blocksToDuration(Math.max(0, duty.until - duty.saleEnd))} after the sale) to reveal your secret here. If you
          miss it, the platform beacon finishes alone and the collection gets the weaker “beacon-only” badge instead of “2/2”.
        </p>
        {head !== undefined && (
          <div className="mt-3">
            <CalendarButton
              label="Remind me of my reveal window"
              fileName={`sinopia-my-reveal-${c.id}.ics`}
              event={{
                uid: `creator-reveal-${c.id}@sinopia`,
                title: `Reveal your secret: “${c.name}” on Sinopia`,
                start: heightToDate(duty.saleEnd, head, chain.avgBlockMs),
                end: heightToDate(duty.until, head, chain.avgBlockMs),
                description: `The sale ends at block ${duty.saleEnd}. Reveal your secret before block ${duty.until} for the “2/2 fair” badge; keep your secret file at hand. Times are estimates from block heights.`,
                url: `${shareUrl(`/collection/?c=${c.id}`)}#reveal`,
                alarmsBefore: [0],
                alarmsBeforeEnd: [20],
              }}
            />
          </div>
        )}
      </section>
    );
  }

  const revealBox = (late: boolean) => (
    <section id="reveal" aria-label="Your reveal" className={`flex flex-col gap-3 rounded-xl border p-4 text-sm ${late ? "border-danger/60 bg-danger-soft" : "border-accent/60 bg-accent-soft"}`}>
      <p className="font-semibold">
        {late ? "Last chance: the beacon may finish your reveal alone any moment" : "The sale has closed — reveal your secret now"}
      </p>
      <p className="text-ink-2">
        {late
          ? `Your turn ended at block ${creatorUntil(c).toLocaleString("en-US")}. Reveal now: if your secret lands before the beacon's, the collection still gets “2/2”; otherwise it finishes as “beacon-only”.`
          : `Time left for your reveal: ${until(duty.kind === "reveal" ? duty.until : 0, head)} (until block ${(duty.kind === "reveal" ? duty.until : 0).toLocaleString("en-US")}). Revealing first is your right and gives the fair “2/2” badge; after that the platform beacon may finish alone (“beacon-only”).`}
      </p>
      {memorySecret ? (
        <p className="text-xs text-ok">The secret from this session is still in memory.</p>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="btn btn-ghost btn-sm cursor-pointer self-start">
            Load the secret file
            <input
              type="file"
              accept=".txt,text/plain"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f && f.size < 10_000) setSecretText(await f.text());
              }}
            />
          </label>
          <input type="password" className="field" value={secretText} onChange={(e) => setSecretText(e.target.value)} placeholder="…or paste the 64-character secret" autoComplete="off" spellCheck={false} aria-label="Creator secret" />
          {secretText && !parseSecret(secretText) && <p className="text-xs text-danger">No 64-character hex secret found in this text.</p>}
        </div>
      )}
      <button
        type="button"
        className="btn btn-primary self-start"
        disabled={!secret || tx.busy}
        onClick={() => void tx.start((caller) => planRevealCreatorSecret(caller, creatorReads, c.id, secret!), [ck.all()], () => setSecretText(""))}
      >
        Reveal my secret
      </button>
      <TxStatus tx={tx} />
    </section>
  );

  if (duty.kind === "reveal") return revealBox(false);
  if (duty.kind === "late") return revealBox(true);

  const finalize = (
    <button type="button" className="btn btn-ghost btn-sm self-start" disabled={tx.busy} onClick={() => void tx.start((caller) => planFinalize(caller, creatorReads, c.id), [ck.all()])}>
      Finalize the reveal
    </button>
  );
  return (
    <section id="reveal" aria-label="Your reveal" className="flex flex-col gap-2 rounded-xl border border-line p-4 text-sm">
      {duty.kind === "finalize" ? (
        <>
          <p className="font-semibold">Your secret is revealed</p>
          <p className="text-ink-2">
            {duty.ready
              ? "Everything needed is on chain: anyone can finalize now (the platform beacon usually does it within minutes)."
              : `Waiting for the platform beacon to reveal; it does so right after you. Anyone can finalize once it has, or after block ${duty.deadline.toLocaleString("en-US")}.`}
          </p>
        </>
      ) : (
        <>
          <p className="font-semibold">The reveal window has passed</p>
          <p className="text-ink-2">Your secret was not revealed in time. Anyone can finalize with what is on chain; the collection gets the badge that matches it.</p>
        </>
      )}
      {(duty.kind === "expired" || duty.ready) && finalize}
      <TxStatus tx={tx} />
    </section>
  );
}

/**
 * A strip under the header on every page while the connected wallet has a
 * collection waiting for its creator's reveal (or a Finalize). The chain is the
 * source: the creator's collections, then each closed one's provenance.
 */
export function RevealReminder() {
  const { account } = useWallet();
  const me = account?.address ?? "";
  const mine = useQuery({
    queryKey: [...ck.all(), "byCreator", me],
    queryFn: () => creatorReads.collectionsBy(me),
    enabled: Boolean(me),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const open = (mine.data ?? []).filter((c) => (c.state === "closed" || c.state === "revealing") && c.minted > 0 && c.mode !== "open");
  const duties = useQueries({
    queries: open.map((c) => ({
      queryKey: [...ck.collection(c.id), "duty"],
      queryFn: async () => {
        const [p, h] = await Promise.all([creatorReads.provenance(c.id), creatorReads.height()]);
        return { p, h };
      },
      refetchInterval: POLL,
    })),
  });
  const due = open
    .map((c, i) => {
      const d = duties[i]?.data;
      return { c, h: d?.h, duty: d ? revealDuty(c, d.p, d.h) : null };
    })
    .filter((x) => isUrgent(x.duty));
  if (due.length === 0) return null;

  return (
    <div className="border-b border-danger/40 bg-danger-soft" role="status" data-testid="reveal-reminder">
      <ul className="wrap flex flex-col gap-1 py-2 text-sm">
        {due.map(({ c, h, duty }) => (
          <li key={c.id} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
            <span>
              <strong>
                “<SafeText value={c.name} />”
              </strong>{" "}
              {duty!.kind === "reveal"
                ? `sale has closed: reveal your secret within ${until(duty!.until, h)}.`
                : duty!.kind === "late"
                  ? "is in its last minutes: reveal now or the beacon finishes alone."
                  : duty!.kind === "expired"
                    ? "missed its reveal window: finalize it."
                    : "is ready to finalize."}
            </span>
            <Link className="btn btn-primary btn-sm" href={`/collection/?c=${c.id}#reveal`}>
              {duty!.kind === "reveal" || duty!.kind === "late" ? "Reveal now" : "Finalize"}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
