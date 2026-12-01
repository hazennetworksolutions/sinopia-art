"use client";

import { useState } from "react";
import { chain } from "@/config/chain";
import { formatGnot, parseGnot } from "@/chain/format";
import { planBuy, planCancel, planList, planTransfer } from "@/chain/actions";
import { isAddress } from "@/chain/gnoValue";
import { isSoulbound, type Collection, type Listing } from "@/chain/schemas";
import { qk } from "@/data/keys";
import { useFees } from "@/data/hooks";
import { useTx } from "@/data/useTx";
import { useWallet } from "@/wallet/WalletContext";
import { TxStatus } from "../TxStatus";

/**
 * Where a sale's coins go (market.Quote, mirrored in integers, rounding
 * down like safe.BpsOf): royalty, protocol fee, the engine author's fee and
 * the seller's share, plus the deposit return the buyer adds on top and the
 * market passes to the seller (the chain refunds the buyer about the same
 * when the listing's storage is freed).
 */
function Breakdown({ price, royaltyBps, engineFeeBps, deposit }: { price: number; royaltyBps: number; engineFeeBps: number; deposit: number }) {
  const { data: fees } = useFees();
  if (!fees) return null;
  const p = BigInt(price);
  const protocol = (p * BigInt(fees.secondaryBps)) / 10_000n;
  const royalty = (p * BigInt(royaltyBps)) / 10_000n;
  const engine = (p * BigInt(engineFeeBps)) / 10_000n;
  const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0)}%`;
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-xs text-muted">
      <dt>Royalty to creator ({pct(royaltyBps)})</dt>
      <dd className="text-right font-mono">{formatGnot(royalty)}</dd>
      <dt>Protocol fee ({pct(fees.secondaryBps)})</dt>
      <dd className="text-right font-mono">{formatGnot(protocol)}</dd>
      <dt>Engine author fee ({pct(engineFeeBps)})</dt>
      <dd className="text-right font-mono">{formatGnot(engine)}</dd>
      <dt>Seller receives</dt>
      <dd className="text-right font-mono">{formatGnot(p - royalty - protocol - engine)}</dd>
      {deposit > 0 && (
        <>
          <dt title="The listing's storage deposit: the buyer attaches it, the market pays it to the seller, and the chain refunds the freed storage to the buyer.">
            + deposit return (buyer → seller, refunded to the buyer by the chain)
          </dt>
          <dd className="text-right font-mono">{formatGnot(deposit)}</dd>
        </>
      )}
    </dl>
  );
}

export function MarketBox({ c, tid, owner, listing }: { c: Collection; tid: string; owner: string | undefined; listing: Listing | null | undefined }) {
  const { account } = useWallet();
  const tx = useTx();
  const [priceText, setPriceText] = useState("");
  const [toText, setToText] = useState("");
  const isOwner = Boolean(account && owner && account.address === owner);
  const invalidate = [qk.tokenPart(c.id, tid, "listing"), qk.tokenPart(c.id, tid, "owner"), qk.tokenPart(c.id, tid, "state"), qk.cards(c.id), qk.floor(c.id)];

  if (isSoulbound(c)) {
    return (
      <div className="panel p-5">
        <p className="font-semibold">Non-transferable</p>
        <p className="mt-1 text-sm text-ink-2">
          This collection&apos;s tokens stay with the address they were minted to: they cannot be listed, sold, transferred or approved.
        </p>
      </div>
    );
  }

  if (c.state !== "final") {
    return (
      <div className="panel p-5">
        <p className="font-semibold">Trading opens after the reveal</p>
        <p className="mt-1 text-sm text-ink-2">Tokens are locked until both secrets are revealed, so no one can trade on early knowledge of the artwork.</p>
      </div>
    );
  }

  const listPrice = parseGnot(priceText);

  return (
    <div className="panel flex flex-col gap-4 p-5">
      {listing ? (
        <>
          <div>
            <p className="eyebrow">Listed for</p>
            <p className="mt-1 font-mono text-3xl text-accent">{formatGnot(listing.price)}</p>
          </div>
          <Breakdown
            price={listing.price}
            royaltyBps={c.royaltyBps}
            engineFeeBps={Math.min(listing.engineFeeBps, c.engineFeeBps)}
            deposit={listing.deposit}
          />
          {isOwner ? (
            <button type="button" className="btn btn-ghost" disabled={tx.busy} onClick={() => void tx.start((caller) => planCancel(caller, c, listing), invalidate)}>
              Cancel listing
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={tx.busy}
              onClick={() => void tx.start((caller) => planBuy(caller, c, listing), invalidate)}
            >
              {account ? "Buy now" : "Connect & buy"}
            </button>
          )}
        </>
      ) : (
        <div>
          <p className="eyebrow">Not listed</p>
          <p className="mt-1 text-sm text-ink-2">This token is not for sale right now.</p>
        </div>
      )}

      {isOwner && !listing && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (listPrice && !tx.busy) void tx.start((caller) => planList(caller, c, tid, listPrice), invalidate);
          }}
        >
          <label htmlFor="list-price" className="text-sm">
            List for (GNOT)
          </label>
          <div className="flex gap-2">
            <input id="list-price" inputMode="decimal" autoComplete="off" className="field" placeholder="e.g. 45" value={priceText} onChange={(e) => setPriceText(e.target.value)} aria-invalid={priceText !== "" && !listPrice} />
            <button type="submit" className="btn btn-primary" disabled={!listPrice || tx.busy}>
              List
            </button>
          </div>
          {listPrice ? (
            <Breakdown price={listPrice} royaltyBps={c.royaltyBps} engineFeeBps={c.engineFeeBps} deposit={chain.listingDepositUgnot} />
          ) : null}
          <p className="text-xs text-muted">
            Approves the market for this token (if needed) and lists it in one transaction. The listing&apos;s storage deposit
            comes back to you from the buyer; a per-token approval&apos;s deposit (~0.1–0.2 GNOT) goes to the buyer. Re-approving
            this token (or changing the market&apos;s collection-wide approval) in another tool cancels the listing, and anyone may
            then clear it and keep its deposit.
          </p>
        </form>
      )}

      {isOwner && (
        <details className="group border-t border-line pt-3">
          <summary className="cursor-pointer text-sm text-ink-2 hover:text-ink">Send to another address</summary>
          <form
            className="mt-3 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const to = toText.trim();
              if (isAddress(to) && !tx.busy) void tx.start((caller) => planTransfer(caller, c, tid, to), invalidate);
            }}
          >
            <label htmlFor="send-to" className="text-sm">
              Recipient address
            </label>
            <div className="flex gap-2">
              <input
                id="send-to"
                autoComplete="off"
                spellCheck={false}
                className="field font-mono text-xs"
                placeholder="g1…"
                value={toText}
                onChange={(e) => setToText(e.target.value)}
                aria-invalid={toText.trim() !== "" && !isAddress(toText.trim())}
              />
              <button type="submit" className="btn btn-ghost" disabled={!isAddress(toText.trim()) || tx.busy}>
                Send
              </button>
            </div>
            <p className="text-xs text-muted">
              A gift or a move to your other wallet: no price, no royalty, no fee. A transfer cannot be undone, so check the address.
              {listing ? " The listing is cancelled in the same transaction." : ""}
            </p>
          </form>
        </details>
      )}

      <TxStatus tx={tx} />
    </div>
  );
}
