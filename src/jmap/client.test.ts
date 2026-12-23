import { describe, expect, it, vi } from "vitest";
import { basicAuth, createJmapClient, isConcurrencyLimit } from "./client";

const SESSION = {
  apiUrl: "http://stalwart.test/jmap/",
  downloadUrl: "http://stalwart.test/jmap/download/{accountId}/{blobId}/{name}?accept={type}",
  uploadUrl: "http://stalwart.test/jmap/upload/{accountId}/",
  eventSourceUrl: "http://stalwart.test/jmap/eventsource/",
  accounts: {},
  primaryAccounts: {},
  capabilities: {},
  username: "jonas@weber-haustechnik.test",
  state: "s1",
};

/** What Stalwart answers when more requests of the account run at once than it takes. */
const busy = () =>
  Response.json(
    {
      type: "urn:ietf:params:jmap:error:limit",
      status: 400,
      limit: "maxConcurrentRequests",
      detail: "The request exceeds the maximum number of concurrent requests.",
    },
    { status: 400 },
  );

/** A server that is busy `times` times on /jmap/, then answers; it counts the API requests. */
const busyServer = (times: number) => {
  let apiCalls = 0;
  const fetch = (async (input: string) => {
    if (input.endsWith("/jmap/session")) return Response.json(SESSION);
    apiCalls++;
    return apiCalls <= times
      ? busy()
      : Response.json({ methodResponses: [["Mailbox/get", { list: [] }, "0"]] });
  }) as typeof globalThis.fetch;
  return { fetch, apiCalls: () => apiCalls };
};

const clientOf = (fetch: typeof globalThis.fetch) =>
  createJmapClient({ origin: "http://localhost", fetch, wait: async () => {} });

describe("isConcurrencyLimit", () => {
  it("knows Stalwart's answer to too many requests at once", async () => {
    expect(await isConcurrencyLimit(busy())).toBe(true);
  });

  it("leaves other errors alone", async () => {
    const tooLarge = Response.json(
      { type: "urn:ietf:params:jmap:error:limit", status: 400, limit: "maxCallsInRequest" },
      { status: 400 },
    );
    expect(await isConcurrencyLimit(tooLarge)).toBe(false);
    expect(await isConcurrencyLimit(new Response("kaputt", { status: 400 }))).toBe(false);
    expect(await isConcurrencyLimit(new Response("{}", { status: 500 }))).toBe(false);
  });
});

describe("a busy server", () => {
  it("is asked again until it answers", async () => {
    const server = busyServer(2);
    const { list } = await clientOf(server.fetch).call<{ list: unknown[] }>("Mailbox/get", {});
    expect(list).toEqual([]);
    expect(server.apiCalls()).toBe(3);
  });

  it("gives up after a few tries with the server's answer", async () => {
    const server = busyServer(Number.POSITIVE_INFINITY);
    await expect(clientOf(server.fetch).call("Mailbox/get", {})).rejects.toMatchObject({
      status: 400,
    });
    expect(server.apiCalls()).toBe(5);
  });

  it("waits longer before each new try, and not after the last", async () => {
    // Die Pausen, die der Client vor jedem neuen Versuch macht.
    const pausesOf = async (busyTimes: number) => {
      const pauses: number[] = [];
      const wait = async (ms: number) => pauses.push(ms);
      const client = createJmapClient({
        origin: "http://x",
        fetch: busyServer(busyTimes).fetch,
        wait,
      });
      await client.call("Mailbox/get", {}).catch(() => undefined);
      return pauses;
    };
    expect(await pausesOf(2)).toEqual([100, 300]);
    expect(await pausesOf(Number.POSITIVE_INFINITY)).toEqual([100, 300, 1_000, 2_000]);
  });
});

