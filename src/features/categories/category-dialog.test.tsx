import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Category } from "@/lib/categories";
import { CategoryDialog } from "./category-dialog";

const saved: Category[] = [{ keyword: "$angebot", name: "Angebot", color: "blue" }];
const mutateAsync = vi.fn(async (_: Category[]) => ({ ok: true }));

vi.mock("./queries", () => ({
  useCategories: () => saved,
  useSaveCategories: () => ({ mutateAsync, isPending: false }),
}));

afterEach(() => {
  cleanup();
  mutateAsync.mockClear();
});

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const press = (pointerType: "mouse" | "touch") => (element: Element) => {
  fireEvent.pointerDown(element, { pointerType, button: 0 });
  fireEvent.pointerUp(element, { pointerType, button: 0 });
  fireEvent.click(element);
};

const picker = () => document.querySelector("[data-radix-popper-content-wrapper] [role=dialog]");

/**
 * Die Farbwahl ist ein Popover im Dialog (#478): Ein Druck daneben schließt nur sie. Der nächste
 * Klick auf „Speichern“ wirkt und nimmt Name und gewählte Farbe mit.
 */
describe.each(["mouse", "touch"] as const)("CategoryDialog colour picker (%s)", (pointer) => {
  const click = press(pointer);

  it("closes only the colour picker on a click on „Speichern“; the next click saves name and colour", async () => {
    const onClose = vi.fn();
    render(<CategoryDialog accountId="a1" mailbox="info@weber.test" onClose={onClose} />);
    await tick();

    fireEvent.change(screen.getByRole("textbox", { name: "Name von „Angebot“" }), {
      target: { value: "Angebot 2027" },
    });
    const swatch = screen.getByRole("button", { name: "Farbe von „Angebot 2027“" });
    click(swatch);
    await tick();
    click(screen.getByRole("button", { name: "Rot" }));
    await tick();
    expect(picker()).toBeNull();

    // Noch einmal auf, dann daneben auf „Speichern“: schließt nur die Farbwahl.
    click(swatch);
    await tick();
    expect(picker()).not.toBeNull();
    const save = screen.getByRole("button", { name: "Speichern" });
    click(save);
    await tick();
    expect(picker()).toBeNull();
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: /Kategorien von/ })).not.toBeNull();

    click(save);
    await tick();
    expect(mutateAsync).toHaveBeenCalledWith([
      { keyword: "$angebot", name: "Angebot 2027", color: "red" },
    ]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("keeps the dialog and what was typed after a click beside the picker on the name field", async () => {
    render(<CategoryDialog accountId="a1" mailbox="info@weber.test" onClose={vi.fn()} />);
    await tick();
    const field = screen.getByRole("textbox", { name: "Name von „Angebot“" });
    fireEvent.change(field, { target: { value: "Angebot 2027" } });
    click(screen.getByRole("button", { name: "Farbe von „Angebot 2027“" }));
    await tick();
    click(screen.getByRole("button", { name: "Grün" }));
    await tick();
    click(screen.getByRole("button", { name: "Farbe von „Angebot 2027“" }));
    await tick();

    click(screen.getByRole("textbox", { name: "Name von „Angebot 2027“" }));
    await tick();
    expect(picker()).toBeNull();

    click(screen.getByRole("button", { name: "Speichern" }));
    await tick();
    expect(mutateAsync).toHaveBeenCalledWith([
      { keyword: "$angebot", name: "Angebot 2027", color: "green" },
    ]);
  });
});
