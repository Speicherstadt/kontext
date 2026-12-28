import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Change } from "@/lib/offline-copy";
import { readingOffline } from "@/lib/reading-offline";
import { keepOnDevice, showKept } from "./keeper";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  readingOffline.set(false);
  vi.useRealTimers();
});

const setup = () => {
  const queryClient = new QueryClient();
  const saved: Change[][] = [];
  const save = vi.fn(async (_session: string, changes: Change[]) => void saved.push(changes));
  const stop = keepOnDevice(queryClient, "s1", { save });
  return { queryClient, saved, save, stop };
};

const BOXES = [{ id: "in", role: "inbox" }];

describe("keepOnDevice", () => {
  it("schreibt Erlaubtes gesammelt, unter der eigenen Sitzung", async () => {
    const { queryClient, saved, save } = setup();
    queryClient.setQueryData(["me", "mailboxes"], []);
    queryClient.setQueryData(["me", "mailboxes"], BOXES);
    queryClient.setQueryData(["me", "calendars"], []);
    queryClient.setQueryData(["me", "decrypted", "m1"], { text: "geheim" });
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save).toHaveBeenCalledExactlyOnceWith("s1", expect.anything());
    expect(saved[0]!.map(({ meta }) => meta.kind)).toEqual(["mailboxes", "calendars"]);
    expect(saved[0]![0]!.value).toBe(JSON.stringify(BOXES));
  });

  it("schreibt auch, was schon geladen war, bevor der Speicher bereit war", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["session"], { accounts: { me: {} } });
    const save = vi.fn(async (_session: string, _changes: Change[]) => undefined);
    keepOnDevice(queryClient, "s1", { save });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save.mock.calls[0]?.[1].map(({ meta }) => meta.kind)).toEqual(["session"]);
  });

  it("schreibt sofort, wenn die App in den Hintergrund geht", () => {
    const { queryClient, save } = setup();
    queryClient.setQueryData(["me", "mailboxes"], BOXES);
    window.dispatchEvent(new Event("pagehide"));
    expect(save).toHaveBeenCalledOnce();
  });

  it("schreibt nichts, solange ohne Netz gelesen wird", async () => {
    const { queryClient, save } = setup();
    readingOffline.set(true);
    queryClient.setQueryData(["me", "mailboxes"], BOXES);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save).not.toHaveBeenCalled();
  });

  it("hört danach auf", async () => {
    const { queryClient, save, stop } = setup();
    stop();
    queryClient.setQueryData(["me", "mailboxes"], BOXES);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("showKept", () => {
  it("füllt nur, was fehlt, mit seinem Stand, und behält es", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["me", "calendars"], ["neu"]);
    showKept(queryClient, [
      { key: ["me", "calendars"], data: ["alt"], at: 5 },
      { key: ["me", "email", "m1"], data: { id: "m1" }, at: 5 },
    ]);
    expect(queryClient.getQueryData(["me", "calendars"])).toEqual(["neu"]);
    expect(queryClient.getQueryState(["me", "email", "m1"])).toMatchObject({
      data: { id: "m1" },
      dataUpdatedAt: 5,
    });
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(queryClient.getQueryData(["me", "email", "m1"])).toEqual({ id: "m1" });
  });

  it("liest Kontakte vom Gerät wie eine Antwort des Servers", () => {
    const queryClient = new QueryClient();
    const card = { id: "c1", uid: "u1" };
    const data = [{ ...card, name: 5, emails: { a: null } }, card];
    showKept(queryClient, [{ key: ["me", "contacts", "b"], data, at: 5 }]);
    expect(queryClient.getQueryData(["me", "contacts", "b"])).toEqual([
      { ...card, emails: {} },
      card,
    ]);
  });
});
