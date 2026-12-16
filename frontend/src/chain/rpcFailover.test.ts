import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chain } from "@/config/chain";

/**
 * Read failover with a node made unreachable in a fake fetch (no live node is
 * touched): every read path walks the profile's endpoints in order.
 */

const host = (u: string) => new URL(u).host;
const b64 = (s: string) => btoa(s);

function abci(data: string | null, log = "", error: unknown = null): Response {
  return new Response(JSON.stringify({ result: { response: { ResponseBase: { Data: data === null ? null : b64(data), Error: error, Log: log } } } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

let down = new Set<string>();
let calls: string[] = [];
let answer: (url: string) => Response = () => abci('("ok" string)');

beforeEach(() => {
  vi.resetModules();
  down = new Set();
  calls = [];
  answer = () => abci('("ok" string)');
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(host(url));
      if (down.has(host(url))) throw new TypeError("fetch failed");
      return answer(url);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("RPC read failover", () => {
  it("needs at least two endpoints in the profile", () => {
    expect(chain.rpc.length).toBeGreaterThanOrEqual(2);
    expect(chain.indexer.length).toBeGreaterThanOrEqual(2);
  });

  it("falls over to the next node when the first one is down", async () => {
    const { qeval } = await import("./rpc");
    down.add(host(chain.rpc[0]!));
    await expect(qeval("gno.land/r/x/core", "Version()")).resolves.toBe('("ok" string)');
    expect(calls).toEqual([host(chain.rpc[0]!), host(chain.rpc[1]!)]);
  });

  it("works the other way round too: the second node down changes nothing", async () => {
    const { qeval } = await import("./rpc");
    down.add(host(chain.rpc[1]!));
    await expect(qeval("gno.land/r/x/core", "Version()")).resolves.toBe('("ok" string)');
    expect(calls).toEqual([host(chain.rpc[0]!)]);
  });

  it("a read pinned to a node that is down falls back and names the node that answered", async () => {
    const { qeval, answeredHost } = await import("./rpc");
    const pin = chain.rpc.length - 1;
    down.add(host(chain.rpc[pin]!));
    expect(answeredHost(pin)).toBeNull();
    await expect(qeval("gno.land/r/x/core", "Provenance(\"1\")", { endpoint: pin })).resolves.toBe('("ok" string)');
    expect(answeredHost(pin)).toBe(host(chain.rpc[0]!));
  });

  it("a pinned read that its node answers stays on that node", async () => {
    const { qeval, answeredHost } = await import("./rpc");
    const pin = chain.rpc.length - 1;
    await qeval("gno.land/r/x/core", "Provenance(\"1\")", { endpoint: pin });
    expect(calls).toEqual([host(chain.rpc[pin]!)]);
    expect(answeredHost(pin)).toBe(host(chain.rpc[pin]!));
  });

  it("a chain error is an answer and is not retried on another node", async () => {
    const { qeval } = await import("./rpc");
    answer = () => abci(null, "panic: boom", { message: "boom" });
    await expect(qeval("gno.land/r/x/core", "Boom()")).rejects.toThrow();
    expect(calls).toEqual([host(chain.rpc[0]!)]);
  });

  it("reports a transport error only when every node is down", async () => {
    const { qeval } = await import("./rpc");
    chain.rpc.forEach((u) => down.add(host(u)));
    await expect(qeval("gno.land/r/x/core", "Version()")).rejects.toThrow(/all RPC endpoints failed/);
  });

  it("reads the head height from the next node", async () => {
    const { latestHeight } = await import("./rpc");
    down.add(host(chain.rpc[0]!));
    answer = () => new Response(JSON.stringify({ result: { sync_info: { latest_block_height: "2350000" } } }));
    await expect(latestHeight()).resolves.toBe(2_350_000);
  });

  it("measures the block time on the next node", async () => {
    const { measureBlockMs } = await import("./blockTime");
    down.add(host(chain.rpc[0]!));
    answer = (url) =>
      url.includes("/status")
        ? new Response(JSON.stringify({ result: { sync_info: { latest_block_height: "12000", latest_block_time: "2026-12-16T10:00:00Z" } } }))
        : new Response(JSON.stringify({ result: { block: { header: { time: "2026-12-16T07:50:00Z" } } } }));
    await expect(measureBlockMs()).resolves.toBe(3900);
  });

  it("reads the indexer from the next endpoint", async () => {
    const { tokenHistory } = await import("./indexer");
    down.add(host(chain.indexer[0]!));
    answer = () => new Response(JSON.stringify({ data: { getTransactions: [] } }), { headers: { "content-type": "application/json" } });
    await expect(tokenHistory("1", "1", 0)).resolves.toEqual([]);
    expect(calls).toEqual([host(chain.indexer[0]!), host(chain.indexer[1]!)]);
  });
});
