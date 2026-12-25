import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAssignedMails } from "./assigned";

const state = vi.hoisted(() => ({
  accounts: [] as unknown[],
  results: {} as Record<string, unknown>,
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueries: ({ queries }: { queries: { queryKey: string[] }[] }) =>
    queries.map(({ queryKey }) => state.results[queryKey[0]!]),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/directory/queries", () => ({ useMe: () => "me" }));
vi.mock("@/mail-core/accounts", () => ({
  useMailAccounts: () => state.accounts,
  useAllMailboxes: () => ({
    own: [{ id: "i", role: "inbox" }],
    info: [
      { id: "i", role: "inbox" },
      { id: "kunden", role: null },
    ],
    rechnung: [{ id: "i", role: "inbox" }],
  }),
}));

const OWN = { id: "own", name: "jonas@weber.test", isPersonal: true };
const mail = (id: string, receivedAt: string, mailboxId = "i") => ({
  id,
  receivedAt,
  mailboxIds: { [mailboxId]: true },
});
const answer = (total: number, ...emails: object[]) => ({
  isPending: false,
  data: { emails, total },
});
const assigned = () => renderHook(() => useAssignedMails(true)).result.current;

beforeEach(() => {
  state.accounts = [
    OWN,
    { id: "info", name: "info@weber.test", isPersonal: false },
    { id: "rechnung", name: "rechnung@weber.test", isPersonal: false },
  ];
  state.results = {
    info: answer(
      7,
      mail("a", "2026-12-15T10:00:00Z"),
      mail("b", "2026-12-15T08:00:00Z", "kunden"),
      mail("c", "2026-12-15T06:00:00Z"),
    ),
    rechnung: answer(
      3,
      mail("d", "2026-12-15T09:00:00Z"),
      mail("e", "2026-12-15T07:00:00Z"),
      mail("f", "2026-12-15T05:00:00Z"),
    ),
  };
});

describe("useAssignedMails", () => {
  it("mischt die gemeinsamen Postfächer, die neueste zuerst, fünf Zeilen und alle gezählt", () => {
    const { mails, total, exists } = assigned();
    expect(mails.map(({ email }) => email.id)).toEqual(["a", "d", "b", "e", "c"]);
    expect(total).toBe(10);
    expect(exists).toBe(true);
  });

  it("führt in den Ordner, in dem die Mail liegt", () => {
    expect(assigned().mails.map(({ folder }) => folder)).toEqual([
      "inbox",
      "inbox",
      "kunden",
      "inbox",
      "inbox",
    ]);
  });

  it("gibt es ohne gemeinsames Postfach nicht", () => {
    state.accounts = [OWN];
    expect(assigned()).toMatchObject({ exists: false, mails: [], total: 0 });
  });
});
