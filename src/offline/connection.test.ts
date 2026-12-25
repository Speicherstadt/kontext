import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@/jmap/client";
import { readingOffline } from "@/lib/reading-offline";
import { guardedFetch, RETRY_MS, SLOW_MS, watchConnection } from "./connection";

type Answer = "signed-in" | "signed-out" | "unknown";

const session = (...ids: string[]) =>
  ({ accounts: Object.fromEntries(ids.map((id) => [id, {}])) }) as unknown as Session;

const setup = () => {
  const queryClient = new QueryClient();
  const server: { answer: Answer; session: string; accounts: string[] } = {
    answer: "signed-in",
    session: "s1",
    accounts: ["me", "info"],
  };
  const deps = {
    queryClient,
    own: "s1",
    copy: { read: vi.fn(async () => [{ key: ["me", "email", "m1"], data: { id: "m1" }, at: 1 }]) },
    ask: vi.fn(async () => server.answer),
    session: () => server.session,
    fetchSession: vi.fn(async () => session(...server.accounts)),
    onSignedOut: vi.fn(),
    onOtherSession: vi.fn(),
  };
  const connection = watchConnection(deps);
  stops.push(connection.stop);
  return { queryClient, server, deps, connection };
};
const stops: (() => void)[] = [];
const settle = () => vi.advanceTimersByTimeAsync(0);
const online = (event: "online" | "offline") => window.dispatchEvent(new Event(event));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  readingOffline.set(false);
  vi.useRealTimers();
});

describe("watchConnection", () => {
  it("liest ohne Netz vom Gerät", async () => {
    const { queryClient } = setup();
    online("offline");
    await settle();
    expect(readingOffline.get()).toBe(true);
    expect(queryClient.getQueryData(["me", "email", "m1"])).toEqual({ id: "m1" });
  });

  it("auch, wenn das Gerät sich online glaubt, der Server aber nicht zu erreichen ist", async () => {
    const { server, connection } = setup();
    server.answer = "unknown";
    connection.failed();
    await settle();
    expect(readingOffline.get()).toBe(true);
  });

  it("eine einzelne gescheiterte Anfrage ist noch kein Ausfall", async () => {
    const { connection } = setup();
    connection.failed();
    await settle();
    expect(readingOffline.get()).toBe(false);
  });

  it("kommt das Netz wieder, lädt alles neu, und was nicht mehr geteilt ist, geht", async () => {
    const { queryClient, server } = setup();
    queryClient.setQueryData(["session"], session("me", "info"));
    queryClient.setQueryData(["info", "email", "m9"], { id: "m9" });
    online("offline");
    await settle();
    server.accounts = ["me"];
    online("online");
    await settle();
    expect(readingOffline.get()).toBe(false);
    expect(queryClient.getQueryData(["info", "email", "m9"])).toBeUndefined();
    expect(queryClient.getQueryState(["me", "email", "m1"])?.isInvalidated).toBe(true);
  });

  it("fragt von selbst wieder nach, solange der Server fehlt", async () => {
    const { server } = setup();
    server.answer = "unknown";
    online("offline");
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(readingOffline.get()).toBe(true);
    server.answer = "signed-in";
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(readingOffline.get()).toBe(false);
  });

  it("ist das Netz schon wieder da, bevor das Gerät geantwortet hat, bleibt sie nicht hängen", async () => {
    const { deps } = setup();
    deps.copy.read.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return [];
    });
    online("offline");
    online("online");
    await vi.advanceTimersByTimeAsync(600);
    expect(readingOffline.get()).toBe(false);
  });

  it("liest ohne Netz auch dann nichts Neues, wenn der Speicher des Geräts nie antwortet", async () => {
    const { deps } = setup();
    deps.copy.read.mockReturnValueOnce(new Promise(() => {}));
    online("offline");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(readingOffline.get()).toBe(true);
  });

  it("endet die Sitzung, solange das Netz weg war, meldet es das", async () => {
    const { server, deps } = setup();
    online("offline");
    await settle();
    server.answer = "signed-out";
    online("online");
    await settle();
    expect(deps.onSignedOut).toHaveBeenCalledOnce();
    expect(readingOffline.get()).toBe(true);
  });

  it("ist inzwischen jemand anderes angemeldet, zeigt es nichts weiter", async () => {
    const { server, deps } = setup();
    online("offline");
    await settle();
    server.session = "s2";
    online("online");
    await settle();
    expect(deps.onOtherSession).toHaveBeenCalledOnce();
    expect(deps.fetchSession).not.toHaveBeenCalled();
  });
});

describe("guardedFetch", () => {
  it("lehnt ohne Netz sofort ab, statt den Server zu fragen", async () => {
    const base = vi.fn();
    readingOffline.set(true);
    await expect(guardedFetch(base, () => undefined)("/jmap/api")).rejects.toThrow(
      "Das geht erst wieder mit Netz.",
    );
    expect(base).not.toHaveBeenCalled();
  });

  it("beendet, was noch wartet, aber keine Änderung: Sie kann angekommen sein", async () => {
    const failed = vi.fn();
    const send = guardedFetch(() => new Promise(() => {}), failed);
    const body = (method: string) => ({ method: "POST", body: `[["${method}",{},"0"]]` });
    const read = send("/jmap", body("Email/get")).catch((error: Error) => error.name);
    const written = vi.fn();
    void send("/jmap", body("Email/set")).catch(written);
    await vi.advanceTimersByTimeAsync(SLOW_MS);
    expect(failed).toHaveBeenCalled();
    readingOffline.set(true);
    await expect(read).resolves.toBe("OfflineError");
    expect(written).not.toHaveBeenCalled();
  });

  it.each(["x:AccountPassword/set", "x:Passkey/set", "MDN/send", "Blob/upload"])(
    "hält auch %s für eine Änderung",
    async (method) => {
      const failed = vi.fn();
      const send = guardedFetch(
        () => new Promise(() => {}),
        () => undefined,
      );
      void send("/jmap", { method: "POST", body: `[["${method}",{},"0"]]` }).catch(failed);
      readingOffline.set(true);
      await settle();
      expect(failed).not.toHaveBeenCalled();
    },
  );

  it("meldet einen Ausfall, aber keinen Abbruch und kein 5xx", async () => {
    const failed = vi.fn();
    const answering = (answer: () => Promise<Response>) => guardedFetch(answer, failed)("/jmap");
    await answering(async () => new Response("", { status: 503 }));
    await expect(
      answering(() => Promise.reject(new DOMException("weg", "AbortError"))),
    ).rejects.toThrow();
    expect(failed).not.toHaveBeenCalled();
    await expect(answering(() => Promise.reject(new TypeError("fetch")))).rejects.toThrow("fetch");
    expect(failed).toHaveBeenCalledOnce();
  });
});
