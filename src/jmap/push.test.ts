import { describe, expect, it, vi } from "vitest";
import { SECOND_STEP_REQUIRED } from "@/lib/second-step-required";
import { createJmapClient, type JmapClient, type Session } from "./client";
import { CATCH_UP_AGAIN_MS, PING_SECONDS, parseEvents, subscribeToChanges } from "./push";

describe("parseEvents", () => {
  it("returns complete events and keeps the rest", () => {
    const { events, rest } = parseEvents(
      'event: state\ndata: {"changed":{"b":{"Email":"s1"}}}\n\n: ping\n\nevent: state\ndata: {"cha',
    );
    expect(events).toEqual([{ type: "state", data: '{"changed":{"b":{"Email":"s1"}}}' }]);
    expect(rest).toBe('event: state\ndata: {"cha');
  });
});

describe("subscribeToChanges", () => {
  it("catches up when connected and once more a little later", async () => {
    vi.useFakeTimers();
    const stream = new ReadableStream<Uint8Array>({ start: () => undefined });
    const fetchMock = vi.fn(async () => new Response(stream, { status: 200 }));
    const client = {
      getSession: async () => ({ eventSourceUrl: "/jmap/eventsource/?types={types}" }),
      authHeaders: {},
      fetch: fetchMock,
    } as unknown as JmapClient;
    const connected = vi.fn();
    const stop = subscribeToChanges(client, () => undefined, connected);
    await vi.waitFor(() => expect(connected).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(CATCH_UP_AGAIN_MS);
    expect(connected).toHaveBeenCalledTimes(2);
    stop();
    vi.useRealTimers();
  });

  it("bypasses the HTTP cache, where a second tab's same request would wait for the first", async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(new ReadableStream<Uint8Array>({ start: () => undefined }), { status: 200 }),
    );
    const client = {
      getSession: async () => ({ eventSourceUrl: "/jmap/eventsource/" }),
      authHeaders: {},
      fetch: fetchMock,
    } as unknown as JmapClient;
    const stop = subscribeToChanges(client, () => undefined);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe("no-store");
    stop();
  });

  it("asks for pings more often than Caddy's one-minute idle timeout", async () => {
    const fetchMock = vi.fn(
      async (_url: string) =>
        new Response(new ReadableStream<Uint8Array>({ start: () => undefined }), { status: 200 }),
    );
    const client = {
      getSession: async () => ({ eventSourceUrl: "/jmap/eventsource/?ping={ping}" }),
      authHeaders: {},
      fetch: fetchMock,
    } as unknown as JmapClient;
    const stop = subscribeToChanges(client, () => undefined);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/jmap/eventsource/?ping=${PING_SECONDS}`);
    expect(PING_SECONDS).toBeLessThan(60);
    stop();
  });

  it("führt zur Einrichtung, wenn der Stichtag kommt, während die App nur offen steht", async () => {
    const answers = [
      () => new Response(new ReadableStream({ start: (stream) => stream.close() })),
      () => Response.json({ code: SECOND_STEP_REQUIRED }, { status: 403 }),
    ];
    vi.useFakeTimers();
    const onSecondStepRequired = vi.fn();
    const client = createJmapClient({
      origin: "https://kontext.test",
      session: { eventSourceUrl: "/jmap/eventsource/" } as Session,
      fetch: async () => (answers.shift() ?? Response.error)(),
      onSecondStepRequired,
    });
    const stop = subscribeToChanges(client, () => undefined);
    await vi.advanceTimersByTimeAsync(1_500);
    stop();
    vi.useRealTimers();
    expect(onSecondStepRequired).toHaveBeenCalledOnce();
  });
});
