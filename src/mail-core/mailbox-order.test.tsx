import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mailboxOrderOf } from "@/lib/mailbox-order";
import { useMailboxes } from "./accounts";
import { useSetMailboxOrder } from "./mailbox-order";

const PROPERTY = "privateMetadata/kontext.firsttris.github.io";
const call = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => {
  const client = { call };
  return { useClient: () => client };
});

const inbox = { id: "a", name: "Inbox", role: "inbox", parentId: null, sortOrder: 0 };
const setup = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => ({ own: useMailboxes("anna"), set: useSetMailboxOrder("anna") }), {
    wrapper,
  });
};
const writes = () => call.mock.calls.filter(([name]) => name === "Mailbox/set");
afterEach(() => {
  cleanup();
  call.mockReset();
});

describe("useSetMailboxOrder", () => {
  it("speichert auch, wenn die eigenen Ordner noch laden, und lässt sie fertig laden", async () => {
    let answer: (value: unknown) => void = () => {};
    call.mockImplementation((name: string) =>
      name === "Mailbox/get"
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : Promise.resolve({ updated: { a: null } }),
    );
    const { result } = setup();
    await waitFor(() => expect(call).toHaveBeenCalledTimes(1));
    act(() => result.current.set.mutate(["rechnung", "info"]));
    await act(async () => {
      answer({ list: [inbox] });
      await new Promise((resolve) => setTimeout(resolve, 50));
      answer({ list: [inbox] });
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect.soft(result.current.own.data, "eigene Ordner").toHaveLength(1);
    expect.soft(writes(), "Mailbox/set").toHaveLength(1);
    expect.soft(result.current.set.status).toBe("success");
  });

  it("meldet einen Fehler, wenn die eigenen Ordner nicht zu laden sind", async () => {
    call.mockRejectedValue(new Error("Server antwortet nicht"));
    const { result } = setup();
    await waitFor(() => expect(result.current.own.isError).toBe(true));
    act(() => result.current.set.mutate(["rechnung", "info"]));
    await waitFor(() => expect(result.current.set.isPending).toBe(false));
    await waitFor(() => expect(result.current.set.status).toBe("error"));
  });

  it("nimmt die Reihenfolge zurück, wenn der Server ablehnt", async () => {
    let refuse: () => void = () => {};
    call.mockImplementation((name: string) =>
      name === "Mailbox/get"
        ? Promise.resolve({ list: [inbox] })
        : new Promise((resolve) => {
            refuse = () => resolve({ notUpdated: { a: { type: "overQuota" } } });
          }),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.own.isSuccess).toBe(true));
    act(() => result.current.set.mutate(["rechnung", "info"]));
    await waitFor(() =>
      expect(mailboxOrderOf(result.current.own.data!)).toEqual(["rechnung", "info"]),
    );
    act(() => refuse());
    await waitFor(() => expect(result.current.set.isError).toBe(true));
    await waitFor(() => expect(mailboxOrderOf(result.current.own.data!)).toEqual([]));
    expect(call.mock.calls[0]![1].properties).toContain(PROPERTY);
    expect(writes()[0]![1]).toEqual({
      accountId: "anna",
      update: { a: { [PROPERTY]: { mailboxOrder: ["rechnung", "info"] } } },
    });
  });
});
