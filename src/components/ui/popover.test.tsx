import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "./menu";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./popover";

afterEach(cleanup);

const touch = { pointerType: "touch", button: 0 };
const mouse = { pointerType: "mouse", button: 0 };

const Chat = ({ onOpen, onPick }: { onOpen: () => void; onPick?: () => void }) => (
  <>
    <PopoverRoot>
      <PopoverTrigger>Reagieren</PopoverTrigger>
      <PopoverContent aria-label="Reagieren">
        <button type="button" onClick={onPick}>
          Mit 👍 reagieren
        </button>
      </PopoverContent>
    </PopoverRoot>
    <button type="button" onClick={onOpen}>
      Antworten
    </button>
    <MenuRoot>
      <MenuTrigger>Weitere Aktionen</MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={() => undefined}>Bearbeiten</MenuItem>
      </MenuContent>
    </MenuRoot>
  </>
);

const popover = () => screen.queryByRole("dialog", { name: "Reagieren" });

/** Ein Tipp, wie ihn der Browser schickt: Druck, dann Klick. */
const tap = (element: HTMLElement) => {
  fireEvent.pointerDown(element, touch);
  fireEvent.pointerUp(element, touch);
  fireEvent.click(element);
};

/** Radix hört erst ab der nächsten Task auf einen Druck daneben. */
const opened = async () => {
  tap(screen.getByText("Reagieren"));
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(popover()).not.toBeNull();
};

/** Radix schließt ein Popover nach dem Klick daneben erst in der nächsten Task. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("PopoverContent", () => {
  it("only closes on a tap beside it: what lies there does not act", async () => {
    const onOpen = vi.fn();
    render(<Chat onOpen={onOpen} />);
    await opened();
    const reply = screen.getByText("Antworten");

    tap(reply);
    await settled();

    expect(popover()).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    // Der nächste Tipp ist wieder ein gewöhnlicher.
    tap(reply);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("lets a press inside it through: the reaction is chosen", async () => {
    const onPick = vi.fn();
    render(<Chat onOpen={vi.fn()} onPick={onPick} />);
    await opened();

    tap(screen.getByText("Mit 👍 reagieren"));

    expect(onPick).toHaveBeenCalledOnce();
  });

  it("closes on a press on its own button", async () => {
    render(<Chat onOpen={vi.fn()} />);
    await opened();

    tap(screen.getByText("Reagieren"));
    await settled();

    expect(popover()).toBeNull();
  });

  it("keeps the click that follows a press beside it without a click (a swipe)", async () => {
    const onOpen = vi.fn();
    render(<Chat onOpen={onOpen} />);
    await opened();
    const reply = screen.getByText("Antworten");

    fireEvent.pointerDown(reply, touch);
    fireEvent.pointerCancel(reply, touch);
    // Enter auf dem fokussierten Knopf klickt ohne Zeiger.
    fireEvent.keyDown(reply, { key: "Enter" });
    fireEvent.click(reply);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("lets a menu button beside it open its menu on the press", async () => {
    render(<Chat onOpen={vi.fn()} />);
    await opened();

    fireEvent.pointerDown(screen.getByText("Weitere Aktionen"), mouse);
    fireEvent.click(screen.getByText("Weitere Aktionen"));
    await settled();

    expect(screen.queryByRole("menu")).not.toBeNull();
    expect(popover()).toBeNull();
  });

  it("leaves the focus where the press beside it put it", async () => {
    render(<Chat onOpen={vi.fn()} />);
    await opened();
    const reply = screen.getByText("Antworten");

    // Der Browser fokussiert den Knopf schon beim Drücken; jsdom tut das nicht.
    fireEvent.pointerDown(reply, mouse);
    reply.focus();
    fireEvent.click(reply);
    await settled();

    expect(popover()).toBeNull();
    expect(document.activeElement).toBe(reply);
  });
});
