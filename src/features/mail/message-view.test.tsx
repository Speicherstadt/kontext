import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { readingOffline } from "@/lib/reading-offline";
import { MessageView } from "./message-view";

// Only MailContent is real: it decides from the outer mail whether it came from outside, and the
// encrypted views get that decision (#456).
const stub = vi.hoisted(() => {
  const origin = (fromOutside: boolean) => (fromOutside ? "von außen" : "von innen");
  return {
    email: null as unknown,
    fetching: false,
    setSeen: vi.fn(async (_ids: string[], _seen: boolean) => undefined),
    layout: "single" as "single" | "cards",
    // Eigene Adressen und die fürs Abzeichen (mit weiteren Postfächern), je Test gesetzt.
    own: [] as string[],
    badge: [] as string[],
    close: vi.fn(),
    leaveMissing: vi.fn(),
    none: () => null,
    children: ({ children }: { children?: ReactNode }) => children ?? null,
    origin,
  };
});

vi.mock("@/components/restored-place", () => ({
  useRestored: () => false,
  useLeaveMissing: (missing: boolean) => stub.leaveMissing(missing),
}));
vi.mock("@tanstack/react-router", () => ({ Link: stub.children, useNavigate: () => vi.fn() }));
vi.mock("@/components/ui/avatar", () => ({ Avatar: stub.none }));
vi.mock("@/components/ui/button", () => ({ Button: stub.children }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => ({ setSeen: stub.setSeen, setCategory: vi.fn() }),
}));
vi.mock("@/mail-core/own-addresses", () => ({
  useOwnAddresses: () => ({ of: () => stub.own }),
  useBadgeAddresses: () => () => stub.badge,
}));
vi.mock("@/mail-core/first-contact", () => ({ useFirstContact: () => false }));
vi.mock("../categories/category-chips", () => ({ CategoryChips: stub.none }));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
vi.mock("../chat/discussed-notice", () => ({ DiscussedNotice: stub.none }));
vi.mock("../pgp/autocrypt", () => ({ AutocryptCollector: stub.none }));
vi.mock("../pgp/pgp-mail", () => ({
  EncryptedMail: ({ fromOutside }: { fromOutside: boolean }) => (
    <p>PGP {stub.origin(fromOutside)}</p>
  ),
  SignedNote: stub.none,
}));
vi.mock("../smime/smime-mail", () => ({
  SmimeMail: ({ fromOutside }: { fromOutside: boolean }) => (
    <p>S/MIME {stub.origin(fromOutside)}</p>
  ),
  SmimeSignedNote: stub.none,
}));
vi.mock("./sender-picture", () => ({ useSenderPicture: () => ({}) }));
vi.mock("../snooze/queries", () => ({ RESURFACED: "$resurfaced" }));
vi.mock("../snooze/snooze-notice", () => ({ SnoozeNotice: stub.none }));
vi.mock("../tasks/queries", () => ({
  useTasks: () => ({ tasks: [] }),
  useStatusLabel: () => () => "",
}));
vi.mock("./assignment", () => ({ AssignmentChip: stub.none }));
vi.mock("./attachments", () => ({ Attachments: stub.none }));
vi.mock("./conversation", () => ({
  EarlierMails: stub.none,
  LaterMails: stub.none,
  useThread: () => undefined,
  useThreadQuery: () => ({ data: undefined, isFetching: false }),
}));
vi.mock("@/mail-core/conversation-settings", () => ({
  useConversationLayout: () => stub.layout,
  useConversationOrder: () => "newest",
}));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn() }));
vi.mock("./message-toolbar-actions", () => ({ useCloseMail: () => vi.fn() }));
vi.mock("./delivery-reports", () => ({
  DeliveryReportCard: stub.none,
  DeliveryReportsReceived: stub.none,
}));
vi.mock("./external-mark", () => ({ ExternalMark: stub.none }));
vi.mock("./invitation-bar", () => ({ InvitationBar: stub.none }));
vi.mock("./mail-body", () => ({ MailBody: stub.none }));
vi.mock("./notes", () => ({ MailNotes: stub.none }));
vi.mock("./overdue", () => ({ OverdueNote: stub.none }));
vi.mock("./message-details", () => ({ MessageDetails: stub.none, SenderWarnings: stub.none }));
vi.mock("./message-row-parts", () => ({
  AddressedBadge: ({ address }: { address: string }) => <span>Abzeichen {address}</span>,
}));
vi.mock("./message-toolbar", () => ({ Toolbar: stub.none, useCloseMail: () => stub.close }));
vi.mock("./queries", () => ({
  useEmail: () => ({ data: stub.email, isPending: false, isFetching: stub.fetching }),
  useMailAccounts: () => [],
  useMailboxes: () => ({ data: [] }),
}));
vi.mock("./receipts", () => ({ ReceiptRequest: stub.none, ReceiptsReceived: stub.none }));
vi.mock("./reply-buttons", () => ({ QuickReply: stub.none, ReplyButtons: stub.none }));
vi.mock("./scheduled-notice", () => ({ ScheduledNotice: stub.none }));
vi.mock("./sender-panel", () => ({ SenderPanel: stub.none }));
vi.mock("./spam-ai-note", () => ({ SpamAiNote: stub.none }));
vi.mock("./transport-note", () => ({ TransportNote: stub.none }));
vi.mock("./unsubscribe", () => ({ UnsubscribeButton: stub.none }));

