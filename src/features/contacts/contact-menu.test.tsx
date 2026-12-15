import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ContextMenu } from "@/components/ui/context-menu";
import type { BookRef, Contact } from "@/contacts-core/queries";
import { contactMenu } from "./contact-menu";

// Die Mutationen des Servers: Löschen und Verschieben gelingen.
const removed = vi.hoisted(() => vi.fn(async () => undefined));
const moved = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/contacts-core/queries", async (actual) => ({
  ...(await actual<object>()),
  useContactMutations: () => ({
    update: { mutateAsync: vi.fn() },
    removeMany: { mutateAsync: removed, isPending: false },
    moveMany: { mutateAsync: moved, isPending: false },
  }),
}));
vi.mock("@/auth/session", async () => {
  const { CAPABILITIES } = await import("@/jmap/client");
  return { useSession: () => ({ data: { primaryAccounts: { [CAPABILITIES.mail]: "m1" } } }) };
});
// Was gespeichert wird: Inhalt, Dateiname, Typ.
const saved = vi.hoisted(() => vi.fn());
vi.mock("@/lib/download", () => ({ downloadText: saved }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("../phone/phone-page", () => ({
  usePhoneDial: () => ({ available: false, busy: false, dial: vi.fn() }),
}));
// Ein Link ohne Router: was er tut, prüft die E2E (e2e/contacts-menu.spec.ts).
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search, ...rest }: Record<string, unknown>) => (
    <a {...rest}>{children as never}</a>
  ),
}));

afterEach(cleanup);

const book = {
  key: "a:b1",
  accountId: "a",
  isPersonal: true,
  owner: "",
  name: "Kontakte",
  book: { id: "b1", name: "Kontakte" },
  mayWrite: true,
} as BookRef;

// Ein zweites Buch im selben Konto: Ziel für „Verschieben nach …“.
const archive = {
  ...book,
  key: "a:b2",
  name: "Archiv",
  book: { id: "b2", name: "Archiv" },
} as BookRef;

const person = (id: string, name: string, more: Partial<Contact> = {}): Contact =>
  ({
    id,
    uid: `u-${id}`,
    accountId: "a",
    name: { full: name },
    addressBookIds: { b1: true },
    ...more,
  }) as Contact;

const ada = person("1", "Ada Arnold", {
  emails: { e: { address: "ada@arnold.test" } },
  phones: { p: { number: "+49 40 123" } },
});
const bea = person("2", "Bea Brandt");
const cem = person("3", "Cem Celik");

const List = ({
  picked,
  onPickedDone = vi.fn(),
  onDeleted = vi.fn(),
  books = [book],
}: {
  picked: Contact[];
  onPickedDone?: () => void;
  onDeleted?: (keys: Set<string>) => void;
  books?: BookRef[];
}) => {
  const menuFor = contactMenu({
    picked,
    all: [ada, bea, cem],
    books,
    ownAccount: "a",
    book: undefined,
    onPickedDone,
    onDeleted,
  });
  return (
    <ConfirmProvider>
      <ul>
        {[ada, bea, cem].map((card) => (
          <li key={card.id}>
            <ContextMenu label={card.name?.full ?? ""} menu={menuFor(card)}>
              <a href={`#${card.id}`}>{card.name?.full}</a>
            </ContextMenu>
          </li>
        ))}
      </ul>
    </ConfirmProvider>
  );
};

/** Answers the question „… löschen?“ that follows the item. */
const answer = async (title: RegExp, button: string) => {
  const question = await screen.findByRole("alertdialog", { name: title });
  fireEvent.click(within(question).getByRole("button", { name: button }));
};

const openOn = (name: string) => {
  fireEvent.contextMenu(screen.getByText(name), { clientX: 120, clientY: 80 });
  return screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
};

