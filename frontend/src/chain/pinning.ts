import { z } from "zod";

/**
 * IPFS pinning behind one interface (docs/uploaded-collections.md §0a D2,
 * §12.1–12.2). This phase:
 *
 *  - `createPinataPinner(jwt)`: in-browser upload with the ARTIST's own
 *    Pinata JWT. The JWT lives only in this closure: never persisted, never
 *    logged, never put in an error message or a URL, and `dispose()` drops
 *    it. Requests go to one fixed origin (PINATA_UPLOAD_ORIGIN), never to a
 *    host taken from input.
 *  - `createSignedUrlPinner()`: stub for the platform provider (a small
 *    Worker issuing short-lived Pinata upload URLs, later phase). It reports
 *    itself unavailable until that service exists.
 *  - `createMockPinner()`: mock mode.
 *
 * Content addressing is decided by the browser, not the provider: a file
 * ≤ 1 MiB is pinned as a CAR built here holding one raw block, so the
 * provider receives the root CID it must keep (bafkrei… = sha256 of the
 * file). Whatever the provider answers is compared with that root; a
 * different CID is never accepted silently (PinningError "mismatch"). A
 * larger file is uploaded as a plain file; the provider's UnixFS CID is
 * then checked against the file's sha256 through gateways before Seal.
 *
 * Hypothesis H-U7: Pinata's v3 upload accepts a client CAR (`car=true`)
 * and keeps its root. The mismatch check makes a wrong guess visible, not
 * dangerous.
 */

export type PinInput =
  | { kind: "car"; name: string; root: string; car: Uint8Array }
  | { kind: "file"; name: string; mime: string; bytes: Uint8Array };

export interface PinResult {
  cid: string;
  provider: string;
}

export interface Pinner {
  readonly id: "pinata-jwt" | "platform" | "mock";
  readonly label: string;
  /** False while the provider can not be used (stub, or after dispose). */
  readonly available: boolean;
  pin(input: PinInput, opts?: { signal?: AbortSignal }): Promise<PinResult>;
  /** Forgets any credential this pinner holds. */
  dispose(): void;
}

export type PinningErrorCode = "unavailable" | "unauthorized" | "rejected" | "network" | "mismatch" | "too-large";

