import { describe, expect, it } from "vitest";
import {
  earlierMailsFilter,
  type FirstContactMail,
  firstContactAsks,
  firstContactSender,
} from "./first-contact";

const FROM_OUTSIDE = [
  "mx.weber-haustechnik.test; dkim=pass header.d=kunde.example; spf=pass smtp.mailfrom=neu@kunde.example; dmarc=pass header.from=kunde.example",
];

const mail = (overrides: Partial<FirstContactMail> = {}): FirstContactMail => ({
  accountId: "a",
  id: "m1",
  receivedAt: "2026-12-01T10:00:00Z",
  from: [{ name: "Neue Kundin", email: "Neu@Kunde.example" }],
  authenticationResults: FROM_OUTSIDE,
  ...overrides,
});

const nobodyKnown = () => false;

describe("firstContactSender", () => {
  it("asks about a sender from outside whom nobody knows, in lower case", () => {
    expect(firstContactSender(mail(), nobodyKnown)).toBe("neu@kunde.example");
  });

  it("never asks about a mail without Authentication-Results (from a colleague, imported)", () => {
    expect(firstContactSender(mail({ authenticationResults: null }), nobodyKnown)).toBeUndefined();
    expect(firstContactSender(mail({ authenticationResults: [] }), nobodyKnown)).toBeUndefined();
  });

  it("never asks about a colleague, an own address or a contact", () => {
    const known = (address: string) => address === "neu@kunde.example";
    expect(firstContactSender(mail(), known)).toBeUndefined();
  });

  it("does not ask without a usable address", () => {
    expect(firstContactSender(mail({ from: null }), nobodyKnown)).toBeUndefined();
    expect(firstContactSender(mail({ from: [{ name: "x", email: "" }] }), nobodyKnown)).toBe(
      undefined,
    );
    // A quote would end the exact match of the query (lib/first-contact.ts `earlierMailsFilter`).
    expect(
      firstContactSender(
        mail({ from: [{ name: null, email: '"a b"@kunde.example' }] }),
        nobodyKnown,
      ),
    ).toBeUndefined();
  });
});

describe("firstContactAsks", () => {
  it("asks once per account and sender, about the sender's oldest mail", () => {
    const asks = firstContactAsks(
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
