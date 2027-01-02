import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHANNELS_KEY, messagesKey, threadKey } from "@/chat-core/queries";
import { CALLS_KEY } from "@/features/calls/queries";
import { useCategoryMap, useSaveCategories } from "@/features/categories/queries";
import { PHONE_KEY } from "@/features/phone/queries";
import type { Call } from "@/lib/calls";
import { type CategoryChanges, categoryChanges } from "@/lib/categories";
import type { Message } from "@/lib/chat";
import type { PhoneCall } from "@/lib/phone";
import { applyCategoryChanges } from "../../../server/categories/changes";
import type { LiveEvent } from "../../../server/live/hub";
import { applyLiveEvent, useLive } from "./use-live";

const liveReconnected = vi.hoisted(() => vi.fn());
vi.mock("@/pwa/watch-for-updates", () => ({ liveReconnected }));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
afterEach(() => vi.unstubAllGlobals());

const call = (state: PhoneCall["state"]) =>
  ({ id: "c1", state, startedAt: "2026-10-25T10:00:00Z" }) as PhoneCall;

describe("applyLiveEvent", () => {
  it("fetches the calls anew when a change comes while their first fetch is under way", async () => {
    const queryClient = new QueryClient();
    // The first answer was read while the call still rang; it was answered before it arrived.
    const answers = [{ calls: [call("ringing")] }, { calls: [call("talking")] }];
    // Watched like the page's usePhone, which starts the first fetch.
    const watching = new QueryObserver(queryClient, {
      queryKey: PHONE_KEY,
      queryFn: async () => {
        const answer = answers.shift();
        await new Promise((resolve) => setTimeout(resolve, 10));
        return answer;
      },
    }).subscribe(() => undefined);
    applyLiveEvent(queryClient, "anna", { type: "phone", call: call("talking") });
    await expect
      .poll(() => queryClient.getQueryData<{ calls: PhoneCall[] }>(PHONE_KEY)?.calls[0]?.state)
      .toBe("talking");
    watching();
  });

  it("fetches the calls anew when a change comes while they are fetched again", async () => {
    const queryClient = new QueryClient();
    const answers = [
      { calls: [call("ringing")] },
      { calls: [call("ringing")] },
      { calls: [call("talking")] },
    ];
    const watching = new QueryObserver(queryClient, {
      queryKey: PHONE_KEY,
      queryFn: async () => {
        const answer = answers.shift();
        await new Promise((resolve) => setTimeout(resolve, 10));
        return answer;
      },
    }).subscribe(() => undefined);
    await expect.poll(() => queryClient.getQueryData(PHONE_KEY)).toBeDefined();
    void queryClient.invalidateQueries({ queryKey: PHONE_KEY });
    applyLiveEvent(queryClient, "anna", { type: "phone", call: call("talking") });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(queryClient.getQueryData<{ calls: PhoneCall[] }>(PHONE_KEY)?.calls[0]?.state).toBe(
      "talking",
    );
    watching();
  });

  it("changes loaded calls in place", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(PHONE_KEY, { calls: [call("ringing")] });
    applyLiveEvent(queryClient, "anna", { type: "phone", call: call("talking") });
    expect(queryClient.getQueryData<{ calls: PhoneCall[] }>(PHONE_KEY)?.calls[0]?.state).toBe(
      "talking",
    );
  });
});

describe("applyLiveEvent: Chat und Anrufe", () => {
  const chatCall = { channelId: "k1", startedAt: "2026-10-25T10:00:00Z" } as unknown as Call;

  it.each<[string, readonly unknown[], LiveEvent, object, object]>([
    [
      "ein Anruf",
      CALLS_KEY,
      { type: "call", channelId: "k1", call: chatCall },
      { calls: [] },
      { calls: [chatCall] },
    ],
    [
      "ein neues Gespräch",
      CHANNELS_KEY,
      { type: "channels" },
      { channels: [] },
      { channels: ["k1"] },
    ],
  ])(
    "%s, während die Liste noch lädt, geht nicht verloren",
    async (_, key, event, before, after) => {
      const queryClient = new QueryClient();
      const answers = [before, after];
      const watching = new QueryObserver(queryClient, {
        queryKey: key,
        queryFn: async () => {
          const answer = answers.shift();
          await new Promise((resolve) => setTimeout(resolve, 10));
          return answer;
        },
      }).subscribe(() => undefined);
      applyLiveEvent(queryClient, "anna", event);
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(queryClient.getQueryData(key)).toEqual(after);
      watching();
    },
  );
});

