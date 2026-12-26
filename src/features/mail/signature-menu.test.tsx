import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import { type CompanySignatures, NO_COMPANY, signaturesOf } from "@/mail-core/signature/choice";
import { SignatureMenu } from "./signature-menu";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search: _, ...props }: ComponentProps<"a"> & { to: string; search: unknown }) => (
    <a href={to} {...props} />
  ),
}));
afterEach(cleanup);

const identity: Identity = {
  id: "a",
  name: "Jonas Weber",
  email: "jonas@weber.test",
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature: "<p>Bisher</p>",
};
const book: SignatureBook = {
  signatures: [{ id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" }],
  defaults: {},
};

const setup = (saved = book, company: CompanySignatures = NO_COMPANY) => {
  const onChoose = vi.fn();
  render(
    <SignatureMenu
      identity={identity}
      signatures={signaturesOf([identity], ({ email }) => email, saved, company, true)}
      current={() => "address:a"}
      onChoose={onChoose}
      onClosed={() => {}}
    />,
  );
  return onChoose;
};
const open = () => fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });

describe("Menü „Signatur wählen“", () => {
  it("fehlt, solange es nur eine Signatur gibt", () => {
    setup(EMPTY_BOOK);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("ist da, wenn Antworten keine bekommen", () => {
    setup({ signatures: [], defaults: { [identity.email]: { reply: "none" } } });
    expect(screen.getByRole("button", { name: "Signatur wählen" })).toBeTruthy();
  });

  it("zeigt die in der Mail und setzt erst nach dem Schließen ein", async () => {
    const onChoose = setup();
    open();
    expect(
      screen.getByRole("menuitemradio", { name: identity.email }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Kurz" }));
    await waitFor(() => expect(onChoose).toHaveBeenCalledOnce());
    expect(onChoose.mock.calls[0]![0]).toMatchObject({ id: "s1" });
    open();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Keine" }));
    await waitFor(() => expect(onChoose).toHaveBeenLastCalledWith(null));
  });

  it("trennt die eigenen von den Vorlagen der Firma", () => {
    const template = { id: "main", name: "Lang", html: "<p>[Name]</p>", text: "[Name]" };
    setup(book, { ...NO_COMPANY, templates: [template] });
    open();
    expect(screen.getByText("Eigene Signaturen")).toBeTruthy();
    expect(screen.getByText("Vorlagen der Firma")).toBeTruthy();
  });
});
