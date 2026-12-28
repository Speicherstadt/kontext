import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { Contact } from "@/contacts-core/queries";
import { TaskRow } from "@/features/tasks/task-row";
import { DEFAULT_COLUMNS, type Task } from "@/lib/tasks";
import { ContactsPage } from "./contacts-page";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@/components/restored-place", () => ({ useLeaveMissing: () => undefined }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children, className }: { children: ReactNode; className?: string }) => (
    <a href="#t" className={className}>
      {children}
    </a>
  ),
}));
const card = vi.hoisted(() => ({ id: "k1", accountId: "a", name: { full: "Petra Hoffmann" } }));
vi.mock("@/contacts-core/queries", async (original) => ({
  ...(await original<object>()),
  useContacts: () => ({ data: [card as unknown as Contact], books: [], isPending: false }),
  useContactsAccountId: () => "a",
}));
vi.mock("@/features/tasks/queries", () => ({
  useTaskActions: () => ({ update: vi.fn(), remove: vi.fn() }),
  useColumns: () => DEFAULT_COLUMNS,
  useOnMyBoards: () => () => true,
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/presence/person-avatar", () => ({
  PersonAvatar: ({ name }: { name: string }) => <span>{name}</span>,
}));
vi.mock("@/features/photos/colleague-avatar", () => ({
  ColleagueAvatar: ({ name }: { name: string }) => <span>{name}</span>,
}));
// Um die Aufgaben des Kontakts geht es: die Liste, die Bücher und der Rest des Kontakts fehlen.
vi.mock("./contact-list", () => ({ ContactList: () => null }));
vi.mock("./contact-views", () => ({ ContactViews: () => null }));
vi.mock("./books-dialog", () => ({ BooksDialog: () => null }));
vi.mock("./contact-selection-bar", () => ({
  ContactSelectionBar: ({ picked }: { picked: Contact[] }) => <p>{picked.length} ausgewählt</p>,
}));
vi.mock("./contact-menu", () => ({ contactMenu: () => () => null }));
const task = {
  id: "t1",
  accountId: "a",
  projectId: null,
  title: "Angebot Hoffmann",
  status: "open",
  assigneeId: "anna",
  dueDate: null,
  checklist: [],
  links: [],
} as unknown as Task;
vi.mock("./contact-detail", () => ({
  ContactDetail: () => (
    <TaskRow
      task={task}
      today="2026-01-05"
      active={false}
      board={null}
      assignee="Anna"
      inTasks={false}
      onToggle={() => undefined}
    />
  ),
}));
// Der Editor steht in der Seite, nicht in einem Dialog; bei Gruppen mit einer Box je Mitglied.
vi.mock("./contact-editor", () => ({
  ContactEditor: () => <input type="checkbox" aria-label="Mitglied" />,
}));

afterEach(() => {
  cleanup();
  navigate.mockClear();
});

it("„c“ legt nach Rechtsklick auf eine Aufgabe des Kontakts und Escape einen Kontakt an", async () => {
  render(
    <ConfirmProvider>
      <ContactsPage search={{ id: "k1" }} />
    </ConfirmProvider>,
  );
  // Das Bild der Kollegin am Rand der Zeile: weder Link noch Box.
  fireEvent.contextMenu(screen.getByText("Anna"), { clientX: 120, clientY: 80 });
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  await new Promise((done) => setTimeout(done, 20));

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "c" });
  expect(navigate).toHaveBeenCalledWith(
    expect.objectContaining({ search: expect.objectContaining({ id: "new" }) }),
  );
});

it("„c“ verlässt beim Bearbeiten nicht den Editor, wenn dort eine Box den Fokus hat", () => {
  render(
    <ConfirmProvider>
      <ContactsPage search={{ id: "k1", edit: true }} />
    </ConfirmProvider>,
  );
  fireEvent.keyDown(screen.getByRole("checkbox", { name: "Mitglied" }), { key: "c" });
  expect(navigate).not.toHaveBeenCalled();
});

it.each(["Seite", "Kästchen"])("Esc beendet das Auswählen, Fokus: %s", (focus) => {
  render(
    <ConfirmProvider>
      <ContactsPage search={{}} />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Auswählen" }));
  expect(screen.getByText("0 ausgewählt")).toBeTruthy();
  const box = document.body.appendChild(document.createElement("input"));
  box.type = "checkbox";
  fireEvent.keyDown(focus === "Seite" ? document.body : box, { key: "Escape" });
  box.remove();
  expect(screen.queryByText("0 ausgewählt")).toBeNull();
});
