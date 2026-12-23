/**
 * Der Knopf ✕ über der Mail nennt im Hinweis „Esc“. Steht der Hinweis (Maus darauf oder mit Tab
 * erreicht), muss Esc die Mail schließen: Radix schließt sonst nur den Hinweis und verbraucht die Taste.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/components/use-shortcuts";
import { m } from "@/paraglide/messages";
import { CloseButton } from "./message-toolbar";

afterEach(cleanup);

// Wie in message-view.tsx: Esc gilt für die ganze Mail, der Knopf steht in ihrer Leiste.
const Pane = ({ onClose }: { onClose: () => void }) => {
  useShortcuts({ esc: onClose });
  return <CloseButton onClose={onClose} />;
};

it("schließt die Mail mit Esc, auch wenn der Hinweis am ✕ gerade steht", async () => {
  const onClose = vi.fn();
  render(
    <TooltipProvider>
      <Pane onClose={onClose} />
    </TooltipProvider>,
  );
  const button = screen.getByRole("button", { name: m.common_close() });
  fireEvent.focus(button);
  await screen.findByRole("tooltip");
  fireEvent.keyDown(button, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});
