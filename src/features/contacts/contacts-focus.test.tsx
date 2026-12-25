/** Wohin der Tastaturfokus geht, wenn die Auswahlleiste der Kontakte kommt oder geht (#751). */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { Contact } from "@/contacts-core/queries";
import { ContactsPage } from "./contacts-page";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({
    children,
    "aria-current": current,
  }: {
    children: ReactNode;
    "aria-current"?: "true";
  }) => (
    <a href="#t" aria-current={current}>
      {children}
    </a>
  ),
}));
const cards = vi.hoisted(() =>
  ["Anna", "Berta", "Clara", "Team"].map((full) => ({
    id: full,
    accountId: "a",
    name: { full },
    kind: full === "Team" ? "group" : undefined,
  })),
);
vi.mock("@/contacts-core/queries", async (original) => ({
  ...(await original<object>()),
  useContacts: () => ({ data: cards as unknown as Contact[], books: [], isPending: false }),
  useContactsAccountId: () => "a",
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("./contact-actions", () => ({ useContactActions: () => ({ groups: [] }) }));
vi.mock("./move-menu", () => ({ MoveMenu: () => null }));
vi.mock("./contact-views", () => ({ ContactViews: () => null }));
vi.mock("./books-dialog", () => ({ BooksDialog: () => null }));
vi.mock("./contact-menu", () => ({ contactMenu: () => () => null }));
vi.mock("./contact-detail", () => ({ ContactDetail: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const show = (search: { id?: string } = {}) =>
  render(
    <ConfirmProvider>
      <ContactsPage search={search} />
    </ConfirmProvider>,
  );
const box = (name: string) => screen.getByRole("checkbox", { name: `${name} auswählen` });
const focused = () => document.activeElement?.closest("a")?.textContent ?? "";

it.each(["Knopf", "Esc"])("die Auswahl aufheben gibt den Fokus der letzten Person: %s", (how) => {
  show({ id: "Anna" });
  fireEvent.click(box("Clara"));
  fireEvent.click(box("Berta"));
  const clear = screen.getByRole("button", { name: "Auswahl aufheben" });
  clear.focus();
  if (how === "Knopf") fireEvent.click(clear);
  else fireEvent.keyDown(clear, { key: "Escape" });
  expect(focused()).toContain("Berta");
});

it.each([
  [{ id: "Clara" }, "Clara"],
  [{}, "Anna"],
])("„Auswählen“ und Esc: Fokus in die Leiste, dann zurück in die Liste (%o)", (search, name) => {
  show(search);
  const select = screen.getByRole("button", { name: "Auswählen" });
  select.focus();
  fireEvent.click(select);
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Alle auswählen" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(focused()).toContain(name);
});

it("ein Fokus auf dem Kästchen bleibt dort", () => {
  show();
  box("Berta").focus();
  fireEvent.click(box("Berta"));
  fireEvent.keyDown(box("Berta"), { key: "Escape" });
  expect(screen.queryByText("1 ausgewählt")).toBeNull();
  expect(document.activeElement).toBe(box("Berta"));
});

it("sind nur Gruppen zu sehen, geht der Fokus an eine Gruppe", () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.tagName !== "A") return new DOMRect(0, 0, 300, 200);
    return new DOMRect(0, this.textContent?.includes("Team") ? 40 : 300, 300, 60);
  });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Auswählen" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(focused()).toContain("Team");
});

it("Shift-Klick beginnt beim geöffneten Kontakt, wie in der Mailliste", () => {
  show({ id: "Anna" });
  fireEvent.click(box("Clara"), { shiftKey: true });
  expect(screen.getByText("3 ausgewählt")).toBeTruthy();
});
