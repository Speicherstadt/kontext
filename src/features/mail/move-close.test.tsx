/** Verschieben in ein anderes Postfach fragt erst den Server; was man derweil öffnet, bleibt offen. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { EmailDetail, Mailbox } from "@/jmap/types";
import { useMailActions } from "./message-toolbar-actions";

type Search = { email?: string; compose?: string; source?: string };
const view = vi.hoisted(() => ({ search: { email: "m1" } as Search }));
const server = vi.hoisted(() => ({ answer: (_loss: null) => {} }));
const actions = vi.hoisted(() => ({
  lossOnMove: () =>
    new Promise<null>((resolve) => {
      server.answer = resolve;
    }),
  moveTo: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate:
    () =>
    async ({ search }: { search: (prev: Search) => Search }) => {
      view.search = search(view.search);
    },
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => actions,
  useMailActions: () => actions,
}));
const thread = vi.hoisted(() => ({ mails: undefined as object[] | undefined }));
vi.mock("@/mail-core/thread-view", () => ({ useThreadView: () => Boolean(thread.mails) }));
vi.mock("./conversation", () => ({ useThread: () => thread.mails }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => () => "" }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

it("schließt nicht die Mail, die man während der Nachfrage am Server geöffnet hat", async () => {
  view.search = { email: "m1" };
  const mailbox = { id: "info-in", role: "inbox", name: "Posteingang" } as Mailbox;
  const email = { id: "m1", threadId: "t", mailboxIds: {}, keywords: {} } as unknown as EmailDetail;
  const { result } = renderHook(() => useMailActions("info", mailbox, email), { wrapper });
  result.current.moveTo({ accountId: "jonas", mailbox: { id: "in" }, label: "Posteingang" });
  // Die Antwort des Servers steht noch aus; die Person öffnet die nächste Mail und antwortet darauf.
  view.search = { email: "m2", source: "m2", compose: "reply" };
  server.answer(null);
  await waitFor(() => expect(actions.moveTo).toHaveBeenCalled());
  expect(view.search).toEqual({ email: "m2", source: "m2", compose: "reply" });
});

it("schließt die Unterhaltung auch, wenn darin die eigene Antwort offen ist", async () => {
  actions.moveTo.mockClear();
  thread.mails = [
    { id: "m1", threadId: "t", mailboxIds: { in: true }, keywords: {} },
    { id: "m2", threadId: "t", mailboxIds: { sent: true }, keywords: {} },
  ];
  view.search = { email: "m2" };
  const mailbox = { id: "in", role: "inbox", name: "Posteingang" } as Mailbox;
  const email = thread.mails[1] as EmailDetail;
  const { result } = renderHook(() => useMailActions("info", mailbox, email), { wrapper });
  result.current.moveTo({ accountId: "jonas", mailbox: { id: "x" }, label: "X" });
  server.answer(null);
  await waitFor(() => expect(actions.moveTo).toHaveBeenCalled());
  expect(view.search.email).toBeUndefined();
});
