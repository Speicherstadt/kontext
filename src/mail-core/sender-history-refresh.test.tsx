import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { handleRequest } from "@/demo/jmap";
import { createStore } from "@/demo/store";
import type { EmailSummary } from "@/jmap/types";
import { useMailActions } from "@/mail-core/actions";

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

/** Eine Mail in diesem Ordner, und was „Frühere Mails im Spam“ zu ihrem Absender schon weiß. */
const setup = (mailboxId: string) => {
  const seeded = { ...createStore(), user: "jonas" };
  store.current = seeded;
  const seed = [...seeded.emails.values()].find((email) => email.mailboxIds["jonas-inbox"])!;
  const mail = { ...seed, mailboxIds: { [mailboxId]: true as const } };
  seeded.emails.set(mail.id, mail);
  const queryClient = new QueryClient();
  const key = ["sender-history", "jonas", "angebot@werbung.example", "2026-12-02T09:00:00Z"];
  queryClient.setQueryData(key, { earlier: false, spamSince: "2026-12-01T09:00:00Z" });
  const { result } = renderHook(useMailActions, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return {
    actions: () => result.current,
    mail: mail as unknown as EmailSummary,
    asksAgain: () => queryClient.getQueryState(key)!.isInvalidated,
  };
};

describe("„Frühere Mails im Spam“ fragt neu, wenn sich der Spam-Ordner ändert", () => {
  it("durch Verschieben im selben Postfach", async () => {
    const { actions, mail, asksAgain } = setup("jonas-junk");
    const target = { accountId: "jonas", mailboxId: "jonas-inbox" };
    await act(() => actions().moveTo("jonas", [mail], "jonas-junk", target));
    expect(asksAgain()).toBe(true);
  });

  it("durch Löschen", async () => {
    const { actions, mail, asksAgain } = setup("jonas-junk");
    await act(() => actions().remove("jonas", [mail.id], "jonas-junk"));
    expect(asksAgain()).toBe(true);
  });

  it("durch Verschieben in ein anderes Postfach", async () => {
    const { actions, mail, asksAgain } = setup("jonas-junk");
    const target = { accountId: "info", mailboxId: "info-inbox" };
    await act(() => actions().moveTo("jonas", [mail], "jonas-junk", target));
    expect(asksAgain()).toBe(true);
  });

  it("nicht, wenn eine Mail nur den Posteingang verlässt", async () => {
    const { actions, mail, asksAgain } = setup("jonas-inbox");
    await act(() => actions().remove("jonas", [mail.id], "jonas-inbox"));
    expect(asksAgain()).toBe(false);
  });
});
