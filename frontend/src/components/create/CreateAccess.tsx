"use client";

import { useQuery } from "@tanstack/react-query";
import { bpsText, classifyRefusal, licenceFeeBps, POLICY_EXPLAINER, refusalMessage, type Refusal } from "@/chain/access";
import { hasCore4Reads } from "@/chain/coreApi";
import type { EnginePolicy, Licence } from "@/chain/schemas";
import { useEngine, useLicence } from "@/data/hooks";
import { useWallet } from "@/wallet/WalletContext";
import { EnginePolicyBadge } from "../Badges";
import { ck, creatorReads, Notice } from "./ui";

/**
 * Engine access policy in the Create wizard (sinopia4 core, I-19): whether
 * the connected creator may open a collection with this engine and these
 * params, from core.CreateRefusal, before anything is filled in or signed.
 * Without a wallet only the policy is shown and nothing is blocked; on
 * sinopia3 nothing is read (no policy there).
 */
export interface CreateGate {
  policy: EnginePolicy | undefined;
  refusal: Refusal | null;
  /** Why the creator may not continue; null = allowed or not known yet. */
  blocked: string | null;
  checking: boolean;
  licence: Licence | null;
  /** Engine fee of the creator's collections when a licence overrides the manifest's (bps), else null. */
  licenceFee: number | null;
  manifestFeeBps: number;
}

export function useCreateGate(engineID: string, params: string): CreateGate {
  const { account } = useWallet();
  const me = account?.address ?? null;
  const on = hasCore4Reads() && Boolean(engineID);
  const engine = useEngine(on ? engineID : undefined);
  const refusal = useQuery({
    queryKey: ck.refusal(engineID, me ?? "", params),
    queryFn: () => creatorReads.createRefusal(engineID, me!, params),
    enabled: on && Boolean(me),
    staleTime: 15_000,
  });
  const policy = engine.data?.policy;
  const licence = useLicence(policy === "licensed" ? engineID : undefined, me);
  const r = refusal.data ? classifyRefusal(refusal.data) : null;
  const l = licence.data ?? null;
  const manifestFeeBps = engine.data?.manifest.feeBps ?? 0;
  return {
    policy,
    refusal: r,
    blocked: r ? refusalMessage(r) : null,
    checking: on && Boolean(me) && refusal.isPending,
    licence: l,
    licenceFee: l && l.feeBps !== -1 ? licenceFeeBps(l, manifestFeeBps) : null,
    manifestFeeBps,
  };
}

export function CreateAccessNotice({ gate }: { gate: CreateGate }) {
  if (!gate.policy && !gate.blocked) return null;
  return (
    <div className="flex flex-col gap-2">
      {gate.policy && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <EnginePolicyBadge policy={gate.policy} /> {POLICY_EXPLAINER[gate.policy]}
        </p>
      )}
      {gate.blocked ? (
        <Notice tone="danger" title="This wallet cannot create with this engine">
          {gate.blocked}
        </Notice>
      ) : gate.licence && gate.policy === "licensed" ? (
        <Notice tone="info" title="Your licence">
          {gate.licence.used} of {gate.licence.maxCollections} collections used. Engine fee{" "}
          {gate.licenceFee !== null
            ? `${bpsText(gate.licenceFee)} of each sale (licence fee, instead of the manifest's ${bpsText(gate.manifestFeeBps)})`
            : `${bpsText(gate.manifestFeeBps)} of each sale (the manifest fee)`}
          , fixed into the collection when you create it; creating is your consent.
        </Notice>
      ) : null}
    </div>
  );
}
