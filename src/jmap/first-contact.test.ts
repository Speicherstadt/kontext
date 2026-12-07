import { describe, expect, it } from "vitest";
import type { FirstContactAsk } from "@/lib/first-contact";
import type { Invocation, JmapClient } from "./client";
import { haveEarlierMails } from "./first-contact";

/** A client answering each Email/query with a mail when its account is in `withMail`. */
const fakeClient = (withMail: Set<string>) => {
  const requests: Invocation[][] = [];
  const client = {
    request: async (calls: Invocation[]) => {
      requests.push(calls);
      return calls.map(([name, args, id]) => [
        name,
        { ids: withMail.has(String(args.accountId)) ? ["e1"] : [] },
        id,
      ]);
    },
  } as unknown as JmapClient;
  return { client, requests };
};

const ask = (accountId: string): FirstContactAsk => ({
  accountId,
  emailId: `mail-${accountId}`,
  address: "neu@kunde.example",
  before: "2026-12-01T10:00:00Z",
});

describe("haveEarlierMails", () => {
  it("asks about a page's senders in one request, one Email/query each, limit 1", async () => {
    const { client, requests } = fakeClient(new Set(["b"]));
    expect(await haveEarlierMails(client, [ask("a"), ask("b"), ask("c")])).toEqual([
      false,
      true,
      false,
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.map(([name]) => name)).toEqual([
      "Email/query",
      "Email/query",
      "Email/query",
    ]);
    expect(requests[0]![0]![1]).toMatchObject({ accountId: "a", limit: 1 });
  });

  it("stays within Stalwart's 16 calls per request", async () => {
    const { client, requests } = fakeClient(new Set());
    const asks = Array.from({ length: 17 }, (_, index) => ask(String(index)));
    expect(await haveEarlierMails(client, asks)).toHaveLength(17);
    expect(requests.map((calls) => calls.length)).toEqual([16, 1]);
  });
});
