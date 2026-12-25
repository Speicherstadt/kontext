import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Row } from "./list-frame";
import { useThreadInfo } from "./use-thread-info";

const { getThreads } = vi.hoisted(() => ({
  getThreads: vi.fn(async (_client: unknown, _accountId: string, _threadIds: string[]) => ({})),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/jmap/threads", () => ({ getThreads }));
vi.mock("@/mail-core/open-deadlines", () => ({ useOpenDeadlines: () => ({ info: 2 }) }));
vi.mock("./queries", () => ({
  useAllMailboxes: () => ({
    info: [
      { id: "in", role: "inbox" },
      { id: "out", role: "sent" },
    ],
  }),
}));
vi.mock("./list-frame", () => ({}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const row = (id: string, threadId: string) =>
  ({
    email: { id, threadId, keywords: {}, mailboxIds: {}, from: [] } as unknown as EmailSummary,
  }) as Row;

describe("useThreadInfo", () => {
  it("asks once per mailbox for the conversations of all its rows", async () => {
    const rows = [row("a1", "t2"), row("b1", "t9"), row("a2", "t1"), row("a3", "t2")];
    const accountOf = ({ email }: Row) => (email.id.startsWith("a") ? "jonas" : "info");
    const { result } = renderHook(() => useThreadInfo(rows, accountOf, true), { wrapper });
    await waitFor(() => expect(result.current.groups.size).toBe(4));
    expect(getThreads.mock.calls.map(([, accountId, ids]) => [accountId, ids])).toEqual([
      ["jonas", ["t1", "t2"]],
      ["info", ["t9"]],
    ]);
  });

  it.each([true, false])(
    "nennt die Frist bei Zeilen, die zu lange offen sind (gruppiert: %s)",
    async (grouped) => {
      const mail = (id: string, threadId: string, folder: string, receivedAt: string) => ({
        ...row(id, threadId).email,
        mailboxIds: { [folder]: true },
        receivedAt,
      });
      const [old, answer] = ["2026-01-05T09:00:00Z", "2026-01-06T09:00:00Z"];
      const open = mail("i1", "t1", "in", old);
      const settled = mail("i2", "t2", "in", old);
      const fresh = mail("i3", "t3", "in", new Date().toISOString());
      const own = mail("j1", "t4", "in", old);
      getThreads.mockResolvedValue({ t1: [open], t2: [settled, mail("s2", "t2", "out", answer)] });
      const rows = [open, settled, fresh, own].map((email) => ({ email }) as Row);
      const accountOf = ({ email }: Row) => (email.id.startsWith("i") ? "info" : "jonas");
      const { result } = renderHook(() => useThreadInfo(rows, accountOf, grouped), { wrapper });
      await waitFor(() => expect([...result.current.overdue]).toEqual([["info/i1", 2]]));
    },
  );

  it("zeichnet einzeln nur die Mail aus, die zu lange offen ist, nicht die beantwortete davor", async () => {
    const mail = (id: string, receivedAt: string, keywords = {}) =>
      ({ ...row(id, "t").email, mailboxIds: { in: true }, receivedAt, keywords }) as EmailSummary;
    const rows = [
      mail("i1", "2026-01-05T09:00:00Z", { $answered: true }),
      mail("i2", "2026-01-07T09:00:00Z"),
    ];
    getThreads.mockResolvedValue({ t: rows });
    const shown = rows.map((email) => ({ email }) as Row);
    const { result } = renderHook(() => useThreadInfo(shown, () => "info", false), { wrapper });
    await waitFor(() => expect(result.current.answers.size).toBe(1));
    expect([...result.current.overdue]).toEqual([["info/i2", 2]]);
  });
});
