import { describe, expect, it, vi } from "vitest";
import { followUpRefused, type SendInput, sendWith } from "./composer-send";

const at = (iso: string) => new Date(iso);

describe("followUpRefused", () => {
  it("ohne Erinnerung gibt es nichts abzulehnen", () => {
    expect(followUpRefused(null, { externalId: "gmx", groupViaOwn: true })).toBeNull();
  });

  it("über ein weiteres Postfach und mit Gruppen-Adresse über das eigene Konto nicht", () => {
    const followUp = at("2026-12-22T08:00:00Z");
    expect(followUpRefused(followUp, { externalId: "gmx" })).toContain("weiteres Postfach");
    expect(followUpRefused(followUp, { externalId: null, groupViaOwn: true })).toContain(
      "geteilten Postfachs",
    );
  });

  it("nicht vor dem geplanten Senden, danach schon", () => {
    const later = at("2026-12-21T08:00:00Z");
    expect(followUpRefused(at("2026-12-21T07:00:00Z"), { externalId: null, later })).toContain(
      "vor",
    );
    expect(followUpRefused(at("2026-12-22T08:00:00Z"), { externalId: null, later })).toBeNull();
    expect(followUpRefused(at("2026-12-22T08:00:00Z"), { externalId: null })).toBeNull();
  });
});

/** Das Formular mit „Vertraulich senden“ an die eigene Adresse; `send` ist der Sendeweg dahinter. */
const confidential = (send: () => Promise<unknown>) => {
  const to = [{ name: null, email: "jonas@w.test" }];
  const state = {
    to,
    cc: [],
    bcc: [],
    subject: "Notiz",
    attachments: [],
    signature: { current: "" },
    encrypt: true,
    saving: { current: null },
    savedDraft: { current: null },
    setSending: vi.fn(),
  };
  const input = {
    state,
    toast: { show: vi.fn() },
    queryClient: { invalidateQueries: vi.fn() },
    html: () => "<p>Merken</p>",
    outgoing: () => ({
      accountId: "a",
      to,
      cc: [],
      bcc: [],
      html: "<p>Merken</p>",
      text: "Merken",
    }),
    legalFooter: "",
    identity: { id: "i1", email: "jonas@w.test" },
    identities: [],
    drafts: { id: "drafts" },
    sent: { id: "sent" },
    accountId: "a",
    sendAccountId: "a",
    mode: "new",
    copyTo: null,
    pgp: { send, viaLink: [] },
    external: { outside: () => [], ask: vi.fn() },
    askEmpty: async () => true,
    undoSeconds: 10,
    takeBack: vi.fn(),
    markSaved: vi.fn(),
    leave: vi.fn(),
  };
  return { input, run: sendWith(input as unknown as SendInput) };
};

describe("sendWith: vertraulich", () => {
  it("geht an niemanden etwas hinaus, bleibt das Formular mit dem Fehler offen", async () => {
    const { input, run } = confidential(() => Promise.reject(new Error("an niemanden")));

    await run(undefined, true);

    expect(input.toast.show.mock.calls).toEqual([
      [expect.stringContaining("an niemanden"), "error"],
    ]);
    expect(input.markSaved).not.toHaveBeenCalled();
    expect(input.leave).not.toHaveBeenCalled();
  });

  it("meldet die Mail an die eigene Adresse als gesendet, mit Rückgängig", async () => {
    const held = { emailId: "mail", submissionId: "abgabe" };
    const { input, run } = confidential(async () => held);

    await run(undefined, true);

    expect(input.toast.show).toHaveBeenCalledWith(
      "Mail gesendet",
      "info",
      expect.objectContaining({ undo: expect.any(Function), duration: 10_000 }),
    );
    expect(input.leave).toHaveBeenCalled();
  });
});
