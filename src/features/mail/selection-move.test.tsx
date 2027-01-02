/** Während Kontext vor dem Verschieben am Server nachfragt, bleibt neu Ausgewähltes ausgewählt. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { useListPicks } from "./list-picks";
import { useSelectionActions } from "./selection-actions";

const server = vi.hoisted(() => ({ answer: (_loss: null) => {} }));
const actions = vi.hoisted(() => ({
  lossOnMove: () =>
    new Promise<null>((resolve) => {
      server.answer = resolve;
    }),
  moveTo: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => async () => undefined }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => actions }));
vi.mock("./queries", () => ({ useMailAccounts: () => [], useAllMailboxes: () => ({}) }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => () => "" }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));

const rows = ["1", "2"].map((id) => ({
  email: { id, mailboxIds: { in: true }, keywords: {} } as unknown as EmailSummary,
}));

it("behält, was man während der Nachfrage am Server dazu auswählt", async () => {
  const { result } = renderHook(() => {
    const picks = useListPicks(rows, () => "info", "in", undefined);
    const bar = useSelectionActions({
      picked: picks.picked,
      folderId: "in",
      inJunk: false,
      onClear: picks.clear,
    });
    return { picks, bar };
  });
  const picked = () => result.current.picks.picked.map(({ email }) => email.id);
  act(() => result.current.picks.pick("info/1", false));
  expect(picked()).toEqual(["1"]);
  act(() => result.current.bar.moveTo({ accountId: "me", mailbox: { id: "x" }, label: "X" }));
  act(() => result.current.picks.pick("info/2", false));
  await act(async () => server.answer(null));
  await waitFor(() => expect(actions.moveTo).toHaveBeenCalled());
  expect(picked()).toContain("2");
});
