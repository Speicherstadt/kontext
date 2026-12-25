import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { MailAccount } from "@/lib/mail-accounts";
import { mailKey } from "@/lib/mail-id";
import { type CombinedSource, combinedFolder } from "./combined-folders";
import { CombinedList } from "./combined-list";
import type { Row } from "./list-frame";

const held = vi.hoisted(() => vi.fn());
const sendTimes = vi.hoisted(() => vi.fn((_ids: string[]) => new Map<string, string>()));
vi.mock("../scheduled/queries", () => ({ useSendTimes: sendTimes }));
const decorators = vi.hoisted(() => ({
  last: undefined as ((row: Row) => Row) | undefined,
  arrange: undefined as ((rows: Row[]) => Row[]) | undefined,
}));
vi.mock("./queries", () => ({ useHeldMailsOf: held }));
const snoozes = vi.hoisted(() => vi.fn((_ids: string[]) => new Map<string, string>()));
vi.mock("../snooze/queries", () => ({ RESURFACED: "x", useSnoozesOf: snoozes }));
vi.mock("@/mail-core/own-addresses", () => ({ useOwnAddresses: () => ({ label: () => "" }) }));
vi.mock("./fetch-now-button", () => ({ FetchNowButton: () => null }));
vi.mock("./merged-list", () => ({
  MergedList: (props: { decorate: (row: Row) => Row; arrange?: (rows: Row[]) => Row[] }) => {
    decorators.last = props.decorate;
    decorators.arrange = props.arrange;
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
  account: { id: accountId, label: accountId },
  email: { id, mailboxIds: {} } as unknown as EmailSummary,
});
const sources = (): CombinedSource[] => [
  { account: account("info"), filter: { mailboxId: "i" } },
  { account: account("jonas"), filter: { mailboxId: "j" } },
];
const show = (id: string) => {
  render(
    <CombinedList
      folder={combinedFolder(id)}
      sources={sources()}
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

it("Alle Geplanten nennt die Zeit jeder Mail und ordnet nach ihr, die nächste zuerst", () => {
  held.mockReturnValue(new Map());
  sendTimes.mockReturnValue(
    new Map([
      ["info/m1", "2030-01-02T09:00:00Z"],
      ["jonas/m1", "2030-01-01T09:00:00Z"],
    ]),
  );
  const decorate = show("scheduled");
  expect(sendTimes).toHaveBeenLastCalledWith(["info", "jonas"]);
  const rows = decorators.arrange!([row("info", "m1"), row("jonas", "m1")].map(decorate));
  expect(rows.map(({ account: a, sendAt }) => [a!.id, sendAt])).toEqual([
    ["jonas", "2030-01-01T09:00:00Z"],
    ["info", "2030-01-02T09:00:00Z"],
  ]);
  sendTimes.mockReturnValue(new Map());
});

it("ohne gehaltene Mails trägt keine Zeile einen Hinweis", () => {
  held.mockReturnValue(new Map());
  const decorate = show("sent");
  expect("sendAt" in decorate(row("info", "m1"))).toBe(false);
});

it("die anderen Sammelordner fragen keine gehaltenen Mails ab", () => {
  // Wie der echte Haken: ohne Konten gibt es nichts.
  held.mockImplementation((ids: string[]) =>
    ids.length ? new Map([["info/m1", "2030-01-01T09:00:00Z"]]) : new Map(),
  );
  for (const id of ["inbox", "assigned", "flagged", "snoozed"]) {
    const decorate = show(id);
    expect(held).toHaveBeenLastCalledWith([]);
    expect(decorate(row("info", "m1")).sendAt).toBeUndefined();
  }
});

// Dieselbe Mail vor und nach dem Zusammenlegen ihrer Unterhaltung (Stalwart 1.3.2, #726).
it("nennt die Zeit auch nach dem Zusammenlegen der Unterhaltung, nur im richtigen Konto", () => {
  held.mockReturnValue(new Map());
  sendTimes.mockReturnValue(new Map([[mailKey("info", "caaaaaar"), "2030-01-01T09:00:00Z"]]));
  const decorate = show("scheduled");
  expect(decorate(row("info", "buaaaaar")).sendAt).toBe("2030-01-01T09:00:00Z");
  expect(decorate(row("jonas", "buaaaaar")).sendAt).toBeUndefined();
  sendTimes.mockReturnValue(new Map());
});

it("„Alle Gesendet“ erkennt die gehaltene Mail nach dem Zusammenlegen wieder", () => {
  held.mockReturnValue(new Map([[mailKey("info", "caaaaaar"), "2030-01-01T09:00:00Z"]]));
  const decorate = show("sent");
  expect(decorate(row("info", "buaaaaar")).sendAt).toBe("2030-01-01T09:00:00Z");
  expect(decorate(row("info", "buaaaaas")).sendAt).toBeUndefined();
});

it("„Alle Wiedervorlagen“ nennt die Zeit auch nach dem Zusammenlegen (#735)", () => {
  held.mockReturnValue(new Map());
  snoozes.mockReturnValue(new Map([[mailKey("info", "caaaaaar"), "2030-01-01T09:00:00Z"]]));
  const decorate = show("snoozed");
  expect(decorate(row("info", "buaaaaar")).snoozedUntil).toBe("2030-01-01T09:00:00Z");
  expect(decorate(row("jonas", "buaaaaar")).snoozedUntil).toBeUndefined();
  snoozes.mockReturnValue(new Map());
});
