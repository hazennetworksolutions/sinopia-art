/**
 * Unresolved attempts, by plan key ("buy:12", "mint:3:g1…"). An attempt
 * whose outcome is unknown (signature timed out, broadcast not seen) blocks
 * a new signature for the same action until it is confirmed, proven failed,
 * acknowledged by the user, or older than the TTL. In memory only: nothing
 * about a user's activity is written to browser storage.
 */

export const PENDING_TTL_MS = 10 * 60_000;

interface Pending {
  hash: string | null;
  detail: string;
  at: number;
}

const pending = new Map<string, Pending>();

export function rememberPending(key: string, hash: string | null, detail: string, now = Date.now()): void {
  pending.set(key, { hash, detail, at: now });
}

export function pendingFor(key: string, now = Date.now()): Pending | null {
  const p = pending.get(key);
  if (!p) return null;
  if (now - p.at > PENDING_TTL_MS) {
    pending.delete(key);
    return null;
  }
  return p;
}

export function forgetPending(key: string): void {
  pending.delete(key);
}

export function __clearPendingForTests(): void {
  pending.clear();
}
