import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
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

/** Wie die Reaktionsauswahl: Der Aufrufer hält, ob es offen ist. */
const Controlled = ({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PopoverRoot
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange?.(next);
        }}
      >
        <PopoverTrigger>Reagieren</PopoverTrigger>
        <PopoverContent aria-label="Reagieren">
          <button type="button" onClick={() => setOpen(false)}>
            Mit 👍 reagieren
          </button>
        </PopoverContent>
      </PopoverRoot>
      <button type="button">Antworten</button>
      <label>
        <input type="checkbox" /> Erledigt
      </label>
      <a href="#thread">Zum Thread</a>
    </>
  );
};

describe("PopoverContent, more", () => {
  it("closes when the caller who holds it open closes it, and tells the caller of a tap beside", async () => {
    const onOpenChange = vi.fn();
    render(<Controlled onOpenChange={onOpenChange} />);
    await opened();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    // Der Aufrufer schließt selbst (eine Reaktion gewählt).
    tap(screen.getByText("Mit 👍 reagieren"));
    await settled();
    expect(popover()).toBeNull();

    await opened();
    onOpenChange.mockClear();
    tap(screen.getByText("Antworten"));
    await settled();
    expect(popover()).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps a checkbox and a link beside it as they are: their default action does not run", async () => {
    render(<Controlled />);
    await opened();
    const done = screen.getByRole("checkbox", { name: "Erledigt" }) as HTMLInputElement;

    tap(done);
    await settled();
    expect(popover()).toBeNull();
    expect(done.checked).toBe(false);

    await opened();
    const before = window.location.hash;
    tap(screen.getByText("Zum Thread"));
    await settled();
    expect(window.location.hash).toBe(before);
    // Danach wirkt der Tipp wieder.
    tap(done);
    expect(done.checked).toBe(true);
  });

  it("keeps a click without a pointer after a press beside it that was cancelled", async () => {
    const onOpen = vi.fn();
    render(<Chat onOpen={onOpen} />);
    await opened();
    const reply = screen.getByText("Antworten");

    fireEvent.pointerDown(reply, touch);
    fireEvent.pointerCancel(reply, touch);
    // Etwa ein Screenreader, der den Knopf ohne Taste und ohne Zeiger auslöst.
    fireEvent.click(reply);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("gives the focus back to its button on Escape after it was once closed by a press beside it", async () => {
    render(<Chat onOpen={vi.fn()} />);
    await opened();
    const reply = screen.getByText("Antworten");
    fireEvent.pointerDown(reply, mouse);
    reply.focus();
    fireEvent.click(reply);
    await settled();
    expect(popover()).toBeNull();

    await opened();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await settled();
    expect(popover()).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("Reagieren"));
  });

  it("calls the caller's onCloseAutoFocus", async () => {
    const onCloseAutoFocus = vi.fn();
    render(
      <PopoverRoot>
        <PopoverTrigger>Reagieren</PopoverTrigger>
        <PopoverContent aria-label="Reagieren" onCloseAutoFocus={onCloseAutoFocus}>
          <button type="button">Mit 👍 reagieren</button>
        </PopoverContent>
      </PopoverRoot>,
    );
    await opened();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await settled();
    expect(popover()).toBeNull();
    expect(onCloseAutoFocus).toHaveBeenCalledOnce();
  });
});

describe("PopoverContent, a menu opened beside it", () => {
  it("picks the menu item where the button is let go after pressing the menu button beside it", async () => {
    const onEdit = vi.fn();
    render(
      <>
        <PopoverRoot>
          <PopoverTrigger>Reagieren</PopoverTrigger>
          <PopoverContent aria-label="Reagieren">
            <button type="button">Mit 👍 reagieren</button>
          </PopoverContent>
        </PopoverRoot>
        <MenuRoot>
          <MenuTrigger>Weitere Aktionen</MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={onEdit}>Bearbeiten</MenuItem>
          </MenuContent>
        </MenuRoot>
      </>,
    );
    await opened();

    // Maustaste auf „Weitere Aktionen“ drücken, gedrückt zum Eintrag ziehen und loslassen: Radix
    // wählt den Eintrag beim Loslassen mit einem Klick darauf (react-menu, MenuItem onPointerUp).
    fireEvent.pointerDown(screen.getByText("Weitere Aktionen"), mouse);
    await settled();
    const item = screen.getByRole("menuitem", { name: "Bearbeiten" });
    fireEvent.pointerMove(item, mouse);
    fireEvent.pointerUp(item, mouse);
    await settled();

    expect(popover()).toBeNull();
    expect(onEdit).toHaveBeenCalledOnce();
  });
});
