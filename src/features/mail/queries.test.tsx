import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { mailboxesKey } from "@/mail-core/accounts";
import { useCreateMailbox, useUpdateFolders } from "./queries";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/auth/auth", () => ({ useClient: () => ({ call }) }));

afterEach(() => {
  cleanup();
  call.mockReset();
});

const folder = (id: string, sortOrder: number, parentId: string | null = null): Mailbox => ({
  id,
  name: id,
  role: null,
  parentId,
  sortOrder,
  totalEmails: 0,
  unreadEmails: 0,
});

const setup = (mailboxes: Mailbox[]) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(mailboxesKey("acc"), mailboxes);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
};

it("legt einen neuen Ordner ans Ende der von Hand sortierten Ebene", async () => {
  call.mockResolvedValue({ created: { m: { id: "neu" } } });
  const { wrapper } = setup([folder("Weber", 1), folder("Keller", 2), folder("Bad", 7, "Keller")]);
  const { result } = renderHook(() => useCreateMailbox("acc"), { wrapper });
  await act(() => result.current.mutateAsync({ name: "Angebote", parentId: null }));
  expect(call).toHaveBeenCalledWith("Mailbox/set", {
    accountId: "acc",
    create: { m: { name: "Angebote", parentId: null, sortOrder: 3 } },
  });
});

it("zeigt zwei schnelle Schritte sofort und lädt erst nach dem letzten neu", async () => {
  const answers: ((result: unknown) => void)[] = [];
  call.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  const { queryClient, wrapper } = setup([folder("a", 1), folder("b", 2), folder("c", 3)]);
  const reload = vi.spyOn(queryClient, "invalidateQueries");
  const orders = () =>
    queryClient.getQueryData<Mailbox[]>(mailboxesKey("acc"))?.map((box) => box.sortOrder);
  const { result } = renderHook(() => useUpdateFolders("acc"), { wrapper });

  act(() => result.current.mutate({ a: { sortOrder: 2 }, b: { sortOrder: 1 } }));
  await waitFor(() => expect(orders()).toEqual([2, 1, 3]));
  act(() => result.current.mutate({ a: { sortOrder: 3 }, c: { sortOrder: 2 } }));
  await waitFor(() => expect(orders()).toEqual([3, 1, 2]));
  // Der zweite Schritt wartet auf den ersten.
  expect(call).toHaveBeenCalledTimes(1);

  await act(async () => answers[0]!({ updated: { a: null, b: null } }));
  await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
  expect(reload).not.toHaveBeenCalled();

  await act(async () => answers[1]!({ updated: { a: null, c: null } }));
  await waitFor(() =>
    expect(reload).toHaveBeenCalledExactlyOnceWith({ queryKey: mailboxesKey("acc") }),
  );
});