describe("downloadHead", () => {
  /** A server with a file of `size` bytes; it counts what it sends and may ignore Range. */
  const fileServer = (size: number, honorsRange: boolean) => {
    const seen: { range: string | null; sent: number } = { range: null, sent: 0 };
    const fetch = (async (input: string, init: RequestInit = {}) => {
      if (input.endsWith("/jmap/session")) return Response.json(SESSION);
      seen.range = new Headers(init.headers).get("range");
      const length = honorsRange ? 1024 : size;
      let at = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (at >= length) return controller.close();
          const chunk = new Uint8Array(Math.min(256, length - at)).fill(0x41);
          at += chunk.length;
          seen.sent = at;
          controller.enqueue(chunk);
        },
      });
      return new Response(body, { status: honorsRange ? 206 : 200 });
    }) as typeof globalThis.fetch;
    return { fetch, seen };
  };

  it("asks only for the first bytes", async () => {
    const server = fileServer(10_000_000, true);
    const head = await clientOf(server.fetch).downloadHead("acc", "b1", "a.pdf", "x/y", 1024);
    expect(head.length).toBe(1024);
    expect(server.seen.range).toBe("bytes=0-1023");
  });

  it("stops reading when the server sends the whole file", async () => {
    const server = fileServer(10_000_000, false);
    const head = await clientOf(server.fetch).downloadHead("acc", "b1", "a.pdf", "x/y", 1024);
    expect(head.length).toBe(1024);
    expect(server.seen.sent).toBeLessThan(4096);
  });

  it("gives what there is of a short file", async () => {
    const server = fileServer(10, false);
    const head = await clientOf(server.fetch).downloadHead("acc", "b1", "a.txt", "x/y", 1024);
    expect(head.length).toBe(10);
  });

  it("fails on an error", async () => {
    const fetch = (async (input: string) =>
      input.endsWith("/jmap/session")
        ? Response.json(SESSION)
        : new Response("weg", { status: 404 })) as typeof globalThis.fetch;
    await expect(clientOf(fetch).downloadHead("acc", "b1", "a", "x/y", 1024)).rejects.toThrow();
  });
});

describe("basicAuth", () => {
  it("writes name and password as UTF-8", () => {
    // Das Beispiel aus RFC 7617 §2.1.
    expect(basicAuth({ username: "test", password: "123£" })).toBe("Basic dGVzdDoxMjPCow==");
  });
});

/** Stalwart, das in jeder Antwort den Stand der Sitzung nennt (`sessionState`, RFC 8620 §3.4). */
const sharingServer = () => {
  const now = { state: "s1", accounts: {} as Record<string, unknown> };
  const seen = { sessions: 0 };
  const fetch = (async (input: string) => {
    if (input.endsWith("/jmap/session")) {
      seen.sessions++;
      return Response.json({ ...SESSION, ...now });
    }
    return Response.json({
      methodResponses: [["error", { type: "accountNotFound" }, "0"]],
      sessionState: now.state,
    });
  }) as typeof globalThis.fetch;
  /** Sandra gibt frei oder entzieht: andere Konten, anderer Stand. */
  const change = (state: string, accounts: string[]) => {
    now.state = state;
    now.accounts = Object.fromEntries(
      accounts.map((id) => [
        id,
        { name: id, isPersonal: false, isReadOnly: false, accountCapabilities: {} },
      ]),
    );
  };
  return { fetch, change, seen };
};

describe("the session after a share is given or taken back", () => {
  const ask = (client: ReturnType<typeof clientOf>) =>
    client.call("Mailbox/get", {}).catch(() => undefined);

  it("is fetched again and told, also when the answer is an error", async () => {
    const server = sharingServer();
    const client = clientOf(server.fetch);
    const told: string[][] = [];
    client.onSessionChange((session) => told.push(Object.keys(session.accounts)));
    await ask(client);
    server.change("s2", ["sandra"]);
    await ask(client);
    await expect.poll(() => told).toEqual([["sandra"]]);
    expect(Object.keys((await client.getSession()).accounts)).toEqual(["sandra"]);
    // Entzogen: Stalwart ist wieder beim ersten Stand.
    server.change("s1", []);
    await ask(client);
    await expect.poll(() => told).toEqual([["sandra"], []]);
  });

  it("is fetched once for many answers, and not while nothing changed", async () => {
    const server = sharingServer();
    const client = clientOf(server.fetch);
    await ask(client);
    await Promise.all([ask(client), ask(client)]);
    expect(server.seen.sessions).toBe(1);
    server.change("s2", ["sandra"]);
    await Promise.all([ask(client), ask(client), ask(client)]);
    await expect
      .poll(async () => Object.keys((await client.getSession()).accounts))
      .toEqual(["sandra"]);
    expect(server.seen.sessions).toBe(2);
  });

  it("is told to nobody who stopped listening", async () => {
    const server = sharingServer();
    const client = clientOf(server.fetch);
    const listener = vi.fn();
    client.onSessionChange(listener)();
    await ask(client);
    server.change("s2", ["sandra"]);
    await ask(client);
    await expect.poll(() => server.seen.sessions).toBe(2);
    expect(listener).not.toHaveBeenCalled();
  });
});
