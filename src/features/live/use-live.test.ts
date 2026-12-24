import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PHONE_KEY } from "@/features/phone/queries";
import type { PhoneCall } from "@/lib/phone";
import { applyLiveEvent, useLive } from "./use-live";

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

describe("applyLiveEvent: geteilte Daten", () => {
  const KEYS = [["categories"], ["snippets"], ["photos"], ["info", "snoozes"], ["anna", "snoozes"]];
  const stale = (queryClient: QueryClient) =>
    KEYS.filter((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated);

  it.each([
    [{ type: "categories", accountId: "info" } as const, ["categories"]],
    [{ type: "snippets", accountId: "info" } as const, ["snippets"]],
    [{ type: "snoozes", accountId: "info" } as const, ["info", "snoozes"]],
    [{ type: "photos" } as const, ["photos"]],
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
    const keys = [["categories"], ["snippets"], ["photos"], ["info", "snoozes"]];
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
    expect(heard).toEqual(expect.arrayContaining(["categories", "snippets", "snoozes", "photos"]));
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
});
