import { describe, expect, it } from "vitest";
import {
  earlierMailsFilter,
  hadSpamBefore,
  type SenderMail,
  senderAsks,
  spamSince,
  unknownSender,
} from "./sender-history";

const FROM_OUTSIDE = [
  "mx.weber-haustechnik.test; dkim=pass header.d=kunde.example; spf=pass smtp.mailfrom=neu@kunde.example; dmarc=pass header.from=kunde.example",
];

const mail = (overrides: Partial<SenderMail> = {}): SenderMail => ({
  accountId: "a",
  id: "m1",
  receivedAt: "2026-12-01T10:00:00Z",
  from: [{ name: "Neue Kundin", email: "Neu@Kunde.example" }],
  authenticationResults: FROM_OUTSIDE,
  mailboxIds: { inbox: true },
  ...overrides,
});

const nobodyKnown = () => false;

describe("unknownSender", () => {
  it("asks about a sender from outside whom nobody knows, in lower case", () => {
    expect(unknownSender(mail(), nobodyKnown)).toBe("neu@kunde.example");
  });

  it("never asks about a mail without Authentication-Results (from a colleague, imported)", () => {
    expect(unknownSender(mail({ authenticationResults: null }), nobodyKnown)).toBeUndefined();
    expect(unknownSender(mail({ authenticationResults: [] }), nobodyKnown)).toBeUndefined();
  });

  it("never asks about a colleague, an own address or a contact", () => {
    const known = (address: string) => address === "neu@kunde.example";
    expect(unknownSender(mail(), known)).toBeUndefined();
  });

  it("does not ask without a usable address", () => {
    expect(unknownSender(mail({ from: null }), nobodyKnown)).toBeUndefined();
    expect(unknownSender(mail({ from: [{ name: "x", email: "" }] }), nobodyKnown)).toBe(undefined);
    // A quote would end the exact match of the query (lib/sender-history.ts `earlierMailsFilter`).
    expect(
      unknownSender(mail({ from: [{ name: null, email: '"a b"@kunde.example' }] }), nobodyKnown),
    ).toBeUndefined();
  });
});

describe("senderAsks", () => {
  it("asks once per account and sender, about the sender's oldest mail", () => {
    const asks = senderAsks(
      [
        mail({ id: "new", receivedAt: "2026-12-03T10:00:00Z" }),
        mail({ id: "old", receivedAt: "2026-12-01T10:00:00Z" }),
        mail({ id: "mid", receivedAt: "2026-12-02T10:00:00Z" }),
        mail({ id: "shared", accountId: "info", receivedAt: "2026-12-02T10:00:00Z" }),
        mail({ id: "inside", authenticationResults: null }),
      ],
      nobodyKnown,
    );
    expect(asks).toEqual([
      {
        accountId: "a",
        emailId: "old",
        address: "neu@kunde.example",
        before: "2026-12-01T10:00:00Z",
      },
      {
        accountId: "info",
        emailId: "shared",
        address: "neu@kunde.example",
        before: "2026-12-02T10:00:00Z",
      },
    ]);
  });
});

describe("earlierMailsFilter", () => {
  it("finds mails from or to the address received before the mail, matching it exactly", () => {
    expect(earlierMailsFilter("neu@kunde.example", "2026-12-01T10:00:00Z")).toEqual({
      operator: "AND",
      conditions: [
        { before: "2026-12-01T10:00:00Z" },
        {
          operator: "OR",
          conditions: [
            { from: '"neu@kunde.example"' },
            { to: '"neu@kunde.example"' },
            { cc: '"neu@kunde.example"' },
            { bcc: '"neu@kunde.example"' },
          ],
        },
      ],
    });
  });

  it("leaves out mails that lie only in spam", () => {
    const filter = earlierMailsFilter("neu@kunde.example", "2026-12-01T10:00:00Z", "junk");
    expect(filter.conditions).toContainEqual({ inMailboxOtherThan: ["junk"] });
  });
});

describe("Frühere Mails im Spam", () => {
  const spam = (email: string, receivedAt: string) => ({
    from: [{ name: null, email }],
    receivedAt,
  });

  it("nimmt die älteste genau dieser Adresse, nicht die einer längeren", () => {
    const found = [
      spam("max.neu@kunde.example", "2026-11-01T10:00:00Z"),
      spam("Neu@Kunde.example", "2026-11-20T10:00:00Z"),
      spam("neu@kunde.example", "2026-11-10T10:00:00Z"),
    ];
    expect(spamSince(found, "neu@kunde.example")).toBe("2026-11-10T10:00:00Z");
    expect(spamSince(found, "niemand@kunde.example")).toBeNull();
  });

  it("gilt nur für eine spätere Mail, die nicht selbst im Spam liegt", () => {
    const since = "2026-11-30T10:00:00Z";
    expect(hadSpamBefore(mail(), { junkId: "junk", since })).toBe(true);
    expect(hadSpamBefore(mail({ receivedAt: since }), { junkId: "junk", since })).toBe(false);
    expect(hadSpamBefore(mail({ mailboxIds: { junk: true } }), { junkId: "junk", since })).toBe(
      false,
    );
    expect(hadSpamBefore(mail(), { junkId: "junk", since: null })).toBe(false);
  });
});
