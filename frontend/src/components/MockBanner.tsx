import { MOCK_MODE } from "@/config/chain";

/** Shown on every page while screens are served by the mock realm adapter. */
export function MockBanner() {
  if (!MOCK_MODE) return null;
  return (
    <div className="border-b border-accent/40 bg-accent-soft">
      <p className="wrap py-2 text-center text-xs text-ink-2">
        <strong className="text-accent">Preview data.</strong> Every collection, token and transaction on this build is simulated in your
        browser.
      </p>
    </div>
  );
}