describe("a contact's menu", () => {
  it("offers mail, call and edit for one contact, as its pane does", () => {
    render(<List picked={[]} />);

    expect(openOn("Ada Arnold")).toEqual([
      "Mail schreiben",
      "Anrufen",
      "Bearbeiten",
      "Als vCard exportieren",
      "Löschen",
    ]);
    expect(screen.getByRole("menuitem", { name: "Anrufen" }).getAttribute("href")).toBe(
      "tel:+4940123",
    );
  });

  it("leaves out mail and call where the contact has no address or number", () => {
    render(<List picked={[]} />);

    expect(openOn("Bea Brandt")).toEqual(["Bearbeiten", "Als vCard exportieren", "Löschen"]);
  });

  it("acts on all picked on a picked one: only what the selection bar does", () => {
    render(<List picked={[ada, bea]} />);

    expect(openOn("Ada Arnold")).toEqual(["Als vCard exportieren", "Löschen"]);
  });

  it("deletes the picked ones and ends the selection", async () => {
    const onPickedDone = vi.fn();
    const onDeleted = vi.fn();
    render(<List picked={[ada, bea]} onPickedDone={onPickedDone} onDeleted={onDeleted} />);
    openOn("Bea Brandt");
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    await answer(/2 Kontakte löschen/, "Löschen");

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(new Set(["a/1", "a/2"])));
    expect(removed).toHaveBeenCalledWith([ada, bea]);
    expect(onPickedDone).toHaveBeenCalled();
  });

  it("deletes only the one off the selection and keeps the selection", async () => {
    const onPickedDone = vi.fn();
    const onDeleted = vi.fn();
    render(<List picked={[ada, bea]} onPickedDone={onPickedDone} onDeleted={onDeleted} />);
    openOn("Cem Celik");
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    await answer(/Cem Celik wirklich löschen/, "Löschen");

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(new Set(["a/3"])));
    expect(onPickedDone).not.toHaveBeenCalled();
  });

  it("deletes nothing with „Abbrechen“, although the menu is gone by then", async () => {
    const onDeleted = vi.fn();
    removed.mockClear();
    render(<List picked={[]} onDeleted={onDeleted} />);
    openOn("Cem Celik");
    fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
    expect(screen.queryByRole("menu")).toBeNull();
    await answer(/Cem Celik wirklich löschen/, "Abbrechen");

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(removed).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  // Wie nach „Verschieben“ in der Auswahlleiste (onMoved={onClear}): Die Auswahl ist erledigt.
  it("moves the picked ones and ends the selection", async () => {
    const onPickedDone = vi.fn();
    render(<List picked={[ada, bea]} onPickedDone={onPickedDone} books={[book, archive]} />);
    openOn("Bea Brandt");
    fireEvent.click(screen.getByRole("menuitem", { name: "Verschieben nach …" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archiv" }));

    await waitFor(() => expect(moved).toHaveBeenCalledWith({ cards: [ada, bea], book: archive }));
    await waitFor(() => expect(onPickedDone).toHaveBeenCalled());
  });

  it("moves only the one off the selection and keeps the selection", async () => {
    const onPickedDone = vi.fn();
    render(<List picked={[ada, bea]} onPickedDone={onPickedDone} books={[book, archive]} />);
    openOn("Cem Celik");
    fireEvent.click(screen.getByRole("menuitem", { name: "Verschieben nach …" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archiv" }));

    await waitFor(() => expect(moved).toHaveBeenCalledWith({ cards: [cem], book: archive }));
    expect(onPickedDone).not.toHaveBeenCalled();
  });

  it("saves one contact under its name, as its pane does, several as Kontakte.vcf", () => {
    render(<List picked={[ada, bea]} />);
    openOn("Cem Celik");
    fireEvent.click(screen.getByRole("menuitem", { name: "Als vCard exportieren" }));
    openOn("Ada Arnold");
    fireEvent.click(screen.getByRole("menuitem", { name: "Als vCard exportieren" }));

    expect(saved.mock.calls.map(([, name]) => name)).toEqual(["Cem Celik.vcf", "Kontakte.vcf"]);
  });
});
