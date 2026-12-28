import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it } from "vitest";
import { readingOffline } from "@/lib/reading-offline";
import { useDeviceEvents } from "./device-events";
import { DeviceEventsNote } from "./device-events-note";
import type { CalendarRef } from "./queries";

const calendar = {
  accountId: "me",
  visible: true,
  calendar: { id: "c1" },
} as unknown as CalendarRef;
const event = (id: string, day: string) => ({
  id,
  start: `${day}T10:00:00`,
  timeZone: "Europe/Berlin",
  duration: "PT1H",
});

const setup = () => {
  const queryClient = new QueryClient();
  const key = (from: string, to: string) => ["me", "events", "c1", "device", from, to];
  queryClient.setQueryData(key("2026-12-23", "2027-01-07"), [event("alt", "2026-12-25")], {
    updatedAt: 1,
  });
  queryClient.setQueryData(
    key("2026-12-24", "2027-01-08"),
    [event("heute", "2026-12-25"), event("spaeter", "2027-01-05")],
    { updatedAt: 2 },
  );
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

afterEach(() => readingOffline.set(false));

it("nimmt ohne Netz die Termine der gezeigten Tage aus dem neuesten Fenster", () => {
  readingOffline.set(true);
  const days = { from: "2026-12-21", to: "2026-12-27" };
  const { result } = renderHook(() => useDeviceEvents(days), { wrapper: setup() });
  expect(result.current(calendar)?.map(({ id }) => id)).toEqual(["heute"]);
});

it("mischt sich mit Netz nicht ein", () => {
  const days = { from: "2026-12-21", to: "2026-12-27" };
  const { result } = renderHook(() => useDeviceEvents(days), { wrapper: setup() });
  expect(result.current(calendar)).toBeUndefined();
});

it("sagt, für welche Tage Termine da sind, wenn mehr zu sehen wäre", () => {
  readingOffline.set(true);
  const wrapper = setup();
  const { rerender } = render(
    <DeviceEventsNote calendars={[calendar]} from="2026-12-25" to="2026-12-25" />,
    { wrapper },
  );
  expect(screen.queryByText(/Ohne Netz/)).toBeNull();
  rerender(<DeviceEventsNote calendars={[calendar]} from="2027-01-01" to="2027-01-31" />);
  expect(screen.getByText(/nur die Termine vom Do\., 24\.12\. bis Fr\., 08\.01\. zu/)).toBeTruthy();
});

it("liest auch auf dem Gerät ein Feld in anderer Form, als fehlte es", () => {
  readingOffline.set(true);
  const queryClient = new QueryClient();
  const stored = event("e", "2026-12-25");
  queryClient.setQueryData(
    ["me", "events", "c1", "device", "2026-12-24", "2027-01-08"],
    [{ ...stored, title: { a: 1 } }],
  );
  const { result } = renderHook(() => useDeviceEvents({ from: "2026-12-21", to: "2026-12-27" }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  expect(result.current(calendar)).toEqual([stored]);
});
