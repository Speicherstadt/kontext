import { describe, expect, it } from "vitest";
import type { JmapClient } from "./client";
import { markMailboxRead } from "./folders";

describe("marking a whole folder read", () => {
  it("stops with an error when a page changes nothing, instead of asking for ever", async () => {
    let queries = 0;
    // A server that accepts the change but keeps finding the same unread mail.
    const client = {
      request: async () => {
        queries += 1;
        if (queries > 5) throw new Error("asked again and again");
        return [
          ["Email/query", { ids: ["m1"] }, "q"],
          ["Email/get", { list: [{ id: "m1", mailboxIds: { k: true } }] }, "g"],
        ];
      },
      call: async () => ({ updated: { m1: null } }),
    } as unknown as JmapClient;
    await expect(markMailboxRead(client, "a", "k")).rejects.toThrow(/nicht weiter/);
    expect(queries).toBe(2);
  });

  it("marks page after page until no unread mail is left and counts them all", async () => {
    const unread = new Set(Array.from({ length: 300 }, (_, index) => `m${index}`));
    const pages: number[] = [];
    // Ein Ordner, der wie Email/query mit limit 250 ungelesene Mails auf einmal nennt.
    const client = {
      request: async (calls: [string, { limit: number }, string][]) => {
        const [, query] = calls[0]!;
        const ids = [...unread].slice(0, query.limit);
        return [
          ["Email/query", { ids }, "q"],
          ["Email/get", { list: ids.map((id) => ({ id, mailboxIds: { k: true } })) }, "g"],
        ];
      },
      call: async (_method: string, args: { update: Record<string, unknown> }) => {
        const ids = Object.keys(args.update);
        pages.push(ids.length);
        for (const id of ids) unread.delete(id);
        return { updated: Object.fromEntries(ids.map((id) => [id, null])) };
      },
    } as unknown as JmapClient;
    expect(await markMailboxRead(client, "a", "k")).toBe(300);
    expect(pages).toEqual([250, 50]);
  });
});
