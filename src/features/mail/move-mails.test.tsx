/** Verschieben fragt, bevor Notizen oder Zuweisung verloren gehen; erst das Ja räumt die Ansicht. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { EmailSummary } from "@/jmap/types";
import type { MoveLoss } from "@/lib/move-loss";
import { useMoveMails } from "./move-mails";

const { actions, show } = vi.hoisted(() => ({
  actions: {
    lossOnMove: vi.fn(async (): Promise<MoveLoss | null> => null),
    moveTo: vi.fn(async () => undefined),
  },
  show: vi.fn(),
}));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => actions }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show }) }));
vi.mock("./queries", () => ({
  useMailAccounts: () => [{ id: "sandra", name: "sandra@weber.test", isPersonal: false }],
}));
vi.mock("@/mail-core/own-addresses", () => ({
  useOwnAddresses: () => ({ label: ({ name }: { name: string }) => name }),
}));

const leave = vi.fn();
const emails = [{ id: "m1" }, { id: "m2" }] as EmailSummary[];

const Move = () => {
  const move = useMoveMails();
  const target = { accountId: "sandra", mailbox: { id: "in" }, label: "Posteingang" };
  return (
    <button
      type="button"
      onClick={() => void move({ accountId: "info", emails, from: "info-in" }, target, leave)}
    >
      Verschieben
    </button>
  );
};

const move = (loss: MoveLoss | null) => {
  actions.lossOnMove.mockResolvedValue(loss);
  render(
    <ConfirmProvider>
      <Move />
    </ConfirmProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const both = { notes: true, assignment: true, count: 1, total: 2 };

describe("useMoveMails", () => {
  it("verschiebt ohne Rückfrage, wo nichts verloren geht", async () => {
    move(null);
    await waitFor(() =>
      expect(show).toHaveBeenCalledWith("Nach „Posteingang“ in sandra@weber.test verschoben"),
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(leave).toHaveBeenCalledOnce();
    expect(actions.moveTo).toHaveBeenCalledWith("info", emails, "info-in", {
      accountId: "sandra",
      mailboxId: "in",
    });
  });

  it("lässt mit „Abbrechen“ alles, wie es ist", async () => {
    move(both);
    const question = await screen.findByRole("alertdialog", {
      name: "Ohne interne Notizen und Zuweisung verschieben?",
    });
    expect(question.textContent).toContain("sandra@weber.test");
    expect(question.textContent).toContain("1 von 2 Mails hat Notizen oder eine Zuweisung.");
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(leave).not.toHaveBeenCalled();
    expect(actions.moveTo).not.toHaveBeenCalled();
  });

  it("verschiebt nach „Trotzdem verschieben“", async () => {
    move(both);
    fireEvent.click(await screen.findByRole("button", { name: "Trotzdem verschieben" }));
    await waitFor(() => expect(actions.moveTo).toHaveBeenCalledOnce());
    expect(leave).toHaveBeenCalledOnce();
  });

  it.each([
    [{ notes: true, assignment: false }, "Ohne interne Notizen verschieben?"],
    [{ notes: false, assignment: true }, "Ohne Zuweisung verschieben?"],
  ])("nennt nur, was verloren geht: %o", async (loss, name) => {
    move({ ...loss, count: 1, total: 1 });
    const question = await screen.findByRole("alertdialog", { name });
    expect(question.textContent).not.toContain("Mails ha");
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
  });

  it("verschiebt nur einmal, wenn man vor der Antwort des Servers noch einmal klickt", async () => {
    move(null);
    fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
    await waitFor(() => expect(show).toHaveBeenCalled());
    expect(actions.moveTo).toHaveBeenCalledOnce();
    // Danach geht es wieder, etwa nach einem Fehler.
    fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
    await waitFor(() => expect(actions.moveTo).toHaveBeenCalledTimes(2));
  });

  it("verschiebt nicht, wenn sich nicht klären lässt, was verloren ginge", async () => {
    actions.lossOnMove.mockRejectedValueOnce(new Error("offline"));
    render(<Move />);
    fireEvent.click(screen.getByRole("button", { name: "Verschieben" }));
    await waitFor(() =>
      expect(show).toHaveBeenCalledWith("Das hat nicht geklappt: offline", "error"),
    );
    expect(actions.moveTo).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });
});
