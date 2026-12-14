import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateInput } from "./date-input";
import { Label } from "./input";
import { MenuContent, MenuRoot, MenuTrigger } from "./menu";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./popover";
import { Select } from "./select";
import { Tooltip } from "./tooltip";

afterEach(cleanup);

// jsdom hat beides nicht; Radix Select ruft sie beim Öffnen der Liste.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => undefined;

const touch = { pointerType: "touch", button: 0 };
const mouse = { pointerType: "mouse", button: 0 };

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const tap = (element: Element) => {
  fireEvent.pointerDown(element, touch);
  fireEvent.pointerUp(element, touch);
  fireEvent.click(element);
};

type Spies = { onHelp: () => void; onFolder: (v: string) => void; onDue: (v: string) => void };

/** Was in der Ebene liegt: ein Knopf mit Tooltip, eine Auswahl, ein Datumsfeld mit Popover. */
const Inside = ({ onHelp, onFolder, onDue }: Spies) => {
  const [folder, setFolder] = useState("a");
  const [due, setDue] = useState("2026-11-27");
  return (
    <>
      <Tooltip label="Hilfe zum Filter">
        <button type="button" aria-label="Hilfe" onClick={onHelp}>
          ?
        </button>
      </Tooltip>
      <Select
        aria-label="Ordner"
        value={folder}
        onValueChange={(next) => {
          setFolder(next);
          onFolder(next);
        }}
        options={[
          { value: "a", label: "Posteingang" },
          { value: "b", label: "Steuerberater" },
        ]}
      />
      <Label>
        Fällig
        <DateInput
          value={due}
          onChange={(next) => {
            setDue(next);
            onDue(next);
          }}
        />
      </Label>
    </>
  );
};

const inPopover = (inside: ReactNode) => (
  <PopoverRoot>
    <PopoverTrigger>Filter</PopoverTrigger>
    <PopoverContent aria-label="Filter">{inside}</PopoverContent>
  </PopoverRoot>
);

const inMenu = (inside: ReactNode) => (
  <MenuRoot>
    <MenuTrigger>Filter</MenuTrigger>
    <MenuContent aria-label="Filter">{inside}</MenuContent>
  </MenuRoot>
);

/**
 * Andere schwebende Ebenen von Radix (Tooltip, Select, Feld-Popover) hängen in eigenen Portalen
 * neben dem Menü oder Popover. Ein Druck darin ist kein Druck daneben (#478).
 */
describe.each([
  ["popover", inPopover, "dialog"],
  ["menu", inMenu, "menu"],
] as const)("OnlyClose with other floating layers inside (%s)", (kind, wrap, role) => {
  const layer = () => screen.queryByRole(role, { name: "Filter" });

  const open = async () => {
    const trigger = screen.getByText("Filter");
    // Ein Menü geht beim Drücken auf, ein Popover beim Klick.
    if (kind === "menu") fireEvent.pointerDown(trigger, mouse);
    else tap(trigger);
    await tick();
    expect(layer()).not.toBeNull();
  };

  it("keeps tooltip, select and date popover usable, and still only closes on a tap beside", async () => {
    const spies = { onHelp: vi.fn(), onFolder: vi.fn(), onDue: vi.fn() };
    const onOpen = vi.fn();
    render(
      <>
        {wrap(<Inside {...spies} />)}
        <button type="button" onClick={onOpen}>
          Antworten
        </button>
      </>,
    );
    await open();

    // Tooltip: zeigt sich auf dem Knopf, der Knopf wirkt.
    const help = screen.getByRole("button", { name: "Hilfe" });
    fireEvent.focus(help);
    await tick();
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    tap(help);
    await tick();
    expect(spies.onHelp).toHaveBeenCalledOnce();
    expect(layer()).not.toBeNull();

    // Select: Liste mit der Maus öffnen, Eintrag antippen.
    fireEvent.pointerDown(screen.getByRole("combobox", { name: "Ordner" }), mouse);
    await tick();
    tap(screen.getByRole("option", { name: "Steuerberater" }));
    await tick();
    expect(spies.onFolder).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(layer()).not.toBeNull();

    // Feld-Popover: Monat öffnen, Tag antippen.
    tap(screen.getByRole("button", { name: "Kalender öffnen" }));
    await tick();
    tap(screen.getByRole("button", { name: /Montag, 30\. November 2026/ }));
    await tick();
    expect(spies.onDue).toHaveBeenCalledWith("2026-11-30");
    expect(layer()).not.toBeNull();

    // Ein Tipp wirklich daneben schließt nur; der nächste wirkt.
    const reply = screen.getByText("Antworten");
    tap(reply);
    await tick();
    expect(layer()).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    tap(reply);
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
