/** Bücher laden je Konto; das eigene kann nach dem von info@ kommen, wenn schon etwas eingegeben ist. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BookRef, Contact } from "@/contacts-core/queries";
import { m } from "@/paraglide/messages";
import { GroupEditor } from "./group-editor";
import { VCardSection } from "./vcard-section";

const created = vi.hoisted(() => vi.fn(async (_: { book: { accountId: string } }) => "neu"));
const imported = vi.hoisted(() => vi.fn(async (..._: unknown[]) => 1));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/jmap/contacts", async (actual) => ({
  ...(await actual<object>()),
  listContacts: async () => [],
  createContacts: imported,
}));
vi.mock("@/contacts-core/queries", async (actual) => ({
  ...(await actual<object>()),
  useContactsAccountId: () => "jonas",
  useContactMutations: () => ({
    create: { mutateAsync: created },
    update: { mutateAsync: vi.fn() },
  }),
}));
vi.mock("./contact-actions", () => ({ useDeleteFromEditor: () => vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn(async () => undefined) }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const book = (accountId: string, isPersonal: boolean): BookRef => ({
  key: `${accountId}:b`,
  accountId,
  isPersonal,
  owner: accountId,
  name: accountId,
  book: { id: "b", name: accountId, isDefault: true } as BookRef["book"],
  mayWrite: true,
});
const INFO = book("info", false);
const OWN = book("jonas", true);
const within = (children: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

it("nimmt ohne Eingabe das eigene Buch, sobald es da ist", () => {
  const { rerender } = render(within(<VCardSection books={[]} />));
  const button = () => screen.getByRole("button", { name: m.contacts_import() });
  expect(button()).toHaveProperty("disabled", true);
  rerender(within(<VCardSection books={[INFO]} />));
  rerender(within(<VCardSection books={[INFO, OWN]} />));
  expect(button()).toHaveProperty("disabled", false);
  const select = screen.getByRole("combobox", { name: m.contacts_vcard_book() });
  expect(select.textContent).toContain("jonas");
});

it("importiert in das Buch, mit dem die Datei verglichen wurde", async () => {
  const { rerender } = render(within(<VCardSection books={[INFO]} />));
  const csv = "Vorname;Nachname;E-Mail\r\nKäthe;Müller;kaethe@mueller.test\r\n";
  const file = new File([csv], "kunden.csv", { type: "text/csv" });
  fireEvent.change(screen.getByLabelText(m.contacts_import_file()), { target: { files: [file] } });
  await screen.findByRole("button", { name: m.contacts_import_confirm({ count: 1 }) });
  rerender(within(<VCardSection books={[INFO, OWN]} />));
  fireEvent.click(screen.getByRole("button", { name: m.contacts_import_confirm({ count: 1 }) }));
  await waitFor(() => expect(imported).toHaveBeenCalled());
  expect(imported.mock.calls[0]![1]).toBe("info");
});

it("speichert eine Gruppe in dem Konto, aus dem ihre Mitglieder sind", async () => {
  const contacts = [
    { id: "1", uid: "uid-info", accountId: "info", name: { full: "Ada Arnold" } } as Contact,
  ];
  const editor = (books: BookRef[]) => within(<GroupEditor contacts={contacts} books={books} />);
  const { rerender } = render(editor([INFO]));
  fireEvent.click(screen.getByRole("checkbox", { name: /Ada Arnold/ }));
  rerender(editor([INFO, OWN]));
  fireEvent.change(screen.getByLabelText(m.contacts_group_name()), { target: { value: "Bau" } });
  fireEvent.submit(document.querySelector("form")!);
  await waitFor(() => expect(created).toHaveBeenCalled());
  expect(created.mock.calls[0]![0].book.accountId).toBe("info");
});
