import { describe, expect, it } from "vitest";
import type { SenderAsk } from "@/lib/sender-history";
import type { Invocation, JmapClient } from "./client";
import { senderHistory } from "./sender-history";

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

const ask = (accountId: string): SenderAsk => ({
  accountId,
  emailId: `mail-${accountId}`,
  address: "neu@kunde.example",
  before: "2026-12-01T10:00:00Z",
});

describe("senderHistory", () => {
  it("asks about a page's senders in one request, one Email/query each, limit 1", async () => {
    const { client, requests } = fakeClient(new Set(["b"]));
    expect(await senderHistory(client, [ask("a"), ask("b"), ask("c")])).toEqual([
      { earlier: false, spamSince: null },
      { earlier: true, spamSince: null },
      { earlier: false, spamSince: null },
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
    expect(await senderHistory(client, asks)).toHaveLength(17);
    expect(requests.map((calls) => calls.length)).toEqual([16, 1]);
  });

  it("sends one request after the other: Stalwart takes 4 of an account at once by default", async () => {
    // maxConcurrentRequests (crates/registry/src/schema/structs_impl.rs, `Jmap::default`); the
    // list, the open mail and the photos ask at the same time.
    let open = 0;
    let most = 0;
    const client = {
      request: async (calls: Invocation[]) => {
        open += 1;
        most = Math.max(most, open);
        await new Promise((resolve) => setTimeout(resolve, 5));
        open -= 1;
        return calls.map(([name, , id]) => [name, { ids: [] }, id]);
      },
    } as unknown as JmapClient;
    const asks = Array.from({ length: 50 }, (_, index) => ask(String(index)));
    expect(await senderHistory(client, asks)).toHaveLength(50);
    expect(most).toBe(1);
  });
});

describe("senderHistory im Spam", () => {
  const spamAsk = (accountId: string, address: string) => ({
    ...ask(accountId),
    address,
    junkId: `${accountId}-junk`,
  });

  /** Im Spam von Konto a liegt eine Mail von neu@. */
  const withSpam = () => {
    const requests: Invocation[][] = [];
    const client = {
      request: async (calls: Invocation[]) => {
        requests.push(calls);
        return calls.map(([name, args, id]) => [
          name,
          name === "Email/get" && args.accountId === "a"
            ? {
                list: [
                  {
                    from: [{ name: null, email: "Neu@kunde.example" }],
                    receivedAt: "2026-11-02T10:00:00Z",
                  },
                ],
              }
            : { ids: [], list: [] },
          id,
        ]);
      },
    } as unknown as JmapClient;
    return { client, requests };
  };

  it("fragt je Konto einmal für alle Absender, in derselben Anfrage wie nach früheren Mails", async () => {
    const { client, requests } = withSpam();
    const asks = [
      spamAsk("a", "neu@kunde.example"),
      spamAsk("a", "zweite@kunde.example"),
      spamAsk("b", "neu@kunde.example"),
    ];
    expect(await senderHistory(client, asks)).toEqual([
      { earlier: false, spamSince: "2026-11-02T10:00:00Z" },
      { earlier: false, spamSince: null },
      { earlier: false, spamSince: null },
    ]);
    expect(requests).toHaveLength(1);
    // Drei Absender, dazu Email/query und Email/get je Konto.
    expect(requests[0]!.map(([name]) => name)).toEqual([
      "Email/query",
      "Email/get",
      "Email/query",
      "Email/get",
      ...Array(3).fill("Email/query"),
    ]);
  });

  it("trennt Email/get nie von der Abfrage, auf die es sich bezieht", async () => {
    const { client, requests } = withSpam();
    const asks = Array.from({ length: 15 }, (_, i) => spamAsk("a", `s${i}@kunde.example`));
    await senderHistory(client, asks);
    expect(requests.map((calls) => calls.length)).toEqual([16, 1]);
    expect(requests[0]!.slice(0, 2).map(([name]) => name)).toEqual(["Email/query", "Email/get"]);
  });
});
