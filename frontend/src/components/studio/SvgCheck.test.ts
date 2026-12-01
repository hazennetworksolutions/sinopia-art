import { describe, expect, it } from "vitest";
import { checkEngineSvg, ENGINE_TARGET_SVG_BYTES } from "./SvgCheck";

const ok = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>';

describe("checkEngineSvg", () => {
  it("is empty for blank input", () => {
    expect(checkEngineSvg("  ")).toEqual({ kind: "empty" });
  });
  it("accepts an allowlisted render and reports its size", () => {
    const v = checkEngineSvg(ok);
    expect(v).toMatchObject({ kind: "ok", bytes: ok.length, big: false });
  });
  it("refuses what core refuses, with a hint", () => {
    const v = checkEngineSvg('<svg xmlns="http://www.w3.org/2000/svg"><style>rect{fill:red}</style></svg>');
    expect(v.kind).toBe("bad");
    if (v.kind === "bad") {
      expect(v.problem).toMatch(/style/);
      expect(v.hint).toMatch(/presentation attributes/);
    }
  });
  it("flags a render above the size target but under the cap", () => {
    const big = ok.replace("</svg>", '<rect width="1" height="1"/>'.repeat(Math.ceil(ENGINE_TARGET_SVG_BYTES / 28) + 1) + "</svg>");
    expect(checkEngineSvg(big)).toMatchObject({ kind: "ok", big: true });
  });
});
