import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { joinCall } from "./queries";

const key = vi.hoisted(() => ({
  newCallKey: vi.fn<(channelId: string) => Promise<string>>(),
  openCallKey: vi.fn<(channelId: string, sealed: string) => Promise<string>>(),
}));
const store = vi.hoisted(() => ({ enterCall: vi.fn(), callEnded: vi.fn() }));
vi.mock("./call-key", () => key);
vi.mock("./call-store", () => store);

type Sent = { url: string; method?: string; body: unknown };

/** Der Server von Kontext: beantwortet jede Anfrage mit dem nächsten Ticket und merkt sie sich. */
const serverWith = (...tickets: unknown[]) => {
  const sent: Sent[] = [];
  const answers = [...tickets];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      sent.push({ url, method: init?.method, body: JSON.parse(String(init?.body)) });
      return Response.json(answers.shift());
    }),
  );
  return sent;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-02T10:00:00Z"));
  key.newCallKey.mockResolvedValue("sealed-new");
  key.openCallKey.mockImplementation(async (_channel, sealed) => `opened:${sealed}`);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("joinCall", () => {
  it("tritt einem offenen Kanal mit einem Ticket und ohne Schlüssel bei", async () => {
    const sent = serverWith({ token: "t1", url: "wss://livekit.test" });

    await joinCall("c/1", true);

    expect(sent).toEqual([{ url: "/api/calls/c%2F1/join", method: "POST", body: { video: true } }]);
    expect(key.newCallKey).not.toHaveBeenCalled();
    expect(key.openCallKey).not.toHaveBeenCalled();
    expect(store.enterCall.mock.calls).toEqual([
      [
        {
          channelId: "c/1",
          token: "t1",
          url: "wss://livekit.test",
          video: true,
          joinedAt: Date.parse("2026-03-02T10:00:00Z"),
          e2eeKey: undefined,
        },
      ],
    ]);
  });

  it("nimmt die eigene Adresse, wenn der Server keine für LiveKit nennt", async () => {
    serverWith({ token: "t1", url: null });

    await joinCall("c1", false);

    expect(store.enterCall.mock.calls[0]?.[0]).toMatchObject({
      url: `ws://${location.host}`,
      video: false,
    });
  });

  it("öffnet keinen Schlüssel, solange das Ticket den Kanal nicht vertraulich nennt", async () => {
    serverWith({ token: "t1", url: null, confidential: false, sealedKey: "sealed-1" });

    await joinCall("c1", false);

    expect(key.openCallKey).not.toHaveBeenCalled();
    expect(store.enterCall.mock.calls[0]?.[0]).toMatchObject({ token: "t1", e2eeKey: undefined });
  });

  it("öffnet im vertraulichen Kanal den Schlüssel, den schon jemand angelegt hat", async () => {
    const sent = serverWith({ token: "t1", url: null, confidential: true, sealedKey: "sealed-1" });

    await joinCall("c1", false);

    expect(sent).toHaveLength(1);
    expect(key.newCallKey).not.toHaveBeenCalled();
    expect(key.openCallKey.mock.calls).toEqual([["c1", "sealed-1"]]);
    expect(store.enterCall.mock.calls[0]?.[0]).toMatchObject({
      token: "t1",
      e2eeKey: "opened:sealed-1",
    });
  });

  it("legt als Erster einen Schlüssel an und tritt mit dem zweiten Ticket bei", async () => {
    const sent = serverWith(
      { token: "t1", url: "wss://first.test", confidential: true, sealedKey: null },
      { token: "t2", url: "wss://second.test", confidential: true, sealedKey: "sealed-kept" },
    );

    await joinCall("c1", true);

    expect(key.newCallKey.mock.calls).toEqual([["c1"]]);
    expect(sent).toEqual([
      { url: "/api/calls/c1/join", method: "POST", body: { video: true } },
      { url: "/api/calls/c1/join", method: "POST", body: { video: true, sealedKey: "sealed-new" } },
    ]);
    // Es gilt, was der Server behalten hat: Kam jemand zuvor, ist es dessen Schlüssel.
    expect(key.openCallKey.mock.calls).toEqual([["c1", "sealed-kept"]]);
    expect(store.enterCall.mock.calls).toEqual([
      [
        {
          channelId: "c1",
          token: "t2",
          url: "wss://second.test",
          video: true,
          joinedAt: Date.parse("2026-03-02T10:00:00Z"),
          e2eeKey: "opened:sealed-kept",
        },
      ],
    ]);
  });

  it("tritt nicht bei, wenn sich der Schlüssel nicht öffnen lässt", async () => {
    serverWith({ token: "t1", url: null, confidential: true, sealedKey: "sealed-1" });
    key.openCallKey.mockRejectedValue(new Error("gesperrt"));

    await expect(joinCall("c1", false)).rejects.toThrow("gesperrt");

    expect(store.enterCall).not.toHaveBeenCalled();
  });

  it("tritt nicht bei, wenn der Server das Ticket verweigert", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "voll" }, { status: 409 })),
    );

    await expect(joinCall("c1", false)).rejects.toThrow("voll");

    expect(store.enterCall).not.toHaveBeenCalled();
  });
});
