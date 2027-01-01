import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "./menu";

afterEach(cleanup);

const mouse = { pointerType: "mouse", button: 0 };

/** Radix hört erst ab der nächsten Task auf das, was neben einer Ebene geschieht. */
const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

const Folders = ({ onPick }: { onPick: () => void }) => (
  <MenuRoot>
    <MenuTrigger>Weitere Aktionen</MenuTrigger>
    <MenuContent>
      <MenuItem onSelect={() => undefined}>Antworten</MenuItem>
      <MenuSub>
        <MenuSubTrigger>Verschieben nach …</MenuSubTrigger>
        <MenuSubContent aria-label="Verschieben nach …">
          <MenuItem onSelect={onPick}>Steuerberater</MenuItem>
        </MenuSubContent>
      </MenuSub>
    </MenuContent>
  </MenuRoot>
);

describe("MenuSub", () => {
  it("keeps the submenu open when the mouse leaves its trigger straight for it", () => {
    const onPick = vi.fn();
    render(<Folders onPick={onPick} />);
    fireEvent.pointerDown(screen.getByText("Weitere Aktionen"), mouse);
    const trigger = screen.getByRole("menuitem", { name: "Verschieben nach …" });
    fireEvent.click(trigger);
    const folder = screen.getByRole("menuitem", { name: "Steuerberater" });

    // The pointer goes from the trigger onto the folder in one move: the submenu sits to the left
    // of the menu where the menu is at the right edge, so the move is not "to the right".
    fireEvent.pointerOut(trigger, { ...mouse, relatedTarget: folder });
    fireEvent.pointerOver(folder, { ...mouse, relatedTarget: trigger });
    fireEvent.pointerMove(folder, mouse);

    expect(screen.queryByRole("menu", { name: "Verschieben nach …" })).not.toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Steuerberater" }));
    expect(onPick).toHaveBeenCalledOnce();
  });

  it("closes the submenu when the mouse goes to another item of the menu", async () => {
    render(<Folders onPick={vi.fn()} />);
    fireEvent.pointerDown(screen.getByText("Weitere Aktionen"), mouse);
    fireEvent.click(screen.getByRole("menuitem", { name: "Verschieben nach …" }));
    expect(screen.queryByRole("menu", { name: "Verschieben nach …" })).not.toBeNull();
    await tick();

    fireEvent.pointerMove(screen.getByRole("menuitem", { name: "Antworten" }), mouse);

    expect(screen.queryByRole("menu", { name: "Verschieben nach …" })).toBeNull();
  });
});

const MailList = ({ onOpen, onPick }: { onOpen: () => void; onPick?: () => void }) => (
  <>
    <MenuRoot>
      <MenuTrigger>Sortieren</MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={onPick ?? (() => undefined)}>Neueste zuerst</MenuItem>
      </MenuContent>
    </MenuRoot>
    <button type="button" onClick={onOpen}>
      Angebot Heizung
    </button>
  </>
);

const opened = async () => {
  fireEvent.pointerDown(screen.getByText("Sortieren"), mouse);
  await tick();
  expect(screen.queryByRole("menu")).not.toBeNull();
};

describe("MenuContent", () => {
  it("only closes on a tap beside it: what lies there does not act", async () => {
    const onOpen = vi.fn();
    render(<MailList onOpen={onOpen} />);
    await opened();
    const mail = screen.getByText("Angebot Heizung");

    fireEvent.pointerDown(mail, { pointerType: "touch", button: 0 });
    fireEvent.click(mail);
    await tick();

    expect(screen.queryByRole("menu")).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    // Der nächste Tipp ist wieder ein gewöhnlicher.
    fireEvent.pointerDown(mail, { pointerType: "touch", button: 0 });
    fireEvent.click(mail);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("keeps the click that follows a press beside it without a click (a swipe)", async () => {
    const onOpen = vi.fn();
    render(<MailList onOpen={onOpen} />);
    await opened();
    const mail = screen.getByText("Angebot Heizung");

    fireEvent.pointerDown(mail, { pointerType: "touch", button: 0 });
    fireEvent.pointerCancel(mail, { pointerType: "touch" });
    // Enter auf der fokussierten Zeile klickt ohne Zeiger.
    fireEvent.keyDown(mail, { key: "Enter" });
    fireEvent.click(mail);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("lets a press on one of its items through: the item is chosen", async () => {
    const onPick = vi.fn();
    render(<MailList onOpen={vi.fn()} onPick={onPick} />);
    await opened();
    const item = screen.getByRole("menuitem", { name: "Neueste zuerst" });

    fireEvent.pointerDown(item, { pointerType: "touch", button: 0 });
    fireEvent.click(item);

    expect(onPick).toHaveBeenCalledOnce();
  });

  it("keeps the next click after a press beside it without a click", async () => {
    const onOpen = vi.fn();
    render(<MailList onOpen={onOpen} />);
    await opened();
    const mail = screen.getByText("Angebot Heizung");

    // Die Maus ging neben dem Menü runter und außerhalb des Fensters hoch:
    // kein Klick, kein pointercancel.
    fireEvent.pointerDown(mail, mouse);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.pointerDown(mail, mouse);
    fireEvent.click(mail);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("keeps the click of a key after a press beside it without a click", async () => {
    const onOpen = vi.fn();
    render(<MailList onOpen={onOpen} />);
    await opened();
    const mail = screen.getByText("Angebot Heizung");

    // Die Maus ging neben dem Menü runter und außerhalb des Fensters hoch:
    // kein Klick, kein pointercancel.
    fireEvent.pointerDown(mail, mouse);
    fireEvent.keyDown(mail, { key: "Enter" });
    fireEvent.click(mail);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  const renderWithField = (onSelect: (field: HTMLElement) => void) => {
    render(
      <>
        <MenuRoot>
          <MenuTrigger>Sortieren</MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={() => onSelect(screen.getByLabelText("Name"))}>Umbenennen</MenuItem>
          </MenuContent>
        </MenuRoot>
        <input aria-label="Name" />
      </>,
    );
    return { button: screen.getByText("Sortieren"), field: screen.getByLabelText("Name") };
  };

  it("leaves the focus with what took it after the choice", async () => {
    const { field } = renderWithField((input) => queueMicrotask(() => input.focus()));
    await opened();
    fireEvent.click(screen.getByRole("menuitem", { name: "Umbenennen" }));
    await tick();

    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it("gives the focus back to its button when nothing took it", async () => {
    const { button } = renderWithField(() => undefined);
    await opened();
    fireEvent.click(screen.getByRole("menuitem", { name: "Umbenennen" }));
    await tick();

    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
