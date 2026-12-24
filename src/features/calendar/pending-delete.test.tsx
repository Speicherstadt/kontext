import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { dropDeletions, scheduleDeletion } from "./pending-delete";
import { useEventSearch, useEvents, useEventsWith } from "./queries";

const stored = vi.hoisted(() => [
  { id: "e1", calendarIds: { c1: true }, start: "2026-12-14T09:00:00", duration: "PT1H" },
  { id: "e2", calendarIds: { c1: true }, start: "2026-12-15T09:00:00", duration: "PT1H" },
]);
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({
  useSession: () => ({
    data: {
      username: "anna@weber.test",
      primaryAccounts: { "urn:ietf:params:jmap:calendars": "a" },
      accounts: {
        a: {
          name: "anna@weber.test",
          isPersonal: true,
          accountCapabilities: { "urn:ietf:params:jmap:calendars": {} },
        },
      },
    },
  }),
}));
vi.mock("@/directory/queries", () => ({ usePrincipals: () => ({ data: [] }) }));
vi.mock("@/jmap/calendar", () => ({
  listCalendars: async () => [{ id: "c1", name: "Baustellen", isVisible: true }],
  queryEvents: async () => stored,
  searchEvents: async () => stored,
}));

const client = new QueryClient();
const Wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe("ein wartendes Löschen", () => {
  it("blendet den Termin in den Ansichten, der Suche und am Kontakt aus", async () => {
    const { result } = renderHook(
      () => ({
        views: useEvents("2026-12-14", "2026-12-20").data,
        search: useEventSearch("Bau").hits,
        contact: useEventsWith("jonas@weber.test").data,
      }),
      { wrapper: Wrapper },
    );
    const ids = () =>
      Object.values(result.current).map((list) => (list ?? []).map((event) => event.id).sort());
    const both = ["e1", "e2"];
    await waitFor(() => expect(ids()).toEqual([both, both, both]));

    act(() => {
      scheduleDeletion({
        hides: (event) => event.id === "e1",
        run: async () => undefined,
        delay: 8000,
        onStart: () => undefined,
      });
    });
    expect(ids()).toEqual([["e2"], ["e2"], ["e2"]]);

    act(() => dropDeletions());
    expect(ids()).toEqual([both, both, both]);
  });
});
