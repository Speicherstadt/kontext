/** Sendezeiten in einem einzelnen Ordner, nachdem Stalwart die Unterhaltung zusammengelegt hat (#726). */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import type { Row } from "./list-frame";
import { MessageList } from "./message-list";

const stub = vi.hoisted(() => ({
  held: [] as { emailId: string; sendAt: string }[],
  times: new Map<string, string>(),
  rows: [] as Row[],
}));
vi.mock("./list-frame", () => ({
  ListFrame: ({ rows }: { rows: Row[] }) => {
    stub.rows = rows;
    return null;
  },
}));
vi.mock("./queries", () => ({
  // Dieselbe Mail unter ihrer neuen Kennung und eine andere aus derselben Unterhaltung.
  useEmailList: () => ({ data: { pages: [{ emails: [{ id: "buaaaaar" }, { id: "buaaaaas" }] }] } }),
  useHeldMails: () => stub.held,
  useMailAccounts: () => [],
}));
vi.mock("../scheduled/queries", () => ({ useSendTimes: () => stub.times }));
vi.mock("../snooze/queries", () => ({ RESURFACED: "x", useSnoozes: () => stub.times }));
vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "jonas" }));
vi.mock("@/mail-core/own-addresses", () => ({ useOwnAddresses: () => ({ label: () => "" }) }));
vi.mock("@/mail-core/thread-view", () => ({ useThreadView: () => false }));
vi.mock("./sort-setting", () => ({ useMailSort: () => undefined }));
vi.mock("./eml-import", () => ({ EmlImportButton: () => null, useEmlImport: () => vi.fn() }));

const [stored, submitted] = ["2030-01-01T09:00:00Z", "2030-01-01T09:00:30Z"];

beforeEach(() => {
  stub.held = [];
  stub.times = new Map();
});
afterEach(cleanup);

const timesIn = (role: "scheduled" | "sent") => {
  const mailbox = { id: role, name: role, role, unreadEmails: 0 } as unknown as Mailbox;
  render(<MessageList accountId="info" mailbox={mailbox} search={{} as never} />);
  return stub.rows.map(({ email, sendAt }) => [email.id, sendAt]);
};

it("„Geplant“ nennt die gemerkte Zeit, auch wer den Versand nicht sehen darf", () => {
  stub.times = new Map([
    ["info/r", stored],
    ["jonas/s", stored],
  ]);
  expect(timesIn("scheduled")).toEqual([
    ["buaaaaar", stored],
    ["buaaaaas", undefined],
  ]);
});

it("„Gesendet“ und „Geplant“ nennen sonst die Zeit des Versands", () => {
  stub.held = [{ emailId: "caaaaaar", sendAt: submitted }];
  for (const role of ["sent", "scheduled"] as const)
    expect(timesIn(role)).toEqual([
      ["buaaaaar", submitted],
      ["buaaaaas", undefined],
    ]);
});

it("„Wiedervorlage“ nennt die gemerkte Zeit auch nach dem Zusammenlegen (#735)", () => {
  stub.times = new Map([["info/r", stored]]);
  const mailbox = { id: "z", name: "z", role: "snoozed", unreadEmails: 0 } as unknown as Mailbox;
  render(<MessageList accountId="info" mailbox={mailbox} search={{} as never} />);
  expect(stub.rows.map(({ email, snoozedUntil }) => [email.id, snoozedUntil])).toEqual([
    ["buaaaaar", stored],
    ["buaaaaas", undefined],
  ]);
});