export class PinningError extends Error {
  override name = "PinningError";
  constructor(
    readonly code: PinningErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const PINATA_UPLOAD_ORIGIN = "https://uploads.pinata.cloud";
const PINATA_UPLOAD_URL = `${PINATA_UPLOAD_ORIGIN}/v3/files`;
/** Pinata v3 single-request upload limit (larger needs TUS resumable upload; not offered here). */
export const PINATA_MAX_BYTES = 100 * 1024 * 1024;
const PIN_TIMEOUT_MS = 120_000;

/** Shape check only (three base64url segments); the value is never shown or stored. */
export function looksLikeJwt(s: string): boolean {
  return /^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/.test(s.trim());
}

// ---------------------------------------------------------------------------
// CAR v1 with one block (https://ipld.io/specs/transport/car/carv1/).

function varint(n: number): number[] {
  const out: number[] = [];
  while (n >= 0x80) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return out;
}

/** dag-cbor header {"roots":[CID],"version":1} (keys in length-first canonical order). */
function carHeader(cidBytes: Uint8Array): Uint8Array {
  const link = [0x00, ...cidBytes]; // CID in dag-cbor: tag 42 over bytes with a 0x00 multibase prefix
  if (link.length > 255) throw new Error("CID too long");
  const h = [
    0xa2,
    0x65, ...Array.from("roots", (c) => c.charCodeAt(0)),
    0x81, 0xd8, 0x2a, 0x58, link.length, ...link,
    0x67, ...Array.from("version", (c) => c.charCodeAt(0)),
    0x01,
  ];
  return Uint8Array.from(h);
}

/** CARv1 holding `data` as the single block addressed by `cidBytes` (binary CIDv1). */
export function buildSingleBlockCar(cidBytes: Uint8Array, data: Uint8Array): Uint8Array {
  const header = carHeader(cidBytes);
  const parts = [Uint8Array.from(varint(header.length)), header, Uint8Array.from(varint(cidBytes.length + data.length)), cidBytes, data];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------

const PinataResponse = z.object({ data: z.object({ cid: z.string().regex(/^[a-zA-Z0-9]{10,100}$/) }) });

/** Server text made safe to show: the credential removed, control characters dropped, bounded. */
function scrub(text: string, secret: string | null): string {
  let t = text;
  if (secret) t = t.split(secret).join("[hidden]");
  t = t.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [hidden]").replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9._-]+/g, "[hidden]");
  t = t.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > 160 ? `${t.slice(0, 159)}…` : t;
}

export function createPinataPinner(jwt: string, opts: { fetchImpl?: typeof fetch } = {}): Pinner {
  let secret: string | null = jwt.trim();
  if (!looksLikeJwt(secret)) {
    secret = null;
    throw new PinningError("unauthorized", "This does not look like a Pinata JWT (three dot-separated parts). Copy the JWT from Pinata → API Keys.");
  }
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  return {
    id: "pinata-jwt",
    label: "Pinata (your own JWT, kept in this tab's memory only)",
    get available() {
      return secret !== null;
    },
    dispose() {
      secret = null;
    },
    async pin(input, { signal } = {}) {
      if (!secret) throw new PinningError("unavailable", "The Pinata key was cleared. Paste it again to continue.");
      const body = input.kind === "car" ? input.car : input.bytes;
      if (body.length > PINATA_MAX_BYTES) throw new PinningError("too-large", "This file is above Pinata's single-upload limit (100 MiB).");
      const form = new FormData();
      const type = input.kind === "car" ? "application/vnd.ipld.car" : input.mime;
      form.append("file", new Blob([body as BlobPart], { type }), input.name);
      form.append("network", "public");
      form.append("name", input.name);
      if (input.kind === "car") form.append("car", "true");

      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), PIN_TIMEOUT_MS);
      const onAbort = () => ctl.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      let res: Response;
      try {
        res = await doFetch(PINATA_UPLOAD_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${secret}` },
          body: form,
          signal: ctl.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          cache: "no-store",
        });
      } catch {
        throw new PinningError("network", signal?.aborted ? "Upload cancelled." : "Pinata could not be reached (network, timeout, or blocked by this site's content policy).");
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
      if (res.status === 401 || res.status === 403) {
        throw new PinningError("unauthorized", "Pinata refused the key (check that the JWT is valid and allowed to upload files).");
      }
      let text = "";
      try {
        text = await res.text();
      } catch {
        /* body unreadable */
      }
      if (!res.ok) throw new PinningError("rejected", `Pinata answered ${res.status}: ${scrub(text, secret) || "no details"}.`);
      let cid: string;
      try {
        cid = PinataResponse.parse(JSON.parse(text)).data.cid;
      } catch {
        throw new PinningError("rejected", "Pinata's answer did not contain a CID.");
      }
      if (input.kind === "car" && cid !== input.root) {
        throw new PinningError("mismatch", `Pinata stored the upload under ${cid.slice(0, 16)}… instead of the root ${input.root.slice(0, 16)}… this site computed. It was not accepted.`);
      }
      return { cid, provider: "pinata" };
    },
  };
}

/** Platform signed-URL provider (D2, later phase). */
export function createSignedUrlPinner(): Pinner {
  return {
    id: "platform",
    label: "Sinopia pinning (coming later)",
    available: false,
    dispose() {},
    async pin() {
      throw new PinningError("unavailable", "Platform pinning is not set up yet. Pin the files yourself and paste the CIDs, or use your own Pinata key.");
    },
  };
}

export function createMockPinner(delayMs = 400): Pinner {
  return {
    id: "mock",
    label: "Mock pinning (nothing leaves the browser)",
    available: true,
    dispose() {},
    async pin(input) {
      await new Promise((r) => setTimeout(r, delayMs));
      if (input.kind === "car") return { cid: input.root, provider: "mock" };
      throw new PinningError("unavailable", "Mock mode pins only files ≤ 1 MiB (raw CIDs). Paste a CID for larger files.");
    },
  };
}
