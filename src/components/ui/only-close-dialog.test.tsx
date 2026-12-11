import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Dialog } from "./dialog";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "./menu";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./popover";

afterEach(cleanup);

const touch = { pointerType: "touch", button: 0 };

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const tap = (element: Element) => {
  fireEvent.pointerDown(element, touch);
  fireEvent.pointerUp(element, touch);
  fireEvent.click(element);
};

/** Wie die Farbwahl in category-dialog.tsx: ein Popover (oder Menü) in einem Dialog. */
const Categories = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Kategorien">
      {children}
      <button type="button">Speichern</button>
    </Dialog>
  );
};

const colors = (
  <PopoverRoot>
    <PopoverTrigger>Farbe</PopoverTrigger>
    <PopoverContent aria-label="Farbe">
      <button type="button">Rot</button>
    </PopoverContent>
  </PopoverRoot>
);

const menu = (
  <MenuRoot>
    <MenuTrigger>Farbe</MenuTrigger>
    <MenuContent aria-label="Farbe">
      <MenuItem>Rot</MenuItem>
    </MenuContent>
  </MenuRoot>
);

const layer = (role: "dialog" | "menu") => screen.queryByRole(role, { name: "Farbe" });
const dialog = () => screen.queryByRole("dialog", { name: "Kategorien" });

/**
 * Radix schließt den Dialog nach einem Druck auf seine Fläche erst beim Klick darauf. Verwirft
 * `OnlyClose` diesen Klick, darf der Dialog nicht auf einen späteren warten.
 */
describe.each([
  ["popover", colors, "dialog"],
  ["menu", menu, "menu"],
] as const)("OnlyClose in a dialog (%s)", (_, content, role) => {
  it("keeps the dialog open for a keyboard click after a tap beside it on the overlay", async () => {
    render(<Categories>{content}</Categories>);
    await tick();
    // Ein Menü geht beim Drücken auf, ein Popover beim Klick.
    if (role === "menu") fireEvent.pointerDown(screen.getByText("Farbe"), touch);
    else tap(screen.getByText("Farbe"));
    await tick();
    expect(layer(role)).not.toBeNull();

    // Tipp auf die Fläche neben dem Dialog: schließt nur, was darin offen ist.
    const overlay = document.querySelector(".bg-black\\/30");
    if (!overlay) throw new Error("kein Overlay");
    tap(overlay);
    await tick();
    expect(layer(role)).toBeNull();
    expect(dialog()).not.toBeNull();

    // Danach Enter auf „Speichern“ (ein Klick ohne Zeiger): der Dialog bleibt.
    const save = screen.getByText("Speichern");
    save.focus();
    fireEvent.keyDown(save, { key: "Enter" });
    fireEvent.click(save);
    await tick();

    expect(dialog()).not.toBeNull();
  });
});
