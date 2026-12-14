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

describe("useShortcuts", () => {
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
});
