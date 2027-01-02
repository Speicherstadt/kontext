import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary, Mailbox } from "@/jmap/types";

vi.mock("@/components/ui/avatar", () => ({ Avatar: () => null }));
vi.mock("./card-actions", () => ({ CardActions: () => null }));
vi.mock("./mail-parts", () => ({
  listedAttachments: () => [],
  MailContent: () => null,
  MailNotices: () => null,
  SenderLine: () => null,
  useMarkRead: () => undefined,
}));
vi.mock("./message-details", () => ({ MessageDetails: () => null }));
vi.mock("./queries", () => ({
  useEmail: () => ({ data: undefined }),
  useMailboxes: () => ({ data: [] }),
}));

import { MailCard } from "./mail-card";

afterEach(cleanup);

// Stalwart verschlüsselt auf Wunsch alles, was ankommt (Encryption at rest); die Vorschau ist dann
// Chiffretext. Liste und die bisherigen Zeilen der Unterhaltung (conversation.tsx, Line) zeigen
// dafür das Schloss und „Verschlüsselt“, nie den Chiffretext.
const encrypted = {
  id: "m1",
  threadId: "t1",
  receivedAt: "2026-12-04T09:00:00Z",
  mailboxIds: { inbox: true },
  keywords: { $seen: true },
  from: [{ name: "Tom Berger", email: "tom@kunde.test" }],
  subject: "Angebot",
  preview: "-----BEGIN PGP MESSAGE----- wcFMA0xyz0123456789abcdef",
  "header:Content-Type": 'multipart/encrypted; protocol="application/pgp-encrypted"',
} as unknown as EmailSummary;

describe("MailCard zugeklappt", () => {
  it("zeigt bei einer verschlüsselten Mail nicht den Chiffretext als Vorschau", () => {
    render(
      <MailCard
        accountId="a"
        mailbox={{ id: "inbox", role: "inbox" } as Mailbox}
        card={{
          mail: encrypted,
          latestReceived: false,
          latestSent: false,
          answers: null,
          copies: [],
        }}
        open={false}
        byHand={false}
        selected={false}
        onToggle={() => undefined}
        onJump={() => undefined}
      />,
    );
    expect(screen.queryByText(/BEGIN PGP MESSAGE/)).toBeNull();
  });
});
