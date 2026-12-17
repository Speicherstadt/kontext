import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary, Mailbox } from "@/jmap/types";

const stub = vi.hoisted(() => ({
  none: () => null,
  setSeen: vi.fn(async (_ids: string[], _seen: boolean) => undefined),
  thread: [] as unknown[],
}));

vi.mock("@/components/ui/avatar", () => ({ Avatar: stub.none }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => ({ setSeen: stub.setSeen, setCategory: vi.fn() }),
}));
vi.mock("@/mail-core/conversation-settings", () => ({
  useConversationLayout: () => "cards",
  useConversationOrder: () => "newest",
}));
vi.mock("./card-actions", () => ({ CardActions: stub.none }));
vi.mock("./conversation", () => ({ useThread: () => stub.thread }));
vi.mock("./mail-parts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./mail-parts")>()),
  listedAttachments: () => [],
  MailContent: stub.none,
  MailMeta: stub.none,
  MailNotices: stub.none,
  SenderLine: stub.none,
  SharedMailboxNote: stub.none,
}));
vi.mock("./message-details", () => ({ MessageDetails: stub.none }));
vi.mock("./queries", () => ({
  useEmail: (_: string, id: string) => ({
    data: stub.thread.find((mail) => (mail as EmailSummary).id === id),
  }),
  useMailboxes: () => ({
    data: [
      { id: "inbox", role: "inbox", myRights: { maySetSeen: true } },
      { id: "sent", role: "sent", myRights: { maySetSeen: true } },
    ],
  }),
}));
vi.mock("./reply-buttons", () => ({ QuickReply: stub.none, ReplyButtons: stub.none }));

import { ConversationView } from "./conversation-view";

afterEach(() => {
  cleanup();
  stub.setSeen.mockClear();
});

const mail = (
  id: string,
  day: number,
  mailboxIds: Record<string, boolean>,
  extra: Partial<EmailSummary> & Record<string, unknown> = {},
) =>
  ({
    id,
    threadId: "t1",
    receivedAt: `2026-12-0${day}T09:00:00Z`,
    mailboxIds,
    keywords: { $seen: true },
    from: [{ name: "Tom Berger", email: "tom@kunde.test" }],
    subject: "Angebot",
    preview: "",
    messageId: [`${id}@test`],
    ...extra,
  }) as unknown as EmailSummary;

describe("ConversationView: zwei Kopien derselben Mail", () => {
  it("markiert auch die ungelesene Kopie im Posteingang gelesen, wenn die Karte die aus „Gesendet“ zeigt", () => {
    // Jonas schreibt an eine Liste, in der er selbst steht: seine Mail b liegt in „Gesendet“ (b1)
    // und kommt ungelesen in den Posteingang zurück (b2), mit derselben Message-ID. Tom antwortet (c).
    // Wer die Unterhaltung als Karten liest, hat alle Mails darin gelesen; b2 bliebe sonst fett in
    // der Liste und zählte ungelesen, obwohl ihr Text offen auf der Karte steht.
    const b = { messageId: ["b@test"], inReplyTo: ["a@test"] };
    stub.thread = [
      mail("a", 3, { inbox: true }),
      mail("b1", 4, { sent: true }, b),
      mail("b2", 4, { inbox: true }, { ...b, keywords: {}, receivedAt: "2026-12-04T09:00:02Z" }),
      mail("c", 5, { inbox: true }, { inReplyTo: ["b@test"] }),
    ];
    render(
      <ConversationView
        accountId="a"
        mailbox={
          { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox
        }
        email={stub.thread[3] as never}
      />,
    );
    const marked = stub.setSeen.mock.calls.flatMap(([ids]) => ids);
    expect(marked).toContain("b2");
  });
});
