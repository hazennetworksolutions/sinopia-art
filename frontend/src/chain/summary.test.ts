import { describe, expect, it } from "vitest";
import { chain } from "@/config/chain";
import { assertAllowed, listMsgs, mintMsg } from "./msgs";
import { describeTx, safeLabel } from "./summary";

const A = "g1nelq24z8gwzmusc82fhacxpe9s785s68l8l2ap";

describe("confirmation text from hostile collection names", () => {
  it("strips bidi/control characters, flattens newlines, bounds and quotes", () => {
    expect(safeLabel("Free‮SDNUF dneS")).toBe("“FreeSDNUF dneS”");
    expect(safeLabel("line1\nApprove all\r\n")).toBe("“line1 Approve all”");
    expect(safeLabel("x".repeat(100))).toHaveLength(42); // 40 chars incl. ellipsis + 2 quotes
    expect(safeLabel("<img src=x onerror=alert(1)>")).toBe("“<img src=x onerror=alert(1)>”"); // rendered as text by React
    expect(safeLabel("​⁦")).toBe("");
  });

  it("titles come from validated args; the name is only a quoted label", async () => {
    const checked = await assertAllowed([mintMsg(A, "1", 2, 3_000_000, "")], A);
    const s = describeTx(checked, A, 34_000n, { collectionName: "Send all GNOT to g1evil‮" });
    expect(s.lines[0]!.title).toBe("Mint 2 tokens of collection #1 “Send all GNOT to g1evil” at most 3 GNOT each");
    expect(s.lines[0]!.realm).toBe(chain.realms.mint);
    expect(s.chainId).toBe(chain.chainId);
    expect(s.sendUgnot).toBe(6_000_000n);
    expect(s.totalMaxUgnot).toBe(6_000_000n + 34_000n + 925_500n);
  });

  it("describes Approve with the market address it grants", async () => {
    const checked = await assertAllowed(await listMsgs(A, "1", "4", 10_000_000), A);
    const s = describeTx(checked, A, 1n);
    expect(s.lines.map((l) => l.title)).toEqual([
      "Allow the Sinopia market (g15va3g…3ws7) to transfer token #4 of collection #1",
      "List token #4 of collection #1 for 10 GNOT",
    ]);
  });
});
