"use client";

import { hasCore4Reads } from "@/chain/coreApi";
import { formatGnot } from "@/chain/format";
import { mintCost, type CostBreakdown } from "@/chain/mintFlow";
import { mintGas } from "@/chain/msgs";
import type { Collection } from "@/chain/schemas";
import { chain, parseGasPrice } from "@/config/chain";
import { faucetFor, isTestnet } from "@/config/onboarding";

const GAS_PRICE = parseGasPrice(chain.gasPrice);

export function costFor(p: { c: Collection; unitPrice: number; count: number; primaryBps?: number; mintedBefore?: number; balance: bigint | null }): CostBreakdown {
  return mintCost({
    unitPrice: p.unitPrice,
    count: p.count,
    engineFeeBps: p.c.engineFeeBps,
    primaryBps: p.primaryBps,
    mintedBefore: p.mintedBefore,
    collectionMinted: p.c.minted,
    core4: hasCore4Reads(),
    gasWanted: mintGas(p.count),
    gasPrice: GAS_PRICE,
    balance: p.balance,
  });
}

/**
 * Everything the collector pays before Adena opens: price (and where it
 * goes), the storage deposit with the first-mint part explained, the network
 * fee, the total and the wallet's balance against it.
 */
export function CostBox({ cost, count, unitPrice, primaryBps, engineFeeBps, connected }: {
  cost: CostBreakdown;
  count: number;
  unitPrice: number;
  primaryBps?: number;
  engineFeeBps: number;
  connected: boolean;
}) {
  const faucet = faucetFor(chain.chainId);
  return (
    <div className="flex flex-col gap-3" data-testid="cost-box">
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-2">
          {count} × {formatGnot(unitPrice)}
        </dt>
        <dd className="text-right font-mono">{formatGnot(cost.subtotal)}</dd>
        {cost.split && cost.subtotal > 0n && primaryBps !== undefined && (
          <>
            <dt className="pl-3 text-xs text-muted">of which protocol fee ({primaryBps / 100}%)</dt>
            <dd className="text-right font-mono text-xs text-muted">{formatGnot(cost.split.protocol)}</dd>
            <dt className="pl-3 text-xs text-muted">of which engine author fee ({engineFeeBps / 100}%)</dt>
            <dd className="text-right font-mono text-xs text-muted">{formatGnot(cost.split.engine)}</dd>
            <dt className="pl-3 text-xs text-muted">to the creator</dt>
            <dd className="text-right font-mono text-xs text-muted">{formatGnot(cost.split.creator)}</dd>
          </>
        )}
        <dt className="text-ink-2">Storage deposit (locked, estimate)</dt>
        <dd className="text-right font-mono">≈ {formatGnot(cost.deposit)}</dd>
        {cost.firstMintDeposit > 0n && (
          <>
            <dt className="pl-3 text-xs text-muted">{cost.firstMint ? "incl. once for your first token here" : "incl. once if this is your first token here"}</dt>
            <dd className="text-right font-mono text-xs text-muted">{formatGnot(cost.firstMintDeposit)}</dd>
          </>
        )}
        <dt className="text-ink-2">Network fee (estimate)</dt>
        <dd className="text-right font-mono">≤ {formatGnot(cost.fee)}</dd>
        <dt className="font-semibold">Total, about</dt>
        <dd className="text-right font-mono font-semibold">{formatGnot(cost.total)}</dd>
        {cost.balance !== null && (
          <>
            <dt className="text-ink-2">Your balance</dt>
            <dd className={`text-right font-mono ${cost.enough ? "text-ok" : "text-danger"}`}>{formatGnot(cost.balance)}</dd>
          </>
        )}
      </dl>

      {cost.enough === false && (
        <div role="alert" className="rounded-lg border border-danger/50 bg-danger-soft p-3 text-sm" data-testid="not-enough-gnot">
          <p className="font-semibold text-danger">Not enough GNOT</p>
          <p className="mt-1 text-ink-2">
            This mint needs about {formatGnot(cost.shortfall)} more than this account holds.
            {isTestnet(chain.chainId)
              ? " Testnet GNOT is free test money with no value."
              : " Send GNOT to this Adena account first."}
          </p>
          {faucet && (
            <a className="btn btn-ghost btn-sm mt-2" href={faucet} target="_blank" rel="noopener noreferrer">
              Get test GNOT from the faucet
            </a>
          )}
          {faucet && (
            <p className="mt-1 text-xs text-muted">
              Choose the faucet for <span className="font-mono">{chain.chainId}</span> and paste your Adena address. Your balance here updates when you come back to this
              tab.
            </p>
          )}
        </div>
      )}
      {!connected && <p className="text-xs text-muted">Connect to compare this with your balance.</p>}

      <details className="text-xs text-ink-2">
        <summary className="cursor-pointer">What am I paying for?</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
          <li>
            <span className="font-semibold">Price.</span> The most you pay per token. If a Dutch-auction step lowers the price before your transaction lands, the difference is
            refunded in the same transaction.
          </li>
          <li>
            <span className="font-semibold">Storage deposit.</span> gno.land charges for the bytes a transaction stores ({chain.storagePriceUgnot} ugnot per byte). It is not paid to
            anyone: it stays locked with your token’s record and is released if that storage is freed later. Your first token in a collection also stores your balance
            entry, so a first mint locks about {formatGnot(205_000)} more than the next ones.
          </li>
          <li>
            <span className="font-semibold">Network fee.</span> Paid to the validators for the computation. Adena shows the exact fee before you approve; it is usually below
            this estimate.
          </li>
        </ul>
      </details>
    </div>
  );
}
