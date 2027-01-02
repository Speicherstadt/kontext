import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCalendarRefs } from "./queries";

const server = vi.hoisted(() => ({
  call: vi.fn<(method: string, args: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => server }));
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
        i: {
          name: "info@weber.test",
          isPersonal: false,
          accountCapabilities: { "urn:ietf:params:jmap:calendars": {} },
        },
      },
    },
  }),
}));
// Das Verzeichnis; leer, solange es nicht geladen ist.
const directory = vi.hoisted(() => ({ data: [] as { id: string; type: string }[] }));
vi.mock("@/directory/queries", () => ({ usePrincipals: () => directory }));

const read = { mayReadItems: true };
const lists: Record<string, unknown[]> = {
  a: [
    { id: "a1", name: "Alpha", isDefault: false, color: "#123456" },
    { id: "a2", name: "Beta", isDefault: false },
    { id: "a3", name: "Haupt", isDefault: true },
    { id: "a4", name: "Delta", isDefault: false },
  ],
  i: [
    { id: "i1", name: "Info", isDefault: false, myRights: read },
    { id: "i2", name: "Zeta", isDefault: false, color: "#abcdef", myRights: read },
  ],
};

let client = new QueryClient();
const Wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe("useCalendarRefs", () => {
  beforeEach(() => {
    localStorage.setItem("kontext.hiddenCalendars", "[]");
    server.call.mockImplementation(async (_method, args) => ({
      list: lists[args.accountId as string],
    }));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  it("gibt Kalendern ohne eigene Farbe die Palette der Reihe nach, über alle Konten hinweg", async () => {
    const { result } = renderHook(() => useCalendarRefs(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.calendars).toHaveLength(6));

    // Reihenfolge: eigenes Konto zuerst, darin der Standardkalender, dann nach Namen. Die Farben
    // stehen in calendar-colors.ts: blau, grün, orange, violett.
    expect(result.current.calendars.map(({ key, color }) => [key, color])).toEqual([
      ["a:a3", "#2563eb"],
      ["a:a1", "#123456"],
      ["a:a2", "#16a34a"],
      ["a:a4", "#ee6c02"],
      ["i:i1", "#9333ea"],
      ["i:i2", "#abcdef"],
    ]);
  });

  it("zeigt das frühere Orange der Farbwahl als heutiges, damit der Dialog es als gewählt markiert", async () => {
    server.call.mockImplementation(async (_method, { accountId }) => ({
      list: accountId === "a" ? [{ id: "a1", name: "Alt", color: "#d97706" }] : [],
    }));
    const { result } = renderHook(() => useCalendarRefs(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.calendars).toHaveLength(1));
    expect(result.current.calendars[0]!.color).toBe("#ee6c02");
  });

  it.each([
    ["einer Person", [{ id: "i", type: "individual" }], true],
    ["einem gemeinsamen Postfach", [{ id: "i", type: "group" }], false],
    ["jemandem, den das Verzeichnis noch nicht nennt", [], false],
  ])("ordnet einen fremden Kalender von %s zu", async (_whose, principals, expected) => {
    directory.data = principals;
    const { result } = renderHook(() => useCalendarRefs(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.calendars).toHaveLength(6));
    directory.data = [];

    const ofColleague = (key: string) =>
      result.current.calendars.find((calendar) => calendar.key === key)?.ofColleague;
    expect(ofColleague("i:i1")).toBe(expected);
    expect(ofColleague("a:a1")).toBe(false);
  });
});
