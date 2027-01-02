/** Auch aus der Auswahl fragt Kontext, bevor Notizen oder Zuweisung verloren gehen. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { EmailSummary } from "@/jmap/types";
import { useSelectionActions } from "./selection-actions";

const actions = vi.hoisted(() => ({
  lossOnMove: vi.fn(async () => ({ notes: true, assignment: false, count: 1, total: 2 })),
  moveTo: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => async () => undefined }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => actions }));
vi.mock("./queries", () => ({ useMailAccounts: () => [], useAllMailboxes: () => ({}) }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => () => "" }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));
afterEach(cleanup);

const onMoved = vi.fn();
const picked = ["m1", "m2"].map((id) => ({
  accountId: "info",
  email: { id, mailboxIds: { "info-in": true }, keywords: {} } as unknown as EmailSummary,
}));

const Bar = () => {
  const bar = useSelectionActions({
    picked,
    folderId: "info-in",
    inJunk: false,
    onClear: vi.fn(),
    onMoved,
  });
  const target = { accountId: "sandra", mailbox: { id: "in" }, label: "Posteingang" };
  return (
    <button type="button" onClick={() => bar.moveTo(target)}>
      Verschieben
    </button>
  );
};

it("fragt vor dem Verschieben der Auswahl und behält sie bei „Abbrechen“", async () => {
  render(
    <ConfirmProvider>
      <Bar />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
  await screen.findByRole("alertdialog", { name: "Ohne interne Notizen verschieben?" });
  expect(actions.lossOnMove).toHaveBeenCalledWith("info", ["m1", "m2"], {
    accountId: "sandra",
    mailboxId: "in",
  });
  fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(onMoved).not.toHaveBeenCalled();
  expect(actions.moveTo).not.toHaveBeenCalled();
});
