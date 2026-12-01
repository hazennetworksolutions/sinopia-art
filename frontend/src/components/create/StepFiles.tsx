"use client";

import { useState } from "react";
import { formatGnot } from "@/chain/format";
import { buildSingleBlockCar, PinningError } from "@/chain/pinning";
import { LIMITS, onchainDepositOf, tryParseCid } from "@/chain/uploadTx";
import { acceptCid, titleFromName, type DraftArtwork } from "./lib/draft";
import { defaultStorageFor, inspectBytes, inspectFile, storageIssue } from "./lib/files";
import { fmtBytes, NavButtons, Notice, StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

const ACCEPT = "image/svg+xml,image/png,image/webp,image/jpeg,.svg,.png,.webp,.jpg,.jpeg";

export function StepFiles() {
  const w = useWizard();
  const d = w.draft;
  const [busy, setBusy] = useState(false);
  const [rejects, setRejects] = useState<{ name: string; error: string }[]>([]);
  const [over, setOver] = useState(false);
  const [pinState, setPinState] = useState<Record<string, string>>({});

  const add = async (files: FileList | File[]) => {
    setBusy(true);
    const bad: { name: string; error: string }[] = [];
    const fresh: DraftArtwork[] = [];
    const known = new Set(d.artworks.map((a) => a.file.sha256));
    for (const f of Array.from(files)) {
      const r = await inspectFile(f, { strip: w.strip });
      if (!r.ok) {
        bad.push({ name: r.name, error: r.error });
        continue;
      }
      if (known.has(r.file.sha256)) {
        bad.push({ name: f.name, error: "The same file is already in the set. Raise its editions instead of adding a copy." });
        continue;
      }
      known.add(r.file.sha256);
      fresh.push({
        file: r.file,
        storage: defaultStorageFor(r.file, d.storageMode),
        ipfsCid: r.file.rawCid,
        title: titleFromName(r.file.name),
        tier: "",
        editions: 1,
        values: d.traitTypes.map(() => ""),
      });
    }
    w.setDraft((cur) => ({ ...cur, artworks: [...cur.artworks, ...fresh] }));
    setRejects(bad);
    setBusy(false);
  };

  const update = (i: number, f: (a: DraftArtwork) => DraftArtwork) => w.setDraft((cur) => ({ ...cur, artworks: cur.artworks.map((a, k) => (k === i ? f(a) : a)) }));
  const remove = (i: number) => w.setDraft((cur) => ({ ...cur, artworks: cur.artworks.filter((_, k) => k !== i) }));
  const move = (i: number, by: number) =>
    w.setDraft((cur) => {
      const j = i + by;
      if (j < 0 || j >= cur.artworks.length) return cur;
      const list = [...cur.artworks];
      [list[i], list[j]] = [list[j]!, list[i]!];
      return { ...cur, artworks: list };
    });

  const tidy = async (i: number) => {
    const a = d.artworks[i]!;
    const r = await inspectBytes(a.file.name, "image/svg+xml", a.file.bytes, { strip: false, tidy: true });
    if (!r.ok) return;
    update(i, (x) => ({ ...x, file: r.file, ipfsCid: x.storage === "ipfs" && x.ipfsCid === x.file.rawCid ? r.file.rawCid : x.ipfsCid }));
  };

  const pin = async (i: number) => {
    const p = w.pinner;
    const a = d.artworks[i];
    if (!p?.available || !a) return;
    const key = a.file.sha256;
    setPinState((s) => ({ ...s, [key]: "Uploading…" }));
    try {
      if (a.file.rawCid) {
        const parsed = tryParseCid(a.file.rawCid)!;
        const res = await p.pin({ kind: "car", name: a.file.name, root: a.file.rawCid, car: buildSingleBlockCar(parsed.bytes, a.file.bytes) });
        update(i, (x) => ({ ...x, ipfsCid: res.cid }));
      } else {
        const res = await p.pin({ kind: "file", name: a.file.name, mime: `image/${a.file.mime === "svg" ? "svg+xml" : a.file.mime}`, bytes: a.file.bytes });
        const ok = acceptCid(a, res.cid);
        if (!ok.ok) throw new PinningError("mismatch", ok.error);
        update(i, (x) => ({ ...x, ipfsCid: ok.cid }));
      }
      setPinState((s) => ({ ...s, [key]: "Pinned — check it through two gateways before sealing." }));
    } catch (e) {
      setPinState((s) => ({ ...s, [key]: e instanceof PinningError ? e.message : "Pinning failed." }));
    }
  };

  const ipfsCount = d.artworks.filter((a) => a.storage === "ipfs").length;
  const onchainBytes = d.artworks.filter((a) => a.storage === "chain").reduce((s, a) => s + a.file.size, 0);

  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 3" title="Add your files">
        SVG, PNG, WebP or JPEG, at most {LIMITS.maxDim}×{LIMITS.maxDim} px. Each file is checked here as the chain will check it, then hashed. The order below
        is the artwork order in the set.
      </StepHeader>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={w.strip} onChange={(e) => w.setStrip(e.target.checked)} />
        Strip metadata (EXIF, GPS location, XMP, text chunks) from images before hashing — recommended; applies to files added from now on.
      </label>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) void add(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center ${over ? "border-accent bg-accent-soft" : "border-line-strong"}`}
      >
        <p className="font-semibold">{busy ? "Checking files…" : "Drop files here"}</p>
        <label className="btn btn-ghost btn-sm cursor-pointer">
          Choose files
          <input
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) void add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <p className="text-xs text-muted">Files stay in this tab until you upload them; nothing is sent anywhere yet.</p>
      </div>

      {rejects.length > 0 && (
        <Notice tone="danger" title={`${rejects.length} file(s) not added`}>
          <ul className="mt-1 flex flex-col gap-1">
            {rejects.map((r, i) => (
              <li key={i}>
                <span className="font-mono">{r.name}</span>: {r.error}
              </li>
            ))}
          </ul>
        </Notice>
      )}

      {d.artworks.length > 0 && (
        <p className="text-sm text-ink-2">
          {d.artworks.length} artwork(s) · {fmtBytes(onchainBytes)} on chain (≈ {formatGnot(onchainDepositOf(onchainBytes))} deposit, limit {fmtBytes(LIMITS.maxStoreOnchainBytes)}) · {ipfsCount} on IPFS
        </p>
      )}

      <ol className="flex flex-col gap-3">
        {d.artworks.map((a, i) => {
          const issue = storageIssue(a.file, a.storage);
          const cidOk = a.storage !== "ipfs" || Boolean(a.ipfsCid);
          return (
            <li key={a.file.key} className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row ${issue || !cidOk ? "border-danger/50" : "border-line"}`}>
              <div className="art-frame h-24 w-24 shrink-0">
                {a.file.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the artist's own file as a data: URI (SVG sanitized), static export
                  <img src={a.file.preview} alt={a.title || a.file.name} />
                ) : (
                  <span className="flex h-full items-center justify-center p-2 text-center text-xs text-muted">no preview</span>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted">#{i + 1}</span>
                  <span className="truncate font-semibold">{a.file.name}</span>
                  <span className="pill">
                    {a.file.mime.toUpperCase()} · {fmtBytes(a.file.size)}
                    {a.file.width ? ` · ${a.file.width}×${a.file.height}` : ""}
                  </span>
                  {a.storage === "chain" && <span className="pill">≈ {formatGnot(onchainDepositOf(a.file.size))}</span>}
                </div>
                <p className="truncate font-mono text-[11px] text-muted" title={a.file.sha256}>
                  sha256 {a.file.sha256}
                </p>
                {a.file.stripped > 0 && <p className="text-xs text-ok">Metadata removed ({a.file.stripped} block(s)).</p>}
                {a.file.metadata && <p className="text-xs text-accent">This image carries metadata (EXIF may include GPS). Tick “Strip metadata” and add it again to remove it.</p>}
                {a.file.warnings.map((m, k) => (
                  <p key={k} className="text-xs text-muted">
                    {m}
                  </p>
                ))}
                {a.file.svgError && (
                  <div className={`text-xs ${a.storage === "chain" ? "text-danger" : "text-muted"}`}>
                    <p>
                      {a.storage === "chain" ? "The chain refuses this SVG" : "Not valid for on-chain storage (fine on IPFS; shown sanitized)"}: {a.file.svgError.replace(/^svg: /, "")}
                    </p>
                    {a.file.svgHint && <p className="text-ink-2">{a.file.svgHint}</p>}
                    <button type="button" className="link" onClick={() => void tidy(i)}>
                      Apply safe fixes (remove XML declaration, comments, surrounding whitespace)
                    </button>
                  </div>
                )}
                {issue && !a.file.svgError && <p className="text-xs text-danger">{issue}</p>}

                <div className="flex flex-wrap items-center gap-3">
                  {d.storageMode === "mixed" ? (
                    <div role="group" aria-label={`Storage of ${a.file.name}`} className="flex rounded-full border border-line-strong p-0.5 text-xs">
                      {(["chain", "ipfs"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={a.storage === k}
                          onClick={() => update(i, (x) => ({ ...x, storage: k, ipfsCid: x.ipfsCid || x.file.rawCid }))}
                          className="rounded-full px-3 py-1 aria-pressed:bg-accent aria-pressed:text-accent-ink"
                        >
                          {k === "chain" ? "On-chain" : "IPFS"}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="pill">{a.storage === "chain" ? "On-chain" : "IPFS"}</span>
                  )}
                  <button type="button" className="link text-xs" onClick={() => move(i, -1)} disabled={i === 0}>
                    Up
                  </button>
                  <button type="button" className="link text-xs" onClick={() => move(i, 1)} disabled={i === d.artworks.length - 1}>
                    Down
                  </button>
                  <button type="button" className="link text-xs text-danger" onClick={() => remove(i)}>
                    Remove
                  </button>
                </div>

                {a.storage === "ipfs" && (
                  <IpfsCid
                    a={a}
                    onCid={(cid) => update(i, (x) => ({ ...x, ipfsCid: cid }))}
                    onPin={w.pinner?.available ? () => void pin(i) : undefined}
                    pinNote={pinState[a.file.sha256]}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <NavButtons onBack={() => w.go("storage")} onNext={() => w.go("traits")} nextDisabled={d.artworks.length === 0 || busy} nextLabel="Traits & tiers" />
    </div>
  );
}

function IpfsCid({ a, onCid, onPin, pinNote }: { a: DraftArtwork; onCid: (cid: string) => void; onPin?: () => void; pinNote?: string }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const computed = a.file.rawCid && a.ipfsCid === a.file.rawCid;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-ground p-2 text-xs">
      <p className="break-all">
        CID: <span className="font-mono">{a.ipfsCid || "—"}</span>
        {computed && <span className="text-muted"> (computed here from the bytes: pin exactly this file, as one raw block)</span>}
        {!a.ipfsCid && <span className="text-danger"> Files over 1 MiB need the CID your pinning service gave them.</span>}
      </p>
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          const r = acceptCid(a, text);
          if (r.ok) {
            onCid(r.cid);
            setText("");
            setErr(null);
          } else setErr(r.error);
        }}
      >
        <input className="field min-h-9 flex-1 text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a CID (bafy…, bafk… or Qm…)" spellCheck={false} autoComplete="off" />
        <button type="submit" className="btn btn-ghost btn-sm" disabled={!text.trim()}>
          Use CID
        </button>
        {onPin && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onPin}>
            Pin with my key
          </button>
        )}
      </form>
      {err && <p className="text-danger">{err}</p>}
      {pinNote && <p className="text-ink-2">{pinNote}</p>}
    </div>
  );
}
