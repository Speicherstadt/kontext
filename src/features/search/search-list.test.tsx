import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { User } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { overwriteGetLocale } from "@/paraglide/runtime";
import type { Group, Hit } from "./hit";
import { SearchList } from "./search-list";

afterEach(cleanup);
// jsdom kennt kein Scrollen.
Element.prototype.scrollIntoView = vi.fn();

const hit = (id: string): Hit => ({ id, title: id, icon: User, open: () => undefined });
const contacts: Group = { id: "contacts", label: "Kontakte", hits: [hit("Petra"), hit("Peter")] };
const mails: Group = { id: "mail", label: "Mail", hits: [hit("Angebot")] };

const list = (props: Partial<Parameters<typeof SearchList>[0]> = {}) => (
  <SearchList
    text="pet"
    onText={() => undefined}
    groups={[contacts]}
    searching={false}
    unanswered={[]}
    onPick={() => undefined}
    onClose={() => undefined}
    {...props}
  />
);
const field = () => screen.getByRole("combobox", { name: "Alles durchsuchen" });
const active = () => {
  const id = field().getAttribute("aria-activedescendant");
  return id ? document.getElementById(id)?.textContent : undefined;
};
const press = (key: string, more = {}) => fireEvent.keyDown(field(), { key, ...more });

describe("SearchList", () => {
  it("nennt Feld, Liste und Gruppen nach dem Combobox-Muster", () => {
    render(list({ groups: [contacts, mails] }));
    const box = screen.getByRole("listbox", { name: "Alles durchsuchen" });
    expect(field().getAttribute("aria-controls")).toBe(box.id);
    expect(field().getAttribute("aria-expanded")).toBe("true");
    screen.getByRole("group", { name: "Kontakte" });
    screen.getByRole("group", { name: "Mail" });
    expect(screen.getAllByRole("option", { selected: true })).toHaveLength(1);
  });

  it("geht mit den Pfeiltasten durch alle Gruppen und im Kreis", () => {
    render(list({ groups: [contacts, mails] }));
    expect(active()).toContain("Petra");
    press("ArrowDown");
    press("ArrowDown");
    expect(active()).toContain("Angebot");
    press("ArrowDown");
    expect(active()).toContain("Petra");
    press("ArrowUp");
    expect(active()).toContain("Angebot");
  });

  it("öffnet mit Enter den gewählten Treffer, nicht beim Bestätigen einer Eingabemethode", () => {
    const onPick = vi.fn();
    render(list({ onPick }));
    press("ArrowDown");
    press("Enter", { isComposing: true });
    expect(onPick).not.toHaveBeenCalled();
    press("Enter");
    expect(onPick.mock.calls).toEqual([[contacts.hits[1]]]);
  });

  it("behält den gewählten Treffer, wenn darüber noch welche ankommen", () => {
    const { rerender } = render(list());
    press("ArrowDown");
    expect(active()).toContain("Peter");
    rerender(list({ groups: [mails, contacts] }));
    expect(active()).toContain("Peter");
  });

  it("schließt mit Esc", () => {
    const onClose = vi.fn();
    render(list({ onClose }));
    press("Escape");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("sagt, wie viele Treffer es sind, dass gesucht wird und wann es keine gibt", () => {
    const { rerender } = render(list({ groups: [contacts, mails] }));
    expect(screen.getByRole("status").textContent).toBe("3 Treffer");
    rerender(list({ groups: [], searching: true }));
    expect(screen.getByRole("status").textContent).toBe("Suche läuft …");
    expect(field().getAttribute("aria-expanded")).toBe("false");
    rerender(list({ groups: [] }));
    expect(screen.getByRole("status").textContent).toBe("Keine Treffer");
  });

  it("zählt auf Englisch einen Treffer in der Einzahl", () => {
    overwriteGetLocale(() => "en");
    try {
      const { rerender } = render(list({ groups: [mails] }));
      expect(screen.getByRole("status").textContent).toBe("1 result");
      rerender(list({ groups: [contacts] }));
      expect(screen.getByRole("status").textContent).toBe("2 results");
    } finally {
      overwriteGetLocale(() => "de"); // wie in test-setup.ts
    }
  });

  it("nennt die Bereiche ohne Antwort und zeigt die Treffer der anderen", () => {
    render(list({ unanswered: ["Mail", "Kalender"] }));
    expect(screen.getByRole("status").textContent).toContain("Keine Antwort von: Mail, Kalender.");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });
});
