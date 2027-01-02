import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { CalendarRef } from "./queries";

// Die Kalender der Seitenleiste und was ihre Einträge am Server ändern.
const refs = vi.hoisted(() => ({ calendars: [] as CalendarRef[] }));
const setVisible = vi.hoisted(() => vi.fn());
const deleted = vi.hoisted(() => vi.fn());
vi.mock("./queries", () => ({
  useCalendarRefs: () => refs,
  useSetCalendarVisible: () => ({ mutate: setVisible }),
  listKey: (accountId: string) => [accountId, "calendars"],
}));
vi.mock("./mutations", () => ({
  useCalendarMutations: () => ({
    deleteOne: { mutate: deleted },
    share: { mutateAsync: vi.fn() },
    edit: { mutateAsync: vi.fn() },
    createOne: { mutate: vi.fn(), isPending: false },
  }),
}));
// Ob Stalwart Links für Externe erlaubt (calendar-links-queries.test.tsx).
const offersLinks = vi.hoisted(() => vi.fn(() => false));
vi.mock("./calendar-links-queries", () => ({
  useOffersLinks: offersLinks,
  useIsPublished: () => false,
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call: vi.fn() }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/directory/queries", () => ({
  usePrincipals: () => ({ data: [] }),
  useColleagues: () => ({ colleagues: [] }),
}));
vi.mock("@/contacts-core/queries", () => ({ useContacts: () => ({ data: [] }) }));
vi.mock("../tasks/queries", () => ({ useTaskActions: () => ({}) }));
// Der Export holt die Termine und reicht die Datei dem Browser.
const fetched = vi.hoisted(() => vi.fn(async () => []));
const downloaded = vi.hoisted(() => vi.fn());
vi.mock("@/jmap/calendar", async (original) => ({
  ...(await original<typeof import("@/jmap/calendar")>()),
  getCalendarEvents: fetched,
}));
vi.mock("@/lib/download", () => ({ downloadText: downloaded, downloadBlob: vi.fn() }));

const { CalendarList } = await import("./calendar-list");

afterEach(cleanup);
beforeEach(() => {
  setVisible.mockReset();
  offersLinks.mockReset().mockReturnValue(false);
  deleted.mockReset();
  localStorage.clear();
});

const calendar = (more: Partial<CalendarRef> & { id: string; name: string }): CalendarRef => {
  const { id, name, ...rest } = more;
  return {
    key: `a:${id}`,
    accountId: "a",
    isPersonal: true,
    isOwner: true,
    owner: "",
    ownerEmail: "",
    name,
    color: "#2563eb",
    calendar: { id, name, isDefault: false } as CalendarRef["calendar"],
    mayWrite: true,
    visible: true,
    ...rest,
  };
};

const own = calendar({ id: "c1", name: "Baustellen" });
const standard = calendar({
  id: "c0",
  name: "Mein Kalender",
  calendar: { id: "c0", name: "Mein Kalender", isDefault: true } as CalendarRef["calendar"],
});
const readOnly = calendar({
  id: "c9",
  name: "Urlaub",
  accountId: "b",
  key: "b:c9",
  isPersonal: false,
  isOwner: false,
  owner: "Petra Keller",
  mayWrite: false,
});

const openOn = (name: string) => {
  fireEvent.contextMenu(screen.getByText(name), { clientX: 120, clientY: 80 });
  // Die Einträge in ihrer Reihenfolge, Anzeigen (ein Häkchen) eingeschlossen.
  return Array.from(
    screen.getByRole("menu").querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]'),
    (item) => item.textContent?.trim(),
  );
};

