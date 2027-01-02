import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { handleRequest } from "@/demo/jmap";
import { createStore } from "@/demo/store";
import { useSnoozeActions } from "./queries";

const store = vi.hoisted(() => ({ current: null as unknown }));
type Invocations = Parameters<typeof handleRequest>[1]["methodCalls"];
const answer = async (methodCalls: Invocations) =>
  (await handleRequest(store.current as Parameters<typeof handleRequest>[0], { methodCalls }))
    .methodResponses;
const client = {
  call: async (name: string, args: Record<string, unknown>) =>
    (await answer([[name, args, "0"]]))[0]![1],
  request: async (methodCalls: Invocations) => answer(methodCalls),
};
vi.mock("@/auth/auth", () => ({ useClient: () => client }));

afterEach(() => vi.unstubAllGlobals());

it("fragt neu nach früheren Mails im Spam, wenn eine von dort auf Wiedervorlage geht und zurück", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}));
  const seeded = { ...createStore(), user: "jonas" };
  store.current = seeded;
  const seed = [...seeded.emails.values()].find((email) => email.mailboxIds["jonas-inbox"])!;
  seeded.emails.set(seed.id, { ...seed, mailboxIds: { "jonas-junk": true as const } });
  const queryClient = new QueryClient();
  const key = ["sender-history", "jonas", "angebot@werbung.example", "2026-12-02T09:00:00Z"];
  const answered = { earlier: false, spamSince: "2026-12-01T09:00:00Z" };
  queryClient.setQueryData(key, answered);
  const { result } = renderHook(useSnoozeActions, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  const until = new Date("2027-01-10T08:00:00Z");
  const back = await act(() => result.current.snooze("jonas", [seed.id], "jonas-junk", until));
  expect(seeded.emails.get(seed.id)!.mailboxIds["jonas-junk"]).toBeUndefined();
  expect(queryClient.getQueryState(key)!.isInvalidated).toBe(true);

  queryClient.setQueryData(key, { ...answered, spamSince: null });
  await act(() => back());
  expect(seeded.emails.get(seed.id)!.mailboxIds["jonas-junk"]).toBe(true);
  expect(queryClient.getQueryState(key)!.isInvalidated).toBe(true);
});
