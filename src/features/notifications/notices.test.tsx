// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ destroyed: [] as string[], notices: [] as { id: string }[] }));
const fake = vi.hoisted(() => ({
  request: async (calls: [string, Record<string, unknown>, string][]) =>
    calls.map(([method, , id]) => [
      method,
      {
        ids: [],
        list:
          method === "CalendarEvent/get"
            ? []
            : server.notices.filter((n) => !server.destroyed.includes(n.id)),
      },
      id,
    ]),
  call: async (_: string, args: { destroy?: string[] }) => {
    server.destroyed.push(...(args.destroy ?? []));
    return { destroyed: args.destroy, list: [] };
  },
}));
vi.mock("@/auth/auth", () => ({ useClient: () => fake }));
vi.mock("@/auth/session", () => ({ useSession: () => ({ data: undefined }) }));
vi.mock("../calendar/queries", () => ({
  useCalendarRefs: () => ({ calendars: [{ accountId: "info" }] }),
}));

import { useStalwartNotices } from "./notices";

const entry = (
  id: string,
  type: string,
  calendarEventId: string,
  eventPatch: object | null = null,
) => ({
  id,
  type,
  calendarEventId,
  eventPatch,
  created: "2027-01-02T09:00:00Z",
  changedBy: { name: "Sandra", email: "sandra@weber-haustechnik.test" },
  event: { start: "2027-02-03T09:00:00" },
});
const open = async () => {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useStalwartNotices(), { wrapper });
  await waitFor(() => expect(hook.result.current.changed.length).toBeGreaterThan(0));
  return hook.result;
};
afterEach(() => {
  cleanup();
  server.destroyed = [];
});

it("nimmt beim Wegklicken die ältere, nicht gezeigte Absage mit", async () => {
  server.notices = [entry("2", "destroyed", "e1"), entry("1", "destroyed", "e1")];
  const result = await open();
  expect(result.current.changed.map((c) => c.notice.id)).toEqual(["2"]);
  act(() => result.current.dismiss("CalendarEventNotification", "info", "2"));
  await waitFor(() => expect(server.destroyed).toEqual(["2", "1"]));
  await waitFor(() => expect(result.current.changed).toEqual([]));
});

it("zeigt je Konto die 50 neuesten Änderungen", async () => {
  server.notices = Array.from({ length: 60 }, (_, i) =>
    entry(String(60 - i), "updated", `e${i}`, { title: "Neu" }),
  );
  const result = await open();
  expect(result.current.changed.map((c) => c.notice.id)).toEqual(
    Array.from({ length: 50 }, (_, i) => String(60 - i)),
  );
});
