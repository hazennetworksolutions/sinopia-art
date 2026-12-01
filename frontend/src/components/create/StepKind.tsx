"use client";

import { hasCore4Reads } from "@/chain/coreApi";
import { useEngines } from "@/data/hooks";
import { useWallet } from "@/wallet/WalletContext";
import { creatableEngines, SignatureEnginesNote, usableEngines } from "./StepEngine";
import { StepHeader } from "./ui";
import { useWizard } from "./WizardContext";

export function StepKind() {
  const w = useWizard();
  const engines = useEngines();
  const { account } = useWallet();
  // Every engine is someone else's signature engine: Create offers previews and drops, not a generative collection.
  const signatureOnly =
    Boolean(engines.data) && usableEngines(engines.data).length > 0 && creatableEngines(engines.data, account?.address ?? null).length === 0;
  return (
    <div className="flex flex-col gap-6">
      <StepHeader eyebrow="Step 1" title="What kind of collection?">
        Both kinds use the same sale, shuffle and market.
      </StepHeader>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 rounded-xl border border-line p-5">
          <p className="eyebrow">Generative</p>
          <h3 className="text-lg font-semibold">Art as code</h3>
          <p className="text-sm text-ink-2">
            An engine on chain draws every token from its revealed seed. Nothing to upload or host.
          </p>
          {signatureOnly ? (
            <div className="mt-auto">
              <SignatureEnginesNote />
            </div>
          ) : (
            <>
              {hasCore4Reads() && (
                <p className="text-xs text-muted">
                  Each engine&apos;s author decides who may use it: closed, licensed or open. Your wallet is checked before you start.
                </p>
              )}
              <button
                type="button"
                className="btn btn-primary mt-auto self-start"
                onClick={() => {
                  w.setKind("generative");
                  w.go("engine");
                }}
              >
                Choose an engine
              </button>
            </>
          )}
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-line p-5">
          <p className="eyebrow">Upload</p>
          <h3 className="text-lg font-semibold">Your own images</h3>
          <p className="text-sm text-ink-2">
            SVG, PNG, WebP or JPEG files with titles, traits and tiers, sealed as a set. Stored on chain or on IPFS (hash-locked on chain).
          </p>
          <button
            type="button"
            className="btn btn-primary mt-auto self-start"
            onClick={() => {
              w.setKind("upload");
              w.go("storage");
            }}
          >
            Upload artworks
          </button>
        </div>
      </div>
      <p className="text-xs text-muted">
        Already started? Use the same wallet: the Upload step resumes a draft store by its number, the Collection step a created collection (for a
        generative one, choose the same engine and parameters first). Re-add the same files.
      </p>
    </div>
  );
}
