import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { FolderRow } from "./folder-menu";

const updateMailbox = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/jmap/folders", () => ({
  updateMailbox,
  deleteMailboxes: vi.fn(),
  markMailboxRead: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

afterEach(() => {
  cleanup();
  updateMailbox.mockClear();
});

const box = (id: string, name: string, role: string | null, parentId: string | null): Mailbox => ({
  id,
  name,
  role,
  parentId,
  sortOrder: 0,
  totalEmails: 0,
  unreadEmails: 0,
});

const renderRow = (mailbox: Mailbox, mailboxes: Mailbox[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FolderRow accountId="acc" mailbox={mailbox} mailboxes={mailboxes} activeId={undefined}>
        <span>{mailbox.name}</span>
      </FolderRow>
    </QueryClientProvider>,
  );

const openMove = (mailbox: Mailbox, mailboxes: Mailbox[]) => {
  renderRow(mailbox, mailboxes);
  fireEvent.pointerDown(screen.getByRole("button", { name: `Ordnermenü „${mailbox.name}“` }), {
    pointerType: "mouse",
    button: 0,
  });
  fireEvent.click(screen.getByRole("menuitem", { name: "Verschieben" }));
  return screen.getByRole("combobox");
};

describe("moving a folder", () => {
  // A folder under the Posteingang (made by another mail program): the Posteingang is no move
  // target, so the dialog must still show where the folder is, not "—" (the top level).
  it("shows a folder's current parent even when it is no move target", () => {
    const inbox = box("i", "Inbox", "inbox", null);
    const projects = box("p", "Projekte", null, "i");
    const other = box("k", "Kunden", null, null);
    const select = openMove(projects, [inbox, projects, other]);

    expect(select.textContent).toContain("Posteingang");
    fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "—" }));
    fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
    expect(updateMailbox).toHaveBeenCalledWith({}, "acc", "p", { parentId: null });
  });
});

describe("Verschieben in einen von Hand sortierten Ordner", () => {
  it("stellt den Ordner dort ans Ende", () => {
    const parent = box("k", "Kunden", null, null);
    const siblings = [
      { ...box("a", "Weber", null, "k"), sortOrder: 1 },
      { ...box("b", "Keller", null, "k"), sortOrder: 2 },
    ];
    const moved = box("p", "Projekte", null, null);
    const select = openMove(moved, [parent, ...siblings, moved]);
    fireEvent.keyDown(select, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "Kunden" }));
    fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
    expect(updateMailbox).toHaveBeenCalledWith({}, "acc", "p", { parentId: "k", sortOrder: 3 });
  });
});

describe("right-click on a folder", () => {
  it("offers what „…“ offers and opens the dialog of the entry", () => {
    const projects = { ...box("p", "Projekte", null, null), totalEmails: 3, unreadEmails: 1 };
    renderRow(projects, [box("i", "Inbox", "inbox", null), projects]);
    fireEvent.contextMenu(screen.getByText("Projekte"), { clientX: 40, clientY: 200 });

    const menu = screen.getByRole("menu", { name: "Ordnermenü „Projekte“" });
    const entries = Array.from(menu.querySelectorAll('[role="menuitem"]'), (item) =>
      item.textContent?.trim(),
    );
    expect(entries).toEqual([
      "Alle als gelesen markieren",
      "Als .mbox exportieren",
      "Umbenennen",
      "Verschieben",
      "Löschen",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Umbenennen" }));
    expect(screen.getByRole("dialog", { name: "Projekte: Umbenennen" })).toBeTruthy();
  });

  it("leaves a standard folder without entries to the browser's menu", () => {
    const sent = box("s", "Sent", "sent", null);
    renderRow(sent, [sent]);
    expect(fireEvent.contextMenu(screen.getByText("Sent"), { clientX: 40, clientY: 200 })).toBe(
      true,
    );
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
