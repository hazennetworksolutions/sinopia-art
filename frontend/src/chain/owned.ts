import type { Card, Collection } from "./schemas";
import { smallReaderPages, UPLOAD_PAGE } from "./upload";

/** Reader page size for this collection's cards (the reader serves fewer for media / kit engines). */
export function cardPage(c: Pick<Collection, "engineID">): number {
  return smallReaderPages(c.engineID) ? UPLOAD_PAGE.cards : 50;
}

/**
 * The cards of `owner`'s tokens in one collection. There is no owner index on
 * chain, so this pages `reader.Cards` and keeps the owner's, stopping as soon
 * as `balance` (core.BalanceOf) tokens are found or the minted range ends.
 */
export async function ownedCards(
  c: Pick<Collection, "id" | "engineID" | "minted">,
  owner: string,
  balance: number,
  cards: (cid: string, offset: number, limit: number) => Promise<Card[]>,
): Promise<Card[]> {
  const out: Card[] = [];
  const per = cardPage(c);
  for (let offset = 0; offset < c.minted && out.length < balance; offset += per) {
    const page = await cards(c.id, offset, per);
    for (const card of page) if (card.owner === owner) out.push(card);
    if (page.length === 0) break;
  }
  return out;
}
