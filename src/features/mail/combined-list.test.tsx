import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { CombinedList } from "./combined-list";
import { combinedFolder, type CombinedSource } from "./combined-folders";
import type { Row } from "./list-frame";

const held = vi.hoisted(() => vi.fn());
const decorators = vi.hoisted(() => ({ last: undefined as ((row: Row) => Row) | undefined }));
vi.mock("./queries", () => ({ useHeldMailsOf: held }));
vi.mock("../snooze/queries", () => ({
  RESURFACED: "x",
  useSnoozesOf: () => new Map<string, string>(),
}));
vi.mock("@/mail-core/own-addresses", () => ({ useOwnAddresses: () => ({ label: () => "" }) }));
vi.mock("./fetch-now-button", () => ({ FetchNowButton: () => null }));
vi.mock("./merged-list", () => ({
  MergedList: (props: { decorate: (row: Row) => Row }) => {
    decorators.last = props.decorate;
    return null;
  },
}));

afterEach(() => {
  cleanup();
  held.mockReset();
});

const account = (id: string): MailAccount => ({
  id,
  name: id,
  isPersonal: id === "jonas",
  isReadOnly: false,
  kind: "own",
});
const row = (accountId: string, id: string): Row => ({
  account: account(accountId),
  email: { id, mailboxIds: {} } as unknown as EmailSummary,
});
const sources = (id: string): CombinedSource[] => [
  { account: account("info"), filter: { mailboxId: "i" } },
  { account: account("jonas"), filter: { mailboxId: "j" } },
];
const show = (id: string) => {
  render(
    <CombinedList
      folder={combinedFolder(id)}
      sources={sources(id)}
      mailboxes={{}}
      search={{} as never}
    />,
  );
  return decorators.last!;
};

it("Alle Gesendet nennt die Zeit nur an der gehaltenen Mail des richtigen Kontos", () => {
  held.mockReturnValue(new Map([["info/m1", "2030-01-01T09:00:00Z"]]));
  const decorate = show("sent");
  expect(held).toHaveBeenCalledWith(["info", "jonas"]);
  expect(decorate(row("info", "m1")).sendAt).toBe("2030-01-01T09:00:00Z");
  expect(decorate(row("jonas", "m1")).sendAt).toBeUndefined();
  expect(decorate(row("info", "m2")).sendAt).toBeUndefined();
});

it("ohne gehaltene Mails trägt keine Zeile einen Hinweis", () => {
  held.mockReturnValue(new Map());
  const decorate = show("sent");
  expect("sendAt" in decorate(row("info", "m1"))).toBe(false);
});

it("die anderen Sammelordner fragen keine gehaltenen Mails ab", () => {
  held.mockReturnValue(new Map([["info/m1", "2030-01-01T09:00:00Z"]]));
  for (const id of ["inbox", "assigned", "flagged", "snoozed"]) {
    const decorate = show(id);
    expect(held).toHaveBeenLastCalledWith([]);
    expect(decorate(row("info", "m1")).sendAt).toBeUndefined();
  }
});
