import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  afterEach(cleanup);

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

  it("explains when no more links are allowed and keeps what was typed", async () => {
    open([], { notCreated: { l: { type: "overQuota" } } });
    create("Verein");
    expect((await screen.findByRole("alert")).textContent).toContain("Löschen Sie zuerst einen");
    expect((screen.getByLabelText("Bezeichnung") as HTMLInputElement).value).toBe("Verein");
  });

  it("reports a clipboard the browser does not give instead of claiming a copy", async () => {
    open([link({})]);
    fireEvent.click(await screen.findByRole("button", { name: "Adresse kopieren: Steuerberater" }));
    await vi.waitFor(() => expect(shown).toHaveBeenCalledWith(expect.anything(), "error"));
    expect(shown).not.toHaveBeenCalledWith("Adresse kopiert");
  });
});
