import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heardReaders, mailReaders, othersAt, useReportReading } from "./mail-readers";

const reader = (memberId: string, state: "open" | "reply", emailId = "ab", threadId = "t") => ({
  memberId,
  state,
  emailId,
  threadId,
});

describe("othersAt", () => {
  const readers = [
    reader("anna", "reply"),
    reader("jonas", "open"),
    reader("max", "open", "zz", "other"),
    reader("sandra", "open", "cd", "t"),
  ];

  it("nennt die anderen an der Mail, getrennt nach antwortet und liest, nie mich selbst", () => {
    expect(othersAt(readers, "jonas", { emailId: "ab" })).toEqual({
      replying: ["anna"],
      reading: [],
    });
  });

  it("zählt mit der Unterhaltung alle ihre Mails, jede Person einmal", () => {
    const twice = [...readers, reader("anna", "open", "cd")];
    expect(othersAt(twice, "jonas", { emailId: "ab", threadId: "t" })).toEqual({
      replying: ["anna"],
      reading: ["sandra"],
    });
  });
});

describe("heardReaders", () => {
  beforeEach(() => mailReaders.set({}));

  it("behält den neueren Stand, auch wenn ein älterer später ankommt", () => {
    heardReaders({ info: { seq: 4, readers: [] } });
    heardReaders({ info: { seq: 3, readers: [reader("anna", "reply")] } });
    expect(mailReaders.get().info?.readers).toEqual([]);
    heardReaders({ info: { seq: 5, readers: [reader("anna", "open")] } });
    expect(mailReaders.get().info?.readers).toHaveLength(1);
  });
});

describe("useReportReading", () => {
  const sent: { mail: { emailId: string; state: string } | null }[] = [];
  const visibility = { state: "visible" };

  beforeEach(() => {
    sent.length = 0;
    visibility.state = "visible";
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", class {});
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response("{}");
    });
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibility.state as DocumentVisibilityState,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const mail = (emailId: string, state: "open" | "reply" = "open") => ({
    accountId: "info",
    emailId,
    threadId: "t",
    state,
  });
  const report = (initial: ReturnType<typeof mail> | null) =>
    renderHook(({ reading }) => useReportReading(reading), { initialProps: { reading: initial } });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const hide = (state: string) => {
    visibility.state = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };

  it("meldet erst, wobei man bleibt: Durchblättern sagt nichts", async () => {
    const { rerender, unmount } = report(mail("m1"));
    await pass(200);
    rerender({ reading: mail("m2") });
    await pass(200);
    rerender({ reading: mail("m3") });
    await pass(2_000);
    expect(sent.map((one) => one.mail?.emailId)).toEqual(["m3"]);
    unmount();
    await pass(2_000);
    expect(sent.at(-1)?.mail).toBeNull();
  });

  it("frischt auf, solange die Mail offen ist, und danach nicht mehr", async () => {
    const { unmount } = report(mail("m1"));
    await pass(100_000);
    expect(sent.length).toBeGreaterThanOrEqual(3);
    unmount();
    await pass(2_000);
    const count = sent.length;
    await pass(200_000);
    expect(sent).toHaveLength(count);
  });

  it("gilt im Hintergrund nicht als lesen, wohl aber als antworten", async () => {
    const { rerender, unmount } = report(mail("m1"));
    await pass(2_000);
    hide("hidden");
    await pass(2_000);
    expect(sent.at(-1)?.mail).toBeNull();
    hide("visible");
    rerender({ reading: mail("m1", "reply") });
    await pass(2_000);
    hide("hidden");
    await pass(2_000);
    expect(sent.at(-1)?.mail?.state).toBe("reply");
    unmount();
    await pass(2_000);
  });

  it("meldet beim Schließen des Tabs sofort ab", async () => {
    const { unmount } = report(mail("m1", "reply"));
    await pass(2_000);
    window.dispatchEvent(new Event("pagehide"));
    expect(sent.at(-1)?.mail).toBeNull();
    unmount();
    await pass(2_000);
  });

  it("meldet nichts ohne Live-Verbindung (Demo)", async () => {
    vi.stubGlobal("EventSource", undefined);
    const { unmount } = report(mail("m1"));
    await pass(100_000);
    unmount();
    await pass(2_000);
    expect(sent).toEqual([]);
  });
});
