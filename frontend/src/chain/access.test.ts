import { describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { bpsText, classifyRefusal, licenceFeeBps, parseLicenceFee, parseMaxCollections, refusalMessage } from "./access";
import { liveRealms } from "./realms.live";
import { allowedCalls, assertAllowed, grantLicenceMsg, MsgValidationError, revokeLicenceMsg, setEnginePolicyMsg, type MsgCall } from "./msgs";

/**
 * Engine access policy helpers (sinopia4 core, I-19) and their absence on the
 * default sinopia3 profile. The sinopia4 reads and messages are checked
 * against the core's golden output in core4.test.ts.
 */

const ID = "gno.land/r/test/ccart";
const AUTHOR = "g1vd3j6ct4w35x7ujlta047h6lta047h6lyp2c99";
const CREATOR = "g1vd3j6cmjv4shgmmjta047h6lta047h6l02wf4u";

describe("classifyRefusal / refusalMessage (core access.gno texts)", () => {
  const cases: [string, ReturnType<typeof classifyRefusal>, RegExp | null][] = [
    ["", { kind: "none" }, null],
    [`engine ${ID} is closed: only its author ${AUTHOR} creates collections with it`, { kind: "closed", author: AUTHOR }, /^Closed — only the author can create/],
    [`engine ${ID} is licensed: ${CREATOR} holds no licence from its author ${AUTHOR}`, { kind: "no-licence", author: AUTHOR }, /^Licensed — you hold no licence/],
    [`the licence of ${CREATOR} on ${ID} is used up (2/2 collections)`, { kind: "used-up", used: 2, max: 2 }, /used up — you have created 2 of the 2/],
    [`engine ${ID} with these params already backs collection 17 of another creator; choose other params`, { kind: "params", cid: "17" }, /collection #17 of another creator/],
    ["engine is not claimed by its author yet", { kind: "unclaimed", text: "engine is not claimed by its author yet" }, /not claimed/],
    ["engine is deprecated", { kind: "deprecated", text: "engine is deprecated" }, /deprecated/],
    [`engine is superseded by ${ID}`, { kind: "superseded", text: `engine is superseded by ${ID}` }, /superseded by gno\.land\/r\/test\/ccart: no new/],
    ["paused: create", { kind: "paused", text: "paused: create" }, /paused/],
    [`unknown engine ${ID}`, { kind: "unknown-engine", text: `unknown engine ${ID}` }, /not registered/],
    ["something new", { kind: "other", text: "something new" }, /^Core refuses: something new$/],
  ];
  it.each(cases)("%s", (text, kind, msg) => {
    const r = classifyRefusal(text);
    expect(r).toEqual(kind);
    if (msg) expect(refusalMessage(r)).toMatch(msg);
    else expect(refusalMessage(r)).toBeNull();
  });
});

describe("licence fee and form parsing", () => {
  it("licenceFeeBps: -1 = the manifest fee", () => {
    expect(licenceFeeBps({ feeBps: -1 }, 100)).toBe(100);
    expect(licenceFeeBps({ feeBps: 0 }, 100)).toBe(0);
    expect(licenceFeeBps({ feeBps: 250 }, 100)).toBe(250);
  });
  it("bpsText", () => {
    expect(bpsText(100)).toBe("1%");
    expect(bpsText(150)).toBe("1.5%");
    expect(bpsText(25)).toBe("0.25%");
    expect(bpsText(0)).toBe("0%");
  });
  it("parseLicenceFee: blank = -1, 0..5% with two decimals", () => {
    expect(parseLicenceFee("")).toBe(-1);
    expect(parseLicenceFee(" 0 ")).toBe(0);
    expect(parseLicenceFee("1.25")).toBe(125);
    expect(parseLicenceFee("5")).toBe(500);
    for (const bad of ["5.01", "-1", "1.234", "abc", "1e2", "6"]) expect(parseLicenceFee(bad), bad).toBeNull();
  });
  it("parseMaxCollections: 1..1000", () => {
    expect(parseMaxCollections("1")).toBe(1);
    expect(parseMaxCollections("1000")).toBe(1000);
    for (const bad of ["0", "1001", "01", "1.5", "", "-3"]) expect(parseMaxCollections(bad), bad).toBeNull();
  });
});

describe("sinopia3 profile: no access policy", () => {
  it("is core 3", () => {
    expect(chain.coreApi).toBe(3);
  });

  it("builders refuse, the allowlist has none of the calls", async () => {
    expect(() => setEnginePolicyMsg(CREATOR, ID, "open")).toThrow(/not available on this core/);
    expect(() => grantLicenceMsg(AUTHOR, ID, CREATOR, 1, -1)).toThrow(/not available on this core/);
    expect(() => revokeLicenceMsg(AUTHOR, ID, CREATOR)).toThrow(/not available on this core/);
    const funcs = allowedCalls().map((c) => c.func);
    for (const f of ["SetEnginePolicy", "GrantLicence", "RevokeLicence"]) expect(funcs).not.toContain(f);
    const forged: MsgCall = {
      type: "/vm.m_call",
      value: { caller: CREATOR, send: "", max_deposit: "100000ugnot", pkg_path: chain.realms.core, func: "SetEnginePolicy", args: [ID, "open"] },
    };
    await expect(assertAllowed([forged], CREATOR)).rejects.toThrow(MsgValidationError);
  });

  it("reads answer 'not available' without a chain read", async () => {
    expect(await liveRealms.enginePolicy(ID)).toBeNull();
    expect(await liveRealms.licence(ID, CREATOR)).toBeNull();
    expect(await liveRealms.licences(ID, 0, 50)).toEqual([]);
    expect(await liveRealms.paramsTaken(ID, "p1")).toBe("");
    expect(await liveRealms.createRefusal(ID, CREATOR, "p1")).toBeNull();
  });
});
