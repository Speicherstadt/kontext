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
vi.mock("./queries", () => ({ useAllMailboxes: () => ({}) }));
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
});
