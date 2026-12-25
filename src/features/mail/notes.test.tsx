import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertSetOk } from "@/jmap/client";
import type { EmailSummary } from "@/jmap/types";
import { withNote } from "@/lib/mail-notes";
import { m } from "@/paraglide/messages";
import { MailNotes } from "./notes";

const stub = vi.hoisted(() => ({ mutateAsync: vi.fn(), show: vi.fn() }));
vi.mock("@/mail-core/mail-notes", () => ({ useSetNote: () => stub }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => stub }));
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => async () => true }));
vi.mock("./assignment", () => ({
  usePeople: () => ({ me: "anna", people: [], nameOf: () => "Anna Weber" }),
}));
vi.mock("./conversation", () => ({ useConversation: () => ({ earlier: [], later: [] }) }));
vi.mock("./queries", () => ({
  useMailAccounts: () => [{ id: "info", isPersonal: false }],
  useMailboxes: () => ({ data: [] }),
}));

const mail = (id: string) => ({ id, mailboxIds: {} }) as unknown as EmailSummary;
const noted = withNote(mail("m1"), "n1", {
  id: "n1",
  by: "anna",
  at: "2026-12-01T10:00:00Z",
  text: "Kulanz bis Freitag",
});
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: m.mail_note() });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("MailNotes", () => {
  beforeEach(() => {
    stub.mutateAsync.mockReset().mockResolvedValue(undefined);
    stub.show.mockReset();
  });
  afterEach(cleanup);

  it("sagt verständlich, dass an die Mail keine Notiz mehr passt, und behält den Text", async () => {
    // So lehnt Stalwart 1.3.2 ab (crates/jmap/src/api/metadata/violation.rs).
    const description = "Metadata entry count 129 exceeds the maximum of 128.";
    const refused = { notUpdated: { voll: { type: "invalidProperties", description } } };
    stub.mutateAsync.mockImplementation(async () => assertSetOk(refused, "Email/set"));
    render(<MailNotes accountId="info" email={mail("voll")} />);
    press(m.mail_note());
    fireEvent.change(field(), { target: { value: "Noch eine" } });
    press(m.mail_note_save());
    await waitFor(() => expect(stub.show).toHaveBeenCalledWith(m.mail_note_full(), "error"));
    expect(field().value).toBe("Noch eine");
  });

  it("behält eine angefangene Änderung über einen Blick auf eine andere Mail", () => {
    const first = render(<MailNotes accountId="info" email={noted} />);
    press(m.mail_note_edit());
    fireEvent.change(field(), { target: { value: "Kulanz bis Montag, mit Petra besprochen" } });
    first.unmount();
    const again = render(<MailNotes accountId="info" email={noted} />);
    expect(field().value).toBe("Kulanz bis Montag, mit Petra besprochen");
    // „Abbrechen“ wirft sie weg.
    press(m.common_cancel());
    again.unmount();
    render(<MailNotes accountId="info" email={noted} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Kulanz bis Freitag")).toBeTruthy();
  });
});
