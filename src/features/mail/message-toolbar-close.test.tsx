/**
 * Der Knopf ✕ über der Mail nennt im Hinweis „Esc“. Steht der Hinweis (Maus darauf oder mit Tab
 * erreicht), muss Esc die Mail schließen: Radix schließt sonst nur den Hinweis und verbraucht die Taste.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MenuAt } from "@/components/ui/context-menu";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useShortcuts } from "@/components/use-shortcuts";
import { m } from "@/paraglide/messages";
import { CloseButton } from "./message-toolbar";

afterEach(cleanup);

// Wie in message-view.tsx: Esc gilt für die ganze Mail, der Knopf steht in ihrer Leiste.
const Pane = ({ onClose }: { onClose: () => void }) => {
  useShortcuts({ esc: onClose }, { last: true, onCheckbox: true });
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

/** Zeigt den Hinweis am ✕ mit der Maus; der Fokus bleibt, wo er ist. */
const hoverClose = async (beside: ReactNode) => {
  const onClose = vi.fn();
  render(
    <TooltipProvider>
      <Pane onClose={onClose} />
      {beside}
    </TooltipProvider>,
  );
  const button = screen.getByRole("button", { name: m.common_close(), hidden: true });
  fireEvent.pointerMove(button, { pointerType: "mouse" });
  await screen.findByRole("tooltip", {}, { timeout: 2000 });
  return onClose;
};

it("lässt die Mail offen, wenn Esc aus einem Textfeld kommt", async () => {
  const onClose = await hoverClose(<input aria-label="Suche" />);
  fireEvent.keyDown(screen.getByLabelText("Suche"), { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});

it("lässt die Mail offen, solange ein Popover (die Glocke) offen ist", async () => {
  const onClose = await hoverClose(
    <PopoverRoot defaultOpen>
      <PopoverTrigger>Glocke</PopoverTrigger>
      <PopoverContent aria-label="Benachrichtigungen">Nichts Neues</PopoverContent>
    </PopoverRoot>,
  );
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});

it("lässt die Mail offen, solange das Kontextmenü einer Zeile offen ist", async () => {
  const onClose = await hoverClose(
    <MenuAt
      place={{ x: 1, y: 1, fromKeyboard: false }}
      label="Zeile"
      menu={null}
      owner={null}
      onClose={() => {}}
    />,
  );
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});

it("lässt die Mail offen, solange Mails ausgewählt sind: Esc gilt zuerst der Auswahl (#707)", async () => {
  const onClose = await hoverClose(<div data-selection-bar="">1 ausgewählt</div>);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(onClose).not.toHaveBeenCalled();
});

it("schließt die Mail auch, wenn der Fokus noch auf einem Kästchen steht (#707)", async () => {
  const onClose = await hoverClose(<input type="checkbox" aria-label="Auswählen" />);
  fireEvent.keyDown(screen.getByLabelText("Auswählen"), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});
