import { describe, expect, it } from "vitest";
import { shareUrl, xIntentUrl } from "./Share";

describe("share links", () => {
  it("builds the canonical URL of a site path", () => {
    expect(shareUrl("/token/?c=9&t=7")).toBe("https://testnet.sinopia.land/token/?c=9&t=7");
  });
  it("encodes text and URL into an X compose link", () => {
    const u = new URL(xIntentUrl("Kilim #7 & more", "https://testnet.sinopia.land/token/?c=9&t=7"));
    expect(u.origin + u.pathname).toBe("https://x.com/intent/post");
    expect(u.searchParams.get("text")).toBe("Kilim #7 & more");
    expect(u.searchParams.get("url")).toBe("https://testnet.sinopia.land/token/?c=9&t=7");
  });
});