describe("a calendar's menu in the sidebar", () => {
  beforeEach(() => {
    refs.calendars = [standard, own, readOnly];
  });

  it("offers on an own calendar what Kalender verwalten does", () => {
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Baustellen")).toEqual([
      "Anzeigen",
      "Name und Farbe",
      "Teilen",
      "Erinnerung",
      "Als .ics exportieren",
      "Kalender löschen",
    ]);
    expect(screen.getByRole("menu", { name: "Kalendermenü „Baustellen“" })).toBeTruthy();
  });

  it("offers a link for people outside where the server allows it", () => {
    offersLinks.mockReturnValue(true);
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Baustellen")).toEqual([
      "Anzeigen",
      "Name und Farbe",
      "Teilen",
      "Link für Externe",
      "Erinnerung",
      "Als .ics exportieren",
      "Kalender löschen",
    ]);
  });

  it("keeps the standard calendar, as Kalender verwalten does", () => {
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Mein Kalender")).not.toContain("Kalender löschen");
  });

  it("offers on a shared calendar that may only be read: show and export", () => {
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Urlaub")).toEqual(["Anzeigen", "Als .ics exportieren"]);
  });

  it("offers the reminder on a shared calendar one may write to, as Kalender verwalten does", () => {
    refs.calendars = [
      calendar({
        id: "c5",
        name: "Info Termine",
        accountId: "g",
        key: "g:c5",
        isPersonal: false,
        owner: "info@weber-haustechnik.test",
        mayWrite: true,
      }),
    ];
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Info Termine")).toEqual(["Anzeigen", "Erinnerung", "Als .ics exportieren"]);
  });

  // Das Menü verdeckt seine Zeile: der Punkt in der Farbe des Kalenders sagt, wem es gilt.
  it("marks Anzeigen with the calendar's colour", () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Baustellen");
    const dot = screen
      .getByRole("menuitemcheckbox", { name: "Anzeigen" })
      .querySelector<HTMLElement>("[data-color-dot]");

    expect(dot?.style.backgroundColor).toBe("rgb(37, 99, 235)");
  });

  it("hides the calendar like its box", () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Baustellen");
    const show = screen.getByRole("menuitemcheckbox", { name: "Anzeigen" });
    expect(show.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(show);

    expect(setVisible).toHaveBeenCalledWith({ calendar: own, visible: false });
    expect(
      (screen.getByRole("checkbox", { name: "Baustellen anzeigen" }) as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("opens Name und Farbe after the menu is gone", async () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Baustellen");
    fireEvent.click(screen.getByRole("menuitem", { name: "Name und Farbe" }));

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(await screen.findByRole("dialog", { name: "„Baustellen“ bearbeiten" })).toBeTruthy();
  });

  // Die Tastatur erreicht nur die Box: Nach dem Dialog, den das Menü geöffnet hat, steht sie wieder dort.
  it("gives the focus back to the box after a dialog the menu opened from the keyboard", async () => {
    render(<CalendarList onManage={vi.fn()} />);
    const box = screen.getByRole("checkbox", { name: "Baustellen anzeigen" });
    box.focus();
    fireEvent.contextMenu(box, { clientX: 20, clientY: 20, button: -1 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Name und Farbe" }));
    const dialog = await screen.findByRole("dialog", { name: "„Baustellen“ bearbeiten" });
    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("deletes after asking, as in Kalender verwalten", async () => {
    render(
      <ConfirmProvider>
        <CalendarList onManage={vi.fn()} />
      </ConfirmProvider>,
    );
    const answer = async (button: string) => {
      openOn("Baustellen");
      fireEvent.click(screen.getByRole("menuitem", { name: "Kalender löschen" }));
      const question = await screen.findByRole("alertdialog", {
        name: "Kalender „Baustellen“ mit allen Terminen löschen?",
      });
      fireEvent.click(within(question).getByRole("button", { name: button }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    };
    await answer("Abbrechen");
    expect(deleted).not.toHaveBeenCalled();
    await answer("Kalender löschen");

    await waitFor(() => expect(deleted).toHaveBeenCalledWith(own, expect.anything()));
  });

  it("shows or hides tasks and birthdays, the one thing their rows do", () => {
    render(<CalendarList onManage={vi.fn()} />);

    expect(openOn("Fällige Aufgaben")).toEqual(["Anzeigen"]);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Anzeigen" }));
    expect(localStorage.getItem("kontext.hiddenCalendars")).toContain("tasks");
    expect(openOn("Geburtstage")).toEqual(["Anzeigen"]);
  });
});

describe("a calendar's menu in the sidebar, each entry does its own thing", () => {
  beforeEach(() => {
    refs.calendars = [standard, own, readOnly];
    fetched.mockClear();
    downloaded.mockClear();
  });

  it("opens Teilen for the calendar, not another dialog", async () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Baustellen");
    fireEvent.click(screen.getByRole("menuitem", { name: "Teilen" }));

    expect(await screen.findByRole("dialog", { name: "„Baustellen“ teilen" })).toBeTruthy();
  });

  it("opens Erinnerung for the calendar, not another dialog", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <CalendarList onManage={vi.fn()} />
      </QueryClientProvider>,
    );
    openOn("Baustellen");
    fireEvent.click(screen.getByRole("menuitem", { name: "Erinnerung" }));

    expect(await screen.findByRole("dialog", { name: "Erinnerung für „Baustellen“" })).toBeTruthy();
  });

  it("saves the calendar as Urlaub.ics", async () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Urlaub");
    fireEvent.click(screen.getByRole("menuitem", { name: "Als .ics exportieren" }));

    await waitFor(() =>
      expect(downloaded).toHaveBeenCalledWith(expect.any(String), "Urlaub.ics", "text/calendar"),
    );
    expect(fetched).toHaveBeenCalledWith(expect.anything(), "b", "c9");
  });

  it("hides the birthdays from their menu, like their box", () => {
    render(<CalendarList onManage={vi.fn()} />);
    openOn("Geburtstage");
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Anzeigen" }));

    expect(localStorage.getItem("kontext.hiddenCalendars")).toContain("birthdays");
    expect(
      (screen.getByRole("checkbox", { name: "Geburtstage anzeigen" }) as HTMLInputElement).checked,
    ).toBe(false);
  });
});
