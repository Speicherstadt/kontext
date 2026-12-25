import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  catchUpReaders,
  heardReaders,
  mailReaders,
  othersAt,
  useReportReading,
} from "./mail-readers";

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

describe("catchUpReaders", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (accounts: unknown) => {
    const asked = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", () => asked.promise);
    return () => asked.resolve(Response.json({ accounts }));
  };
  const here = () => mailReaders.get().info?.readers.map((one) => one.memberId);

  it("lässt den Stand stehen, bis der neue da ist: Die Verbindung wechselt alle paar Minuten", async () => {
    mailReaders.set({ info: { seq: 7, readers: [reader("anna", "reply")] } });
    const arrive = answer({ info: { seq: 7, readers: [reader("anna", "reply")] } });
    const caughtUp = catchUpReaders();
    expect(here()).toEqual(["anna"]);
    arrive();
    await caughtUp;
    expect(here()).toEqual(["anna"]);
  });

  it("zählt nach einem Neustart des Servers wieder von vorn und vergisst verlorene Postfächer", async () => {
    mailReaders.set({
      info: { seq: 7, readers: [reader("anna", "reply")] },
      weg: { seq: 3, readers: [reader("max", "open")] },
    });
    const arrive = answer({ info: { seq: 0, readers: [] } });
    const caughtUp = catchUpReaders();
    // Was die neue Verbindung schon sagt, ist neuer als die Antwort.
    heardReaders({ info: { seq: 1, readers: [reader("jonas", "open")] } });
    arrive();
    await caughtUp;
    expect(here()).toEqual(["jonas"]);
    expect(mailReaders.get().weg).toBeUndefined();
  });

  it("weiß nichts mehr, wenn der Server nicht antwortet", async () => {
    mailReaders.set({ info: { seq: 7, readers: [reader("anna", "reply")] } });
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    await catchUpReaders();
    expect(mailReaders.get()).toEqual({});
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

  it("meldet sich nach dem Wiederverbinden neu: Der Server kann alles vergessen haben", async () => {
    const { unmount } = report(mail("m1"));
    await pass(2_000);
    expect(sent).toHaveLength(1);
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.body) sent.push(JSON.parse(String(init.body)));
      return Response.json({ accounts: {} });
    });
    await act(catchUpReaders);
    await pass(2_000);
    expect(sent.map((one) => one.mail?.emailId)).toEqual(["m1", "m1"]);
    unmount();
    await pass(2_000);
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
