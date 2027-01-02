import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarRef } from "./queries";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call }) }));
const shown = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: shown }) }));

const { CalendarLinksDialog } = await import("./calendar-links-dialog");

const link = (more: Record<string, unknown>) => ({
  id: "l1",
  calendarId: "b",
  label: "Steuerberater",
  detail: "busy",
  expiresAt: null,
  createdAt: "2027-01-02T08:00:00Z",
  lastUsedAt: null,
  url: "https://kontext.firma.test/calfeed/l1-geheim.ics",
  ...more,
});

const open = (links: unknown[], setAnswer: unknown = {}) => {
  call.mockImplementation(async (method: string) =>
    method === "x:CalendarLink/get" ? { list: links } : setAnswer,
  );
  const calendar = { accountId: "d", name: "Dienstplan", calendar: { id: "b" } } as CalendarRef;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CalendarLinksDialog calendar={calendar} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
};

const create = (label: string) => {
  fireEvent.change(screen.getByLabelText("Bezeichnung"), { target: { value: label } });
  fireEvent.click(screen.getByRole("button", { name: "Link anlegen" }));
};

describe("the links of a calendar for people outside", () => {
  beforeEach(() => {
    call.mockReset();
    shown.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("says that a link has expired", async () => {
    open([link({ expiresAt: "2026-06-30T22:00:00Z" })]);
    const row = await screen.findByRole("listitem");
    expect(row.textContent).toContain(
      "Nur belegt · abgelaufen am 30.06.2026 · noch nicht abgerufen",
    );
  });

  it("creates with busy times only unless something else is chosen", async () => {
    open([], { created: { l: { id: "l2" } } });
    create("Verein");
    await vi.waitFor(() => expect(shown).toHaveBeenCalledWith("Link angelegt"));
    expect(call).toHaveBeenCalledWith(
      "x:CalendarLink/set",
      { accountId: "d", create: { l: { calendarId: "b", label: "Verein", detail: "busy" } } },
      expect.anything(),
    );
    expect((screen.getByLabelText("Bezeichnung") as HTMLInputElement).value).toBe("");
  });

  // Der Juni hat 30 Tage: Das Feld verwirft den Text, ein Link ohne Ablauf wäre das Gegenteil.
  it("creates nothing when the typed last day does not exist, and says so", async () => {
    open([], { created: { l: { id: "l2" } } });
    const day = screen.getByRole("combobox", { name: /^Gültig bis/ });
    fireEvent.focus(day);
    fireEvent.change(day, { target: { value: "31.06.2027" } });
    fireEvent.blur(day);
    create("Verein");
    expect((await screen.findByRole("alert")).textContent).toContain("Diesen Tag gibt es nicht");
    expect(document.activeElement).toBe(day);
    expect(call.mock.calls.filter(([method]) => method === "x:CalendarLink/set")).toEqual([]);

    // Gelesen und das Feld leer gelassen: dann ohne Ablauf.
    fireEvent.blur(day);
    create("Verein");
    await vi.waitFor(() => expect(shown).toHaveBeenCalledWith("Link angelegt"));
  });

  it("creates nothing either when Enter settles a day that does not exist", async () => {
    open([], { created: { l: { id: "l2" } } });
    const day = screen.getByRole("combobox", { name: /^Gültig bis/ });
    fireEvent.change(screen.getByLabelText("Bezeichnung"), { target: { value: "Verein" } });
    fireEvent.focus(day);
    fireEvent.change(day, { target: { value: "31.06.2027" } });
    fireEvent.keyDown(day, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toContain("Diesen Tag gibt es nicht");
    // Ein zweites Enter im Feld sendet das Formular.
    fireEvent.submit(day.closest("form")!);
    expect(call.mock.calls.filter(([method]) => method === "x:CalendarLink/set")).toEqual([]);
  });

  it("creates nothing with a last day in the past", async () => {
    open([], { created: { l: { id: "l2" } } });
    const day = screen.getByRole<HTMLInputElement>("combobox", { name: /^Gültig bis/ });
    fireEvent.change(day, { target: { value: "01.06.2026" } });
    fireEvent.blur(day);
    create("Verein");
    expect(day.validity.valid).toBe(false);
    expect(call.mock.calls.filter(([method]) => method === "x:CalendarLink/set")).toEqual([]);
  });

  it("takes the complaint back once a day is picked in the month, and returns to the field", async () => {
    open([]);
    const day = screen.getByRole("combobox", { name: /^Gültig bis/ });
    fireEvent.change(day, { target: { value: "31.06.2027" } });
    fireEvent.blur(day);
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.keyDown(day, { key: "ArrowDown" });
    const today = await waitFor(() => {
      const button = document.querySelector<HTMLElement>('[data-day][tabindex="0"]');
      if (!button) throw new Error("kein Tag");
      return button;
    });
    fireEvent.click(today);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(day));
  });

  it("says in which year a link was last fetched", async () => {
    open([link({ lastUsedAt: "2025-10-29T16:24:00Z" })]);
    const row = await screen.findByRole("listitem");
    expect(row.textContent).toContain("zuletzt abgerufen am 29.10.2025");
  });

  it("calls a link valid on its last day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-02T10:00:00+01:00"));
    // Läuft am 03.01. um 00:00 in Berlin ab.
    open([link({ expiresAt: "2027-01-02T23:00:00Z" })]);
    const row = await screen.findByRole("listitem");
    expect(row.textContent).toContain("gültig bis 02.01.2027");
  });

  it("explains when no more links are allowed and keeps what was typed", async () => {
    open([], { notCreated: { l: { type: "overQuota" } } });
    create("Verein");
    expect((await screen.findByRole("alert")).textContent).toContain("Löschen Sie zuerst einen");
    expect((screen.getByLabelText("Bezeichnung") as HTMLInputElement).value).toBe("Verein");
  });

  it("shows the whole address to select when the browser refuses the clipboard", async () => {
    open([link({})]);
    fireEvent.click(await screen.findByRole("button", { name: "Adresse kopieren: Steuerberater" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Markieren Sie die Adresse");
    expect(screen.getByText("https://kontext.firma.test/calfeed/l1-geheim.ics")).toBeTruthy();
    expect(shown).not.toHaveBeenCalled();
  });

  it("leaves out links to other calendars of the account", async () => {
    open([link({}), link({ id: "l2", calendarId: "c", label: "Anderer" })]);
    await screen.findByText("Steuerberater");
    expect(screen.queryByText("Anderer")).toBeNull();
  });
});
