import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider, useConfirm } from "@/components/ui/confirm";
import { useShortcuts } from "./use-shortcuts";

afterEach(cleanup);

/** Like contacts-page.tsx („c“ = new contact) with deleting from the menu (contact-actions.ts). */
const Page = ({ onNew }: { onNew: () => void }) => {
  const confirm = useConfirm();
  useShortcuts({ c: onNew });
  return (
    <button
      type="button"
      onClick={() =>
        void confirm({ title: "2 Kontakte löschen?", action: "Löschen", destructive: true })
      }
    >
      Löschen
    </button>
  );
};

const Fields = ({ onKey, onCheckbox }: { onKey: () => void; onCheckbox?: boolean }) => {
  useShortcuts({ "#": onKey }, { onCheckbox });
  return (
    <>
      <input type="checkbox" aria-label="Auswählen" />
      <input type="text" aria-label="Betreff" />
    </>
  );
};

/** Wie mail-page.tsx: Die offene Mail schließt mit Esc, die Liste hebt damit die Auswahl auf. */
const Closing = ({ onClose }: { onClose: () => void }) => {
  useShortcuts({ esc: onClose }, { last: true });
  return null;
};
const Clearing = ({ onClear }: { onClear?: () => void }) => {
  useShortcuts({ esc: onClear }, { onCheckbox: true });
  return <input type="checkbox" aria-label="Auswählen" />;
};

describe("useShortcuts", () => {
  it("Esc hebt zuerst die Auswahl auf und schließt erst dann, egal was zuerst da war", () => {
    const [onClose, onClear] = [vi.fn(), vi.fn()];
    const page = (clear?: () => void) => (
      <>
        <Closing onClose={onClose} />
        <Clearing onClear={clear} />
      </>
    );
    const { rerender } = render(page(onClear));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect([onClear.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 0]);
    rerender(page());
    fireEvent.keyDown(document.body, { key: "Escape", repeat: true });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect([onClear.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1]);
  });

  it("gehaltenes Esc, das ein Menü schloss, hebt nicht auch noch die Auswahl auf", () => {
    const onClear = vi.fn();
    render(<Clearing onClear={onClear} />);
    fireEvent.keyDown(document.body, { key: "Escape", repeat: true });
    expect(onClear).not.toHaveBeenCalled();
  });

  it("keeps the page's keys quiet while a question is open", async () => {
    const onNew = vi.fn();
    render(
      <ConfirmProvider>
        <Page onNew={onNew} />
      </ConfirmProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Löschen" }));
    const cancel = await screen.findByRole("button", { name: "Abbrechen" });
    fireEvent.keyDown(cancel, { key: "c" });
    expect(onNew).not.toHaveBeenCalled();
  });

  it("acts on the page's keys when nothing is open", () => {
    const onNew = vi.fn();
    render(
      <ConfirmProvider>
        <Page onNew={onNew} />
      </ConfirmProvider>,
    );
    fireEvent.keyDown(document.body, { key: "c" });
    expect(onNew).toHaveBeenCalledOnce();
  });

  it("rests on a checkbox: „#“ after ticking a mail would delete the open one", () => {
    const onDelete = vi.fn();
    render(<Fields onKey={onDelete} />);
    fireEvent.keyDown(screen.getByRole("checkbox"), { key: "#" });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("acts on a checkbox where the page asks for it, but never in a text field", () => {
    const onKey = vi.fn();
    render(<Fields onKey={onKey} onCheckbox />);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "#" });
    expect(onKey).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("checkbox"), { key: "#" });
    expect(onKey).toHaveBeenCalledOnce();
  });
});
