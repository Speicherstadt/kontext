import { describe, expect, it } from "vitest";
import type { JmapClient } from "./client";
import { getThreads } from "./threads";

const clientWith = (list: { id: string; threadId: string }[] | undefined) => {
  const asked: unknown[] = [];
  const client = {
    request: async (calls: [string, Record<string, unknown>, string][]) => {
      asked.push(calls[0]![1].ids);
      return [
        ["Thread/get", {}, "t"],
        ["Email/get", { list }, "g"],
      ];
    },
  } as unknown as JmapClient;
  return { client, asked };
};

describe("getThreads", () => {
  it("puts each mail under its thread, in the order Stalwart gives", async () => {
    const mails = [
      { id: "m1", threadId: "b" },
      { id: "m2", threadId: "a" },
      { id: "m3", threadId: "b" },
    ];
    const { client, asked } = clientWith(mails);
    expect(await getThreads(client, "acc", ["b", "a", "b", "leer"])).toEqual({
      b: [mails[0], mails[2]],
      a: [mails[1]],
    });
    expect(asked).toEqual([["b", "a", "leer"]]);
  });

  it("asks nothing without threads, and reads an answer without a list", async () => {
    const { client, asked } = clientWith(undefined);
    expect(await getThreads(client, "acc", [])).toEqual({});
    expect(asked).toEqual([]);
    expect(await getThreads(client, "acc", ["a"])).toEqual({});
  });
});
