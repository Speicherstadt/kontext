import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Category, CategoryChanges } from "@/lib/categories";
import { CategoryDialog } from "./category-dialog";

const opened: Category[] = [
  { keyword: "$angebot", name: "Angebot", color: "blue" },
  { keyword: "erledigt", name: "Erledigt", color: "green" },
];
// let: was der Server gerade hat; andere ändern es, während der Dialog offen ist.
let saved = opened;
const mutateAsync = vi.fn(async (_: CategoryChanges) => ({ ok: true }));

vi.mock("./queries", () => ({
  useCategories: () => saved,
  useSaveCategories: () => ({ mutateAsync, isPending: false }),
}));

afterEach(() => {
  cleanup();
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({ ok: true });
  saved = opened;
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
    expect(mutateAsync).toHaveBeenCalledWith({
      set: [
        {
          keyword: "$angebot",
          name: "Angebot 2027",
          color: "red",
          was: { name: "Angebot", color: "blue" },
        },
      ],
      removed: [],
    });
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
    expect(mutateAsync).toHaveBeenCalledWith({
      set: [
        {
          keyword: "$angebot",
          name: "Angebot 2027",
          color: "green",
          was: { name: "Angebot", color: "blue" },
        },
      ],
      removed: [],
    });
  });
});

describe("CategoryDialog, die Farbwahl mit der Tastatur", () => {
  it("beginnt auf der gewählten Farbe, nicht auf der ersten (#752)", async () => {
    render(<CategoryDialog accountId="a1" mailbox="info@weber.test" onClose={vi.fn()} />);
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "Farbe von „Erledigt“" }));
    await tick();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Grün" }));
  });
});

describe("CategoryDialog, was gespeichert wird", () => {
  const dialog = () => (
    <CategoryDialog accountId="a1" mailbox="info@weber.test" onClose={vi.fn()} />
  );
  const add = (name: string) => {
    fireEvent.change(screen.getByRole("textbox", { name: "Neue Kategorie" }), {
      target: { value: name },
    });
    fireEvent.click(screen.getByRole("button", { name: "Hinzufügen" }));
  };
  const save = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await tick();
  };

  it("sind nur die eigenen Änderungen, auch wenn andere inzwischen etwas geändert haben", async () => {
    const { rerender } = render(dialog());
    await tick();
    fireEvent.click(screen.getByRole("button", { name: "„Erledigt“ entfernen" }));
    add("Rechnung");
    saved = [{ keyword: "neu", name: "Neu", color: "red" }];
    rerender(dialog());
    await save();
    expect(mutateAsync).toHaveBeenCalledWith({
      set: [{ keyword: "rechnung", name: "Rechnung", color: "red" }],
      removed: ["erledigt"],
    });
  });

  it("bleibt nach einem Fehler stehen, mit dem Grund und dem Getippten, und geht noch einmal", async () => {
    mutateAsync.mockRejectedValueOnce(new Error("Höchstens 30 Kategorien je Postfach."));
    render(dialog());
    await tick();
    add("Rechnung");
    await save();
    expect(screen.getByRole("alert").textContent).toContain("Höchstens 30 Kategorien");
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Name von „Rechnung“" }).value,
    ).toBe("Rechnung");
    await save();
    expect(mutateAsync.mock.calls[1]).toEqual(mutateAsync.mock.calls[0]);
  });
});
