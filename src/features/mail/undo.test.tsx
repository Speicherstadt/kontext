import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { MailMove } from "@/lib/undo-move";

const undoMove = vi.fn(async (_move: MailMove) => undefined);
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => ({ undoMove }) }));

import { useOfferUndo, useSayMove } from "./undo";

afterEach(() => {
  cleanup();
  undoMove.mockClear();
});

const Say = ({ move }: { move: MailMove | undefined }) => {
  const sayMove = useSayMove();
  return (
    <button type="button" onClick={() => sayMove("Nach „Projekt Weber“ verschoben", move)}>
      sagen
    </button>
  );
};

const say = (move: MailMove | undefined) => {
  render(
    <ToastProvider>
      <Say move={move} />
    </ToastProvider>,
  );
  act(() => screen.getByRole("button", { name: "sagen" }).click());
  return screen.getByRole("status");
};

describe("useSayMove", () => {
  it("bietet im selben Postfach „Rückgängig“ an und nimmt genau diese Verschiebung zurück", async () => {
    const move: MailMove = { accountId: "a7", ids: ["m3", "m9"], from: "inbox", to: "f42" };
    const status = say(move);
    expect(status.textContent).toContain("Nach „Projekt Weber“ verschoben");
    await act(async () => screen.getByRole("button", { name: "Rückgängig" }).click());
    expect(undoMove).toHaveBeenCalledTimes(1);
    expect(undoMove.mock.calls[0]?.[0]).toEqual(move);
  });

  it("sagt eine Verschiebung in ein anderes Postfach ohne „Rückgängig“", () => {
    const status = say(undefined);
    expect(status.textContent).toBe("Nach „Projekt Weber“ verschoben");
    expect(screen.queryByRole("button", { name: "Rückgängig" })).toBeNull();
  });
});

const Delete = () => {
  const offerUndo = useOfferUndo();
  const move: MailMove = { accountId: "a7", ids: ["m3"], from: "drafts", to: "trash" };
  return (
    <button
      type="button"
      onClick={() => offerUndo("In den Papierkorb verschoben", [{ ...move, unsent: true }])}
    >
      löschen
    </button>
  );
};

const Archive = ({ moves }: { moves: MailMove[] }) => {
  const offerUndo = useOfferUndo();
  return (
    <button type="button" onClick={() => offerUndo("Archiviert", moves)}>
      archivieren
    </button>
  );
};

describe("useOfferUndo", () => {
  it("sagt aus „Geplant“ den gestoppten Versand und nach „Rückgängig“, dass es ein Entwurf ist", async () => {
    render(
      <ToastProvider>
        <Delete />
      </ToastProvider>,
    );
    act(() => screen.getByRole("button", { name: "löschen" }).click());
    expect(screen.getByRole("status").textContent).toContain("Wird nicht gesendet");
    await act(async () => screen.getByRole("button", { name: "Rückgängig" }).click());
    expect(undoMove).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/wieder bei den Entwürfen/)).toBeTruthy();
  });

  it("sagt „Archiviert und erledigt“ nur, wenn eine der Verschiebungen etwas abgehakt hat", () => {
    const move: MailMove = { accountId: "a7", ids: ["m3"], from: "inbox", to: "archive" };
    const done = { ...move, assignments: { m3: { assignee: "jonas", done: true } } };
    const said = (moves: MailMove[]) => {
      render(
        <ToastProvider>
          <Archive moves={moves} />
        </ToastProvider>,
      );
      act(() => screen.getByRole("button", { name: "archivieren" }).click());
      const text = screen.getByRole("status").textContent;
      cleanup();
      return text;
    };
    expect(said([move])).not.toContain("erledigt");
    expect(said([move, done])).toContain("Archiviert und erledigt");
  });

  it("nennt, was nicht ging, und bietet „Rückgängig“ für den Rest an", async () => {
    const move: MailMove = { accountId: "a7", ids: ["m3"], from: "inbox", to: "archive" };
    render(
      <ToastProvider>
        <Archive moves={[{ ...move, refused: { count: 2, total: 3, reason: "notFound" } }]} />
      </ToastProvider>,
    );
    act(() => screen.getByRole("button", { name: "archivieren" }).click());
    expect(screen.getByRole("alert").textContent).toContain("2 von 3 Mails");
    await act(async () => screen.getByRole("button", { name: "Rückgängig" }).click());
    expect(undoMove.mock.calls[0]?.[0]).toMatchObject({ ids: ["m3"] });
  });
});
