/** „Löschen“ in „Geplant“ gilt für die offene Mail, auch wenn die Liste Unterhaltungen zeigt. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { EmailDetail, Mailbox } from "@/jmap/types";
import { useMailActions } from "./message-toolbar-actions";

const actions = vi.hoisted(() => ({ remove: vi.fn(async () => undefined) }));
const thread = vi.hoisted(() => [
  { id: "m1", threadId: "t", mailboxIds: { geplant: true }, keywords: {} },
  { id: "m2", threadId: "t", mailboxIds: { geplant: true }, keywords: {} },
]);
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => async () => undefined }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => actions,
  useMailActions: () => actions,
}));
vi.mock("./conversation", () => ({
  useThread: (_account: string, id?: string) => (id ? thread : undefined),
}));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => () => "" }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

it("löscht in „Geplant“ nur die offene Mail, nicht die zweite derselben Unterhaltung", async () => {
  const mailbox = { id: "geplant", role: "scheduled", name: "Geplant" } as Mailbox;
  const { result } = renderHook(
    () => useMailActions("jonas", mailbox, thread[0] as unknown as EmailDetail),
    { wrapper },
  );
  result.current.remove!();
  await waitFor(() => expect(actions.remove).toHaveBeenCalledWith(["m1"], "geplant"));
});
