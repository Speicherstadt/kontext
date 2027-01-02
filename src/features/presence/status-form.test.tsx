/** „Abwesend bis …“ von Hand ändern, gegen den echten Dienst des Servers. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { applyLiveEvent } from "@/features/live/use-live";
import { fromLocal } from "@/lib/jscalendar";
import { createHub } from "../../../server/live/hub";
import { createMemoryPresenceStore } from "../../../server/presence/memory-store";
import { createPresenceRoutes } from "../../../server/presence/routes";
import { createPresence } from "../../../server/presence/service";
import { StatusForm } from "./status-form";

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/directory/queries", () => ({ useMe: () => "jonas", usePeople: () => [] }));

/** Eine Zeit in der Zone der Firma, wie das Formular sie zeigt, als Zeitpunkt. */
const at = (local: string) => fromLocal(`${local}:00`).toISOString();

beforeEach(() => vi.useFakeTimers({ now: new Date(at("2026-10-25T10:00")), toFake: ["Date"] }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = async () => {
  const hub = createHub();
  const presence = createPresence({ store: createMemoryPresenceStore(), hub });
  // „Bis morgen 08:00“, über das Menü am eigenen Bild gewählt.
  await presence.setStatus({ memberId: "jonas", mode: "away", until: at("2026-10-26T08:00") });
  const viewer = { me: "jonas", accountIds: ["jonas"] };
  const routes = createPresenceRoutes({ presence, viewerOf: async () => viewer });
  vi.stubGlobal("fetch", (path: string, init?: RequestInit) =>
    routes.request(path.replace("/api/presence", "") || "/", init),
  );
  const queryClient = new QueryClient();
  hub.subscribe(viewer, (event) => act(() => applyLiveEvent(queryClient, "jonas", event)));
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <StatusForm />
      </ToastProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByLabelText("Datum")).toHaveProperty("value", "26.10.2026"));
  return presence;
};

it("von morgen 08:00 auf heute 17:00: erst der Tag, dann die Uhrzeit", async () => {
  const presence = await open();
  fireEvent.change(screen.getByLabelText("Datum"), { target: { value: "25.10.2026" } });
  // Heute 08:00 ist schon vorbei, aber die Uhrzeit kommt ja erst noch.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  fireEvent.change(screen.getByLabelText("Uhrzeit"), { target: { value: "17:00" } });
  await waitFor(async () =>
    expect(await presence.statuses()).toEqual([
      { memberId: "jonas", mode: "away", until: at("2026-10-25T17:00") },
    ]),
  );
});

it("ein anderswo gewähltes Ende ersetzt ein vergangenes im Feld", async () => {
  const presence = await open();
  fireEvent.change(screen.getByLabelText("Datum"), { target: { value: "25.10.2026" } });
  fireEvent.blur(screen.getByLabelText("Datum"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  const until = at("2026-10-27T09:00");
  await act(() => presence.setStatus({ memberId: "jonas", mode: "away", until }));
  await waitFor(() => expect(screen.getByLabelText("Datum")).toHaveProperty("value", "27.10.2026"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("ein Status, dessen Ende schon vorbei ist, gilt nicht mehr", async () => {
  const until = at("2026-10-26T08:00");
  const people = { online: [], onMobile: [], onCall: [] };
  vi.stubGlobal("fetch", async () =>
    Response.json({ ...people, statuses: [{ memberId: "jonas", mode: "away", until }] }),
  );
  vi.setSystemTime(new Date(at("2026-10-26T07:59")));
  const form = () => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <StatusForm />
      </ToastProvider>
    </QueryClientProvider>
  );
  const queryClient = new QueryClient();
  const { rerender } = render(form());
  await screen.findByLabelText("Datum");
  vi.setSystemTime(new Date(at("2026-10-26T09:00")));
  rerender(form());
  expect(screen.queryByLabelText("Datum")).toBeNull();
});
