import { describe, expect, it } from "vitest";
import { expectString, gnoAddress, gnoString, parseQEval, unquoteGo } from "./gnoValue";

// Raw qeval outputs recorded from onyx-1 on 2026-10-31.
const ONYX = {
  escapes: String.raw`("a\nb\t\"q\" \\ 5" string)`,
  username: `("moul" string)`,
  nilUser: `(nil *gno.land/r/sys/users.UserData)`,
  user: `(&(struct{("g1manfred47kzduec920z88wfr64ylksmdcedlf5" .uverse.address),("moul" string),(false bool)} gno.land/r/sys/users.UserData) *gno.land/r/sys/users.UserData)`,
};

describe("qeval parsing", () => {
  it("decodes Go escapes in one pass (old bug: \\n became n)", () => {
    expect(expectString(ONYX.escapes)).toBe('a\nb\t"q" \\ 5');
  });

  it("keeps an escaped backslash followed by n as two characters", () => {
    expect(unquoteGo(String.raw`"\\n"`)).toBe("\\n");
  });

  it("decodes \\x bytes as UTF-8 and \\u code points", () => {
    expect(unquoteGo(String.raw`"\xc3\xa7 ü \U0001F600"`)).toBe("ç ü 😀");
  });

  it("rejects unknown escapes instead of guessing", () => {
    expect(() => unquoteGo(String.raw`"\q"`)).toThrow();
  });

  it("parses a nil pointer as null", () => {
    expect(parseQEval(ONYX.nilUser)[0]?.value).toBeNull();
  });

  it("parses a pointer-to-struct into positional fields", () => {
    expect(parseQEval(ONYX.user)[0]?.value).toEqual(["g1manfred47kzduec920z88wfr64ylksmdcedlf5", "moul", false]);
  });

  it("splits multiple return values", () => {
    const out = parseQEval(`("data:x" string)\n(undefined)`);
    expect(out.map((g) => g.value)).toEqual(["data:x", null]);
  });

  it("keeps int64 beyond 2^53 exact", () => {
    expect(parseQEval(`(9223372036854775807 int64)`)[0]?.value).toBe(9223372036854775807n);
    expect(parseQEval(`(42 int64)`)[0]?.value).toBe(42);
  });

  it("does not split on parentheses inside strings", () => {
    expect(expectString(`(") ( \\" )" string)`)).toBe(`) ( " )`);
  });
});

describe("qeval arguments", () => {
  it("escapes backslashes before quotes", () => {
    expect(gnoString(`a"b\\`)).toBe(String.raw`"a\"b\\"`);
  });
  it("rejects control characters that would split the payload", () => {
    expect(() => gnoString("1\nevil")).toThrow();
  });
  it("only accepts real bech32 addresses", () => {
    expect(gnoAddress("g1manfred47kzduec920z88wfr64ylksmdcedlf5")).toBe('address("g1manfred47kzduec920z88wfr64ylksmdcedlf5")');
    expect(() => gnoAddress('g1") + evil("')).toThrow();
  });
});
