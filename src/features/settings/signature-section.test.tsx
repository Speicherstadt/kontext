import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import { NO_COMPANY } from "@/mail-core/signature/choice";
import { SignatureSection } from "./signature-section";

const EMAIL = "jonas@weber.test";
const at = vi.hoisted(() => ({
  html: "",
  book: null as unknown,
  company: null as unknown,
  error: null as unknown,
  writes: [] as string[],
  confirm: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/auth/session", () => ({
  useSession: () => ({ data: { username: "jonas@weber.test" } }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: at.toast }) }));
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => at.confirm }));
vi.mock("@/jmap/settings", () => ({
  updateIdentity: async (
    _client: unknown,
    _account: string,
    _id: string,
    patch: Partial<Identity>,
  ) => {
    at.writes.push("identity");
    at.html = patch.htmlSignature ?? at.html;
  },
}));
vi.mock("@/account/queries", async (original) => ({
  useSave: (await original<typeof import("@/account/queries")>()).useSave,
  usePersonalAccountId: () => "a",
  usePersonalIdentities: () => ({
    isPending: false,
    data: [
      {
        id: "i",
        name: "Jonas Weber",
        email: EMAIL,
        replyTo: null,
        bcc: null,
        textSignature: "",
        htmlSignature: at.html,
      },
    ],
  }),
}));
vi.mock("@/mail-core/signature/use-signatures", async (original) => ({
  ...(await original<typeof import("@/mail-core/signature/use-signatures")>()),
  useSignatureBook: () => ({ data: at.book, error: at.error, isPending: false, refetch: () => {} }),
  useCompanySignatures: () => ({ data: at.company, isPending: false }),
  useChangeSignatureBook: () => ({
    mutateAsync: async (change: (book: SignatureBook) => SignatureBook) => {
      at.writes.push("book");
      at.book = change(at.book as SignatureBook);
    },
  }),
}));

// jsdom kennt es nicht; Radix ruft es beim Öffnen der Auswahl.
Element.prototype.scrollIntoView = () => {};

const short = { id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" };

beforeEach(() => {
  Object.assign(at, { html: "<p>Bisher</p>", book: EMPTY_BOOK, company: NO_COMPANY, error: null });
  at.writes = [];
  at.confirm.mockReset().mockResolvedValue(true);
  at.toast.mockReset();
});
afterEach(cleanup);

const show = () => {
  const client = new QueryClient();
  const ui = () => (
    <QueryClientProvider client={client}>
      <SignatureSection />
    </QueryClientProvider>
  );
  const { rerender } = render(ui());
  return { again: () => rerender(ui()) };
};
const address = () => within(screen.getByRole("region", { name: EMAIL }));
const more = () => within(screen.getByRole("region", { name: "Weitere Signaturen" }));
const save = () => fireEvent.click(address().getByRole("button", { name: "Speichern" }));
const pick = async (field: string, option: string) => {
  fireEvent.keyDown(address().getByRole("combobox", { name: field }), { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("option", { name: option }), { key: "Enter" });
};

describe("Einstellungen → Signatur", () => {
  it("mit einer Signatur ist es wie bisher, und Speichern ändert sie nicht", async () => {
    show();
    expect(address().queryByRole("combobox")).toBeNull();
    fireEvent.change(address().getByLabelText("Absendername"), { target: { value: "J. Weber" } });
    save();
    await waitFor(() => expect(at.toast).toHaveBeenCalledWith("Gespeichert"));
    expect(at.writes).toEqual(["identity"]);
    expect(at.html).toBe("<p>Bisher</p>");
  });

  it("für Antworten lässt sich auch dann „Keine“ wählen", async () => {
    show();
    fireEvent.click(address().getByRole("button", { name: "Für Antworten anders …" }));
    const field = "Signatur für Antworten und Weiterleitungen";
    expect(document.activeElement).toBe(address().getByRole("combobox", { name: field }));
    await pick(field, "Keine");
    save();
    await waitFor(() => expect(at.writes).toEqual(["book", "identity"]));
    expect(at.book).toEqual({ signatures: [], defaults: { [EMAIL]: { reply: "none" } } });
    expect(at.html).toBe("<p>Bisher</p>");
  });

  it("macht eine andere zum Standard und hebt die bisherige auf", async () => {
    at.book = { signatures: [short], defaults: {} };
    show();
    await pick("Signatur für neue Mails", "Kurz");
    expect(address().queryByRole("textbox", { name: `Signatur ${EMAIL}` })).toBeNull();
    save();
    await waitFor(() => expect(at.html).toBe("<p>JW</p>"));
    expect(at.writes).toEqual(["book", "identity"]);
    expect((at.book as SignatureBook).signatures.map(({ name }) => name)).toEqual(["Kurz", EMAIL]);
    expect(at.toast.mock.calls[0]![0]).toContain("Weitere Signaturen");
  });

  it("behält, was in der Signatur der Adresse geändert ist, wenn man eine andere nur ansieht", async () => {
    at.html = '<div data-signature-html=""><p>Bisher</p></div>';
    at.book = { signatures: [short], defaults: {} };
    show();
    const name = `Signatur ${EMAIL}, HTML-Quelltext`;
    fireEvent.change(address().getByRole("textbox", { name }), {
      target: { value: "<p>Neu geschrieben</p>" },
    });
    await pick("Signatur für neue Mails", "Kurz");
    await pick("Signatur für neue Mails", "Signatur dieser Adresse");
    const field = address().getByRole("textbox", { name }) as HTMLTextAreaElement;
    expect(field.value).toBe("<p>Neu geschrieben</p>");
    await pick("Signatur für neue Mails", "Kurz");
    save();
    await waitFor(() => expect(at.html).toBe(short.html));
    expect((at.book as SignatureBook).signatures[1]!.html).toContain("Neu geschrieben");
  });

  it("legt an, benennt nach einer Kopie um und löscht mit Rückfrage", async () => {
    at.html = short.html;
    at.book = { signatures: [short], defaults: {} };
    const { again } = show();
    fireEvent.click(more().getByRole("button", { name: "Kurz duplizieren" }));
    const name = more().getByLabelText("Name der Signatur") as HTMLInputElement;
    expect(name.value).toBe("Kurz (2)");
    fireEvent.change(name, { target: { value: "Englisch" } });
    fireEvent.click(more().getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect((at.book as SignatureBook).signatures).toHaveLength(2));
    expect((at.book as SignatureBook).signatures[1]).toMatchObject({
      name: "Englisch",
      html: short.html,
    });
    again();
    fireEvent.click(await more().findByRole("button", { name: "Kurz löschen" }));
    await waitFor(() => expect((at.book as SignatureBook).signatures).toHaveLength(1));
    expect(at.confirm.mock.calls[0]![0].text).toContain(EMAIL);
    expect(at.html).toBe("");
  });

  it("sagt, wenn die Datei nicht zu lesen ist, und lässt die Adresse bearbeiten", async () => {
    Object.assign(at, { book: undefined, error: { type: "unreadable", message: "" } });
    show();
    expect(more().getByRole("alert").textContent).toContain("kontext-signatures.json");
    save();
    await waitFor(() => expect(at.writes).toEqual(["identity"]));
  });
});
