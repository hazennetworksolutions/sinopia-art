import { describe, expect, it, vi } from "vitest";

/**
 * The upload creator flow on the sinopia4 profile (WP-F): the build loads
 * deploy/chains/onyx-1.sinopia4.json, so the wizard's messages are built and
 * checked exactly as a `NEXT_PUBLIC_PROFILE=onyx-1.sinopia4` build would.
 * sinopia4's mint.Launch takes a trailing mode (reveal = ""); core runs the
 * upload engine's CheckLaunch (T14), so Bind must precede Launch.
 */

vi.mock("@/config/chain", async (orig) => {
  const actual = await orig<typeof import("@/config/chain")>();
  const raw = (await import("../../../deploy/chains/onyx-1.sinopia4.json")).default;
  return { ...actual, chain: actual.parseProfile(raw), PROFILE_ID: "onyx-1.sinopia4" };
});

const { chain } = await import("@/config/chain");
const { assertAllowed, MsgValidationError } = await import("./msgs");
const { launchMsg, bindMsg } = await import("./uploadTx");

const CALLER = "g1jz6j9hj6rdf5ltl2kcrpa4jwtdh3w30z0yul06";

describe("upload messages on sinopia4", () => {
  it("profile is core 4", () => {
    expect(chain.coreApi).toBe(4);
  });

  it("Launch carries mode '' and passes the allowlist; a 5-arg (sinopia3) Launch is refused", async () => {
    const m = launchMsg(CALLER, "7", "a".repeat(64), 1017, true);
    expect(m.value.args).toEqual(["7", "a".repeat(64), "1017", "true", "", ""]);
    expect(m.value.pkg_path).toMatch(/\/sinopia4\/mint\/v1$/);
    await expect(assertAllowed([m], CALLER)).resolves.toHaveLength(1);
    const old = { ...m, value: { ...m.value, args: m.value.args.slice(0, 5) } };
    await expect(assertAllowed([old], CALLER)).rejects.toThrow(MsgValidationError);
    const open = { ...m, value: { ...m.value, args: [...m.value.args.slice(0, 5), "open"] } };
    await expect(assertAllowed([open], CALLER)).rejects.toThrow(MsgValidationError);
  });

  it("Bind targets the sinopia4 upload adapter", async () => {
    const b = bindMsg(CALLER, "7");
    expect(b.value.pkg_path).toMatch(/\/sinopia4\/engines\/upload$/);
    await expect(assertAllowed([b], CALLER)).resolves.toHaveLength(1);
  });
});