describe("eine Nachricht, während die Antwort von vorher noch unterwegs ist", () => {
  const messageOf = (id: string, at: string, more: Partial<Message> = {}) =>
    ({ id, channelId: "k1", authorId: "max", createdAt: at, files: [], ...more }) as Message;
  const old = messageOf("alt", "2026-10-25T10:00:00Z");
  const news = messageOf("neu", "2026-10-25T10:01:00Z");
  const page = (...messages: Message[]) => ({ pages: [{ messages }], pageParams: [null] });
  const parent = messageOf("frage", "2026-10-25T09:00:00Z");
  const reply = messageOf("antwort", "2026-10-25T10:01:00Z", { parentId: "frage" });

  it.each<[string, readonly unknown[], Message, object, object]>([
    ["im Kanal", messagesKey("k1"), news, page(old), page(news, old)],
    [
      "im Thread",
      threadKey("frage"),
      reply,
      { message: parent, replies: [] },
      { message: parent, replies: [reply] },
    ],
  ])(
    "bleibt %s stehen, beim ersten Laden und beim Nachholen",
    async (_, key, message, before, after) => {
      for (const loaded of [false, true]) {
        const queryClient = new QueryClient();
        if (loaded) queryClient.setQueryData(key, before);
        const answers = [before, after];
        const watching = new QueryObserver(queryClient, {
          queryKey: key,
          queryFn: async () => {
            const answer = answers.shift();
            await new Promise((resolve) => setTimeout(resolve, 10));
            return answer;
          },
        }).subscribe(() => undefined);
        applyLiveEvent(queryClient, "anna", { type: "message", channelId: "k1", message });
        await new Promise((resolve) => setTimeout(resolve, 60));
        expect(queryClient.getQueryData(key)).toEqual(after);
        watching();
      }
    },
  );
});

