import { BRAND } from "@/config/brand";
import { chain, gnowebUrl } from "@/config/chain";

/** Gateway hosts from the chain profile, for the privacy note (D9). */
function gatewayHosts(): string[] {
  return chain.ipfsGateways.map((g) => {
    try {
      return new URL(g.url).host;
    } catch {
      return g.url;
    }
  });
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="wrap flex flex-col gap-4 py-10 text-sm text-muted md:flex-row md:items-center md:justify-between">
        <p>
          {BRAND.name} · {BRAND.tagline}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-2">
          {/* Attribution required by the licence of the gno packages the realms build on (p/drand/v0: Strong Attribution). */}
          <a className="link font-semibold" href="https://gno.land" target="_blank" rel="noopener noreferrer">
            Built on gno.land
          </a>
          <a className="link" href={gnowebUrl(chain.realms.gallery)} target="_blank" rel="noopener noreferrer">
            Gallery on gno.land
          </a>
          <a className="link" href={gnowebUrl(chain.realms.core)} target="_blank" rel="noopener noreferrer">
            Core realm
          </a>
          <a className="link" href="mailto:hello@sinopia.land">
            hello@sinopia.land
          </a>
          <span className="font-mono">{chain.chainId}</span>
        </p>
      </div>
      {chain.ipfsGateways.length > 0 && (
        <div className="wrap pb-10 text-xs text-muted" data-testid="gateway-privacy">
          <p className="max-w-3xl">
            <span className="font-semibold text-ink-2">Privacy:</span> IPFS artworks are fetched by your browser from these gateways
            only: {gatewayHosts().join(", ")}. They see your IP address; every file is checked against its on-chain sha256 before it
            is shown.
          </p>
        </div>
      )}
    </footer>
  );
}
