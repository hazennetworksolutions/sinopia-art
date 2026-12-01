"use client";

import { useQuery } from "@tanstack/react-query";
import { formatGnot } from "@/chain/format";
import { estimateCosts, uploadsDeployed } from "@/chain/uploadTx";
import { chain, MOCK_MODE } from "@/config/chain";
import { ErrorState, Skeleton } from "../states";
import { linesOf, slotsOf, storeSpecOf } from "./lib/draft";
import { ck, creatorReads, fmtBytes, NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

export function StepSummary({ problems }: { problems: string[] }) {
  const w = useWizard();
  const d = w.draft;
  const fees = useQuery({ queryKey: ck.fees(), queryFn: () => creatorReads.fees(), staleTime: 60_000 });
  const lines = linesOf(d);
  const est = fees.data ? estimateCosts(storeSpecOf(d), lines, { createFeeUgnot: BigInt(fees.data.createFee), phases: 1 }) : null;
  const ipfsN = lines.filter((l) => l.kind === "ipfs").length;
  const chainN = lines.length - ipfsN;
  const badge = ipfsN === 0 ? "On-chain" : chainN === 0 ? "IPFS · hash-locked" : `Mixed (${chainN} on-chain · ${ipfsN} IPFS)`;
  const live = !MOCK_MODE && !uploadsDeployed();

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 5" title="What this will cost, and what can not be undone">
        Estimates from the chain&apos;s storage price ({chain.storagePriceUgnot} ugnot per byte) and measured gas. Every transaction shows its exact amounts again before
        Adena opens, and you can stop between transactions.
      </StepHeader>

      {problems.length > 0 && <Notice tone="danger" title="The set is not ready">{problems[0]}</Notice>}
      {live && (
        <Notice tone="warn" title={`Uploads are not live on ${chain.label} yet`}>
          Nothing can be uploaded from this site yet. You can still prepare the set and check the costs.
        </Notice>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">Artworks</dt>
          <dd className="font-mono">{lines.length.toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Tokens (editions summed)</dt>
          <dd className="font-mono">{slotsOf(d).toLocaleString("en-US")}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Storage badge</dt>
          <dd>{badge}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Bytes on chain</dt>
          <dd className="font-mono">{fmtBytes(est?.onchainBytes ?? 0)}</dd>
        </div>
      </dl>

      {fees.isPending ? (
        <Skeleton className="h-48" label="Reading the platform fees" />
      ) : fees.error ? (
        <ErrorState error={fees.error} onRetry={() => void fees.refetch()} compact />
      ) : est ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="p-2">Step</th>
                <th className="p-2 text-right">Signatures</th>
                <th className="p-2 text-right">Storage deposit</th>
                <th className="p-2 text-right">Network fee (≈)</th>
                <th className="p-2 text-right">Paid</th>
              </tr>
            </thead>
            <tbody>
              {est.lines.map((l) => (
                <tr key={l.label} className="border-t border-line">
                  <td className="p-2">{l.label}</td>
                  <td className="p-2 text-right font-mono">{l.txs}</td>
                  <td className="p-2 text-right font-mono">{formatGnot(l.depositUgnot)}</td>
                  <td className="p-2 text-right font-mono">{formatGnot(l.feeUgnot ?? 0n)}</td>
                  <td className="p-2 text-right font-mono">{l.sendUgnot ? formatGnot(l.sendUgnot) : "—"}</td>
                </tr>
              ))}
              <tr className="border-t border-line-strong font-semibold">
                <td className="p-2">Total (estimate)</td>
                <td className="p-2 text-right font-mono">{est.txs}</td>
                <td className="p-2 text-right font-mono">{formatGnot(est.depositUgnot)}</td>
                <td className="p-2 text-right font-mono">{formatGnot(est.feeUgnot)}</td>
                <td className="p-2 text-right font-mono">{formatGnot(est.sendUgnot)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-sm">
            About <strong className="font-mono">{formatGnot(est.totalUgnot)}</strong> in total, over <strong>{est.txs}</strong> transactions (one Adena signature each).
          </p>
          <ul className="mt-3 flex list-disc flex-col gap-1 pl-5 text-xs text-muted">
            <li>
              “Paid” is the platform&apos;s create fee ({formatGnot(BigInt(fees.data!.createFee))}). On every primary sale the protocol keeps{" "}
              {fees.data!.primaryBps / 100}%; the upload engine takes no author fee (0%).
            </li>
            <li>On-chain SVGs are checked by the chain&apos;s allowlist when their last byte arrives; that check is most of their network fee (≈ 0.035 GNOT per KiB of SVG, ≈ 0.6 GNOT for a 16 KiB one).</li>
            <li>Storage of sealed data is never refunded: it is the price of permanence. Draft data you drop before sealing (Truncate) is refunded to you.</li>
          </ul>
        </div>
      ) : null}

      <Notice tone="warn" title="Sealing is irreversible">
        After Seal, the artworks, their order, tiers, traits and editions can never change — not by you, not by the platform. Check the table before you seal.
      </Notice>
      <Notice title="Public files, hidden until the reveal">
        Until the reveal the collection page shows only the cover and the set composition. The files themselves are public on chain or on IPFS, but which
        token gets which artwork is not knowable before the reveal.
      </Notice>

      <NavButtons onBack={() => w.go("traits")} onNext={() => w.go("upload")} nextDisabled={problems.length > 0} nextLabel="Start uploading" />
    </div>
  );
}
