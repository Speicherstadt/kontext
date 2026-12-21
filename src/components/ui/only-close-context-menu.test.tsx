import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu } from "./context-menu";
import { MenuItem } from "./menu";

afterEach(cleanup);

const mouse = { pointerType: "mouse", button: 0 };
const touch = { pointerType: "touch", button: 0 };

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/** Zwei Zeilen mit Kontextmenü und ein Knopf daneben, wie in der Mail-Liste. */
const List = ({
  onArchive,
  onOpen,
  onDelete = () => undefined,
}: {
  onArchive: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}) => (
  <>
    <ContextMenu
      label="Angebot Heizung"
      menu={<MenuItem onSelect={onArchive}>Archivieren</MenuItem>}
    >
      <a href="#angebot">Angebot Heizung</a>
    </ContextMenu>
    <ContextMenu label="Rechnung" menu={<MenuItem onSelect={onDelete}>Löschen</MenuItem>}>
      <a href="#rechnung">Rechnung</a>
    </ContextMenu>
    <button type="button" onClick={onOpen}>
      Antworten
    </button>
    <p>Leere Fläche</p>
  </>
);

const menu = (name: string) => screen.queryByRole("menu", { name });

/** Rechtsklick wie im Browser: Druck mit der rechten Taste, dann das Menü-Ereignis. */
const rightClick = (element: HTMLElement) => {
  fireEvent.pointerDown(element, { pointerType: "mouse", button: 2 });
  fireEvent.mouseDown(element, { button: 2 });
  fireEvent.contextMenu(element, { clientX: 120, clientY: 80, button: 2 });
};

/** `OnlyClose` im Kontextmenü (#478) zusammen mit der Fokus-Rückgabe aus #498. */
describe("OnlyClose in a context menu", () => {
  it("only closes on a click beside it, and the next click acts", async () => {
    const onOpen = vi.fn();
    render(<List onArchive={vi.fn()} onOpen={onOpen} />);
    rightClick(screen.getByText("Angebot Heizung"));
    await tick();
    expect(menu("Angebot Heizung")).not.toBeNull();

    const reply = screen.getByText("Antworten");
    fireEvent.pointerDown(reply, mouse);
    // Der Browser fokussiert den Knopf schon beim Drücken; jsdom tut das nicht.
    reply.focus();
    fireEvent.click(reply);
    await tick();

    expect(menu("Angebot Heizung")).toBeNull();
    expect(onOpen).not.toHaveBeenCalled();
    // Der Fokus bleibt, wo der Druck ihn hingesetzt hat.
    expect(document.activeElement).toBe(reply);
    fireEvent.pointerDown(reply, mouse);
    fireEvent.click(reply);
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("gives the focus back to the row after a tap beside it on what takes no focus", async () => {
    render(<List onArchive={vi.fn()} onOpen={vi.fn()} />);
    const row = screen.getByText("Angebot Heizung");
    rightClick(row);
    await tick();
    expect(menu("Angebot Heizung")).not.toBeNull();

    const empty = screen.getByText("Leere Fläche");
    fireEvent.pointerDown(empty, touch);
    fireEvent.pointerUp(empty, touch);
    fireEvent.click(empty);
    await tick();

    expect(menu("Angebot Heizung")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("runs an item tapped in it and gives the focus to the row", async () => {
    const onArchive = vi.fn();
    render(<List onArchive={onArchive} onOpen={vi.fn()} />);
    const row = screen.getByText("Angebot Heizung");
    rightClick(row);
    await tick();

    const item = screen.getByRole("menuitem", { name: "Archivieren" });
    fireEvent.pointerDown(item, touch);
    fireEvent.pointerUp(item, touch);
    fireEvent.click(item);
    await tick();

    expect(onArchive).toHaveBeenCalledOnce();
    expect(menu("Angebot Heizung")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("opens the next row's menu on a right-click beside it, and that menu's item acts", async () => {
    render(<List onArchive={vi.fn()} onOpen={vi.fn()} />);
    rightClick(screen.getByText("Angebot Heizung"));
    await tick();

    rightClick(screen.getByText("Rechnung"));
    await tick();

    expect(menu("Angebot Heizung")).toBeNull();
    expect(menu("Rechnung")).not.toBeNull();
    const item = screen.getByRole("menuitem", { name: "Löschen" });
    fireEvent.pointerDown(item, mouse);
    fireEvent.click(item);
    await tick();
    expect(menu("Rechnung")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("Rechnung")));
  });

  it("runs the item where the right button is let go, on the next row's menu opened beside it", async () => {
    const onDelete = vi.fn();
    render(<List onArchive={vi.fn()} onOpen={vi.fn()} onDelete={onDelete} />);
    rightClick(screen.getByText("Angebot Heizung"));
    await tick();

    // Rechte Taste auf der nächsten Zeile drücken, gedrückt zum Eintrag ziehen und loslassen:
    // Radix wählt den Eintrag beim Loslassen mit einem Klick.
    rightClick(screen.getByText("Rechnung"));
    await tick();
    const item = screen.getByRole("menuitem", { name: "Löschen" });
    fireEvent.pointerUp(item, { pointerType: "mouse", button: 2 });
    await tick();

    expect(onDelete).toHaveBeenCalledOnce();
  });
});