const RESULTS = ["mx.weber-haustechnik.test; spf=pass smtp.mailfrom=lieferant.example"];
const PGP = 'multipart/encrypted; protocol="application/pgp-encrypted"; boundary="=_b"';
const SMIME = 'application/pkcs7-mime; smime-type="enveloped-data"; name="smime.p7m"';

const show = (
  contentType: string,
  authenticationResults: string[] | null,
  to = "sandra@weber-haustechnik.test",
) => {
  stub.email = {
    id: "m1",
    threadId: "t1",
    blobId: "b1",
    subject: "Rechnung",
    from: [{ name: "Buchhaltung", email: "buchhaltung@lieferant.example" }],
    to: [{ name: "Sandra", email: to }],
    cc: null,
    receivedAt: "2026-12-01T09:00:00Z",
    keywords: { $seen: true },
    mailboxIds: { inbox: true },
    contentType,
    bodyStructure: null,
    authenticationResults,
    attachments: [],
    htmlBody: [],
    textBody: [],
    bodyValues: {},
    headers: [],
  };
  render(
    <MessageView
      accountId="acc"
      mailbox={{ id: "inbox", role: "inbox" } as Mailbox}
      emailId="m1"
    />,
  );
};

describe.each(["single", "cards"] as const)(
  "MessageView (%s): Herkunft für die Anhänge verschlüsselter Mails (#456)",
  (layout) => {
    beforeEach(() => {
      stub.layout = layout;
    });
    afterEach(cleanup);

    it("gibt einer PGP-verschlüsselten Mail von außen „von außen“ mit", () => {
      show(PGP, RESULTS);
      expect(screen.getByText("PGP von außen")).toBeTruthy();
    });

    it("gibt einer S/MIME-verschlüsselten Mail von außen „von außen“ mit", () => {
      show(SMIME, RESULTS);
      expect(screen.getByText("S/MIME von außen")).toBeTruthy();
    });

    it("gibt verschlüsselten Mails von Kollegen (ohne Authentication-Results) „von innen“ mit", () => {
      show(PGP, null);
      expect(screen.getByText("PGP von innen")).toBeTruthy();
      cleanup();
      show(SMIME, null);
      expect(screen.getByText("S/MIME von innen")).toBeTruthy();
    });
  },
);

describe.each(["single", "cards"] as const)(
  "MessageView (%s): Abzeichen der Adresse eines weiteren Postfachs (#570)",
  (layout) => {
    beforeEach(() => {
      stub.layout = layout;
      stub.own = ["sandra@weber-haustechnik.test"];
      stub.badge = ["sandra@weber-haustechnik.test", "sandra.weber@freemail.test"];
    });
    afterEach(() => {
      cleanup();
      stub.own = [];
      stub.badge = [];
    });

    it("zeigt die Adresse, an die eine abgeholte Mail ging", () => {
      show("text/plain", null, "sandra.weber@freemail.test");
      expect(screen.getByText("Abzeichen sandra.weber@freemail.test")).toBeTruthy();
    });

    it("zeigt an der Hauptadresse kein Abzeichen", () => {
      show("text/plain", null);
      expect(screen.queryByText(/^Abzeichen/)).toBeNull();
    });
  },
);

describe("Esc (#707)", () => {
  afterEach(() => {
    cleanup();
    stub.close.mockClear();
  });

  it("Esc schließt die Mail auch mit dem Fokus auf dem Kästchen, das eben noch gewählt war", () => {
    show("text/plain", null);
    const box = document.body.appendChild(document.createElement("input"));
    box.type = "checkbox";
    fireEvent.keyDown(box, { key: "Escape" });
    box.remove();
    expect(stub.close).toHaveBeenCalledOnce();
  });

  it("gehaltenes Esc schließt die Mail nicht", () => {
    show("text/plain", null);
    fireEvent.keyDown(document.body, { key: "Escape", repeat: true });
    expect(stub.close).not.toHaveBeenCalled();
  });
});

describe("MessageView: eine Mail, die es nicht (mehr) gibt", () => {
  const missing = () => {
    stub.email = null;
    stub.leaveMissing.mockClear();
    render(
      <MessageView
        accountId="acc"
        mailbox={{ id: "inbox", role: "inbox" } as Mailbox}
        emailId="weg"
      />,
    );
    return stub.leaveMissing.mock.lastCall?.[0];
  };
  afterEach(() => readingOffline.set(false));

  it("gilt mit Netz als gelöscht, ohne Netz nur als nicht auf dem Gerät", () => {
    expect(missing()).toBe(true);
    cleanup();
    readingOffline.set(true);
    expect(missing()).toBe(false);
  });
});

describe("MessageView (single): gelesen nur noch im Cache", () => {
  afterEach(() => {
    cleanup();
    stub.fetching = false;
  });

  it("liest die Mail, sobald der Server sie als ungelesen nennt", () => {
    stub.layout = "single";
    stub.fetching = true;
    show("text/plain", null);
    const inbox = { id: "inbox", role: "inbox", myRights: { maySetSeen: true } };
    const view = () => (
      <MessageView accountId="acc" mailbox={inbox as unknown as Mailbox} emailId="m1" />
    );
    cleanup();
    const { rerender } = render(view());
    stub.setSeen.mockClear();
    stub.email = { ...(stub.email as object), keywords: {} };
    stub.fetching = false;
    rerender(view());
    expect(stub.setSeen.mock.calls).toEqual([[["m1"], true]]);
  });
});