describe("applyLiveEvent: geteilte Daten", () => {
  const KEYS = [
    ["categories"],
    ["snippets"],
    ["photos"],
    ["logos"],
    ["info", "snoozes"],
    ["anna", "snoozes"],
  ];
  const stale = (queryClient: QueryClient) =>
    KEYS.filter((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated);

  it.each([
    [{ type: "categories", accountId: "info" } as const, ["categories"]],
    [{ type: "snippets", accountId: "info" } as const, ["snippets"]],
    [{ type: "snoozes", accountId: "info" } as const, ["info", "snoozes"]],
    [{ type: "photos" } as const, ["photos"]],
    [{ type: "logos" } as const, ["logos"]],
  ])("holt nach %o genau diese Daten neu", async (event, key) => {
    const queryClient = new QueryClient();
    for (const queryKey of KEYS) queryClient.setQueryData(queryKey, []);
    applyLiveEvent(queryClient, "anna", event);
    await vi.waitFor(() => expect(stale(queryClient)).toEqual([key]));
  });

  it("nimmt keine Antwort, die vor der Änderung unterwegs war", async () => {
    const queryClient = new QueryClient();
    const answers = ["alt", "neu"];
    const watching = new QueryObserver(queryClient, {
      queryKey: ["categories"],
      queryFn: async () => {
        const answer = answers.shift();
        await new Promise((resolve) => setTimeout(resolve, 10));
        return answer;
      },
    }).subscribe(() => undefined);
    applyLiveEvent(queryClient, "anna", { type: "categories", accountId: "info" });
    await expect.poll(() => queryClient.getQueryData(["categories"])).toBe("neu");
    watching();
  });
});

describe("Kategorien, die gerade gespeichert werden", () => {
  it("lassen eine Änderung nicht aus, die beim Neuladen nach dem Speichern kommt", async () => {
    const queryClient = new QueryClient();
    const list = (name: string) => [{ keyword: "k", name, color: "blue" as const }];
    const renamed = (name: string) => categoryChanges(list("alt"), list(name));
    const answers = [list("alt"), list("neu"), list("anders")];
    const late = Promise.withResolvers<void>();
    // let: zählt die Abfragen; die zweite ist die nach dem Speichern.
    let asked = 0;
    vi.stubGlobal("fetch", async (_url: string, { method }: RequestInit) => {
      if (method !== "GET") return Response.json({ ok: true });
      const info = answers[asked++];
      if (asked === 2) await late.promise;
      return Response.json({ info });
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(
      () => ({ map: useCategoryMap(), save: useSaveCategories("info") }),
      { wrapper },
    );
    const name = () => result.current.map.info?.[0]?.name;
    await vi.waitFor(() => expect(name()).toBe("alt"));
    act(() => result.current.save.mutate(renamed("neu")));
    await vi.waitFor(() => expect(asked).toBe(2));
    // Beantwortet, aber noch unterwegs, als jemand anders etwas ändert.
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    applyLiveEvent(queryClient, "anna", { type: "categories", accountId: "info" });
    act(() => late.resolve());
    await vi.waitFor(() => expect(name()).toBe("anders"));
  });

  it("bleiben stehen, wenn dabei jemand anders etwas ändert, und stimmen danach", async () => {
    const queryClient = new QueryClient();
    const list = (name: string) => [{ keyword: "k", name, color: "blue" as const }];
    const renamed = (name: string) => categoryChanges(list("alt"), list(name));
    const server = { info: list("alt"), anna: list("privat") };
    const answered = Promise.withResolvers<void>();
    vi.stubGlobal("fetch", async (_url: string, { method, body }: RequestInit) => {
      if (method === "GET") return Response.json(server);
      await answered.promise;
      const changes = JSON.parse(String(body)) as CategoryChanges;
      server.info = applyCategoryChanges(server.info, changes) as typeof server.info;
      return Response.json({ ok: true });
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(
      () => ({ map: useCategoryMap(), save: useSaveCategories("info") }),
      { wrapper },
    );
    const names = () => [result.current.map.info?.[0]?.name, result.current.map.anna?.[0]?.name];
    await vi.waitFor(() => expect(names()).toEqual(["alt", "privat"]));
    act(() => result.current.save.mutate(renamed("neu")));
    await vi.waitFor(() => expect(names()).toEqual(["neu", "privat"]));
    server.anna = list("anders");
    applyLiveEvent(queryClient, "anna", { type: "categories", accountId: "anna" });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(names()[0]).toBe("neu");
    act(() => answered.resolve());
    await vi.waitFor(() => expect(names()).toEqual(["neu", "anders"]));
  });
});

describe("useLive", () => {
  it("holt geteilte Daten nach dem Verbinden und nach jeder Unterbrechung nach", async () => {
    type Source = { onopen?: () => void; onerror?: () => void; readyState: number };
    const opened: Source[] = [];
    const heard: string[] = [];
    vi.stubGlobal(
      "EventSource",
      class {
        static CLOSED = 2;
        readyState = 0;
        constructor() {
          opened.push(this);
        }
        addEventListener(type: string) {
          heard.push(type);
        }
        close() {}
      },
    );
    const queryClient = new QueryClient();
    // Aufgaben: Ein Programm legt über CalDAV eine an, während die Seite sich noch verbindet.
    const keys = [
      ["categories"],
      ["snippets"],
      ["photos"],
      ["logos"],
      ["info", "snoozes"],
      ["tasks"],
      // Eine Nachricht kommt an, während die Seite sich noch verbindet.
      ["chat", "channels"],
      ["chat", "messages", "c1"],
      // Wer erreichbar ist: Ein Status wurde gesetzt, während die Verbindung weg war.
      ["presence"],
    ];
    const load = () => {
      for (const queryKey of keys) queryClient.setQueryData(queryKey, []);
    };
    const allStale = () =>
      vi.waitFor(() => {
        for (const queryKey of keys) {
          expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true);
        }
      });
    queryClient.setQueryData(["session"], { state: "s", accounts: { anna: {}, info: {} } });
    load();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    renderHook(() => useLive("anna"), { wrapper });
    expect(heard).toEqual(
      expect.arrayContaining(["categories", "snippets", "snoozes", "photos", "logos"]),
    );
    act(() => opened[0]!.onopen?.());
    await allStale();
    load();
    // Der Browser verbindet sich selbst neu: dieselbe Quelle, ein zweites Mal offen.
    act(() => opened[0]!.onerror?.());
    act(() => opened[0]!.onopen?.());
    await allStale();
  });

  it("connects anew when the accounts change, as the server asks for them only then", async () => {
    const opened: { closed: boolean; onopen?: () => void }[] = [];
    vi.stubGlobal(
      "EventSource",
      class {
        closed = false;
        constructor() {
          opened.push(this);
        }
        addEventListener() {}
        close() {
          this.closed = true;
        }
      },
    );
    const queryClient = new QueryClient();
    const sessionOf = (...ids: string[]) => ({
      state: ids.join(),
      accounts: Object.fromEntries(ids.map((id) => [id, {}])),
    });
    queryClient.setQueryData(["session"], sessionOf("max"));
    queryClient.setQueryData(["tasks"], []);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    renderHook(() => useLive("max"), { wrapper });
    act(() => opened[0]!.onopen?.());
    act(() => void queryClient.setQueryData(["session"], { ...sessionOf("max"), state: "neu" }));
    expect(opened).toHaveLength(1);
    act(() => void queryClient.setQueryData(["session"], sessionOf("max", "sandra")));
    await vi.waitFor(() => expect(opened).toHaveLength(2));
    expect(opened[0]!.closed).toBe(true);
    // What happened between the two connections.
    act(() => opened[1]!.onopen?.());
    expect(queryClient.getQueryState(["tasks"])?.isInvalidated).toBe(true);
  });

  describe("meldet die Rückkehr der Verbindung", () => {
    const connections = () => {
      type Source = { onopen?: () => void; onerror?: () => void; readyState: number };
      const opened: Source[] = [];
      vi.stubGlobal(
        "EventSource",
        class {
          static CLOSED = 2;
          readyState = 0;
          constructor() {
            opened.push(this);
          }
          addEventListener() {}
          close() {}
        },
      );
      const queryClient = new QueryClient();
      const setAccounts = (...ids: string[]) =>
        queryClient.setQueryData(["session"], {
          state: ids.join(),
          accounts: Object.fromEntries(ids.map((id) => [id, {}])),
        });
      setAccounts("anna");
      const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children);
      renderHook(() => useLive("anna"), { wrapper });
      return {
        opened,
        setAccounts,
        open: () => act(() => opened.at(-1)!.onopen?.()),
        /** `refused`: Der Browser gibt auf, statt es selbst neu zu versuchen. */
        fail: ({ refused = false } = {}) =>
          act(() => {
            const source = opened.at(-1)!;
            source.readyState = refused ? 2 : 0;
            source.onerror?.();
          }),
      };
    };

    beforeEach(() => liveReconnected.mockClear());
    afterEach(() => vi.useRealTimers());

    it("nicht beim ersten Verbinden, aber nach einem Abbruch, einmal je Abbruch", () => {
      const live = connections();
      live.open();
      expect(liveReconnected).not.toHaveBeenCalled();
      live.fail();
      live.fail();
      expect(liveReconnected).not.toHaveBeenCalled();
      live.open();
      expect(liveReconnected).toHaveBeenCalledTimes(1);
      live.fail();
      live.open();
      expect(liveReconnected).toHaveBeenCalledTimes(2);
    });

    it("auch, wenn der Server beim Neustart ablehnt und die App es später selbst versucht", () => {
      vi.useFakeTimers();
      const live = connections();
      live.open();
      live.fail();
      live.fail({ refused: true });
      act(() => void vi.advanceTimersByTime(10_000));
      expect(live.opened).toHaveLength(2);
      expect(liveReconnected).not.toHaveBeenCalled();
      live.open();
      expect(liveReconnected).toHaveBeenCalledTimes(1);
    });

    it("nicht, wenn erst ein späterer Versuch das erste Mal verbindet", () => {
      vi.useFakeTimers();
      const live = connections();
      live.fail({ refused: true });
      act(() => void vi.advanceTimersByTime(10_000));
      live.open();
      expect(liveReconnected).not.toHaveBeenCalled();
    });

    it("beim Wechsel der Konten nur, wenn sie davor abgebrochen war", async () => {
      const live = connections();
      live.open();
      act(() => void live.setAccounts("anna", "info"));
      await vi.waitFor(() => expect(live.opened).toHaveLength(2));
      live.open();
      expect(liveReconnected).not.toHaveBeenCalled();
      live.fail();
      act(() => void live.setAccounts("anna"));
      await vi.waitFor(() => expect(live.opened).toHaveLength(3));
      live.open();
      expect(liveReconnected).toHaveBeenCalledTimes(1);
    });
  });
});
