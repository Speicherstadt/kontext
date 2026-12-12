import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useShortcuts } from "../use-shortcuts";
import { ContextMenu, isFingerPress, isMenuRequest, menuPlace } from "./context-menu";
import { Dialog } from "./dialog";
import { MenuCheckboxItem, MenuItem } from "./menu";

afterEach(cleanup);

const Row = ({ onArchive }: { onArchive: () => void }) => (
  <ContextMenu label="Angebot Heizung" menu={<MenuItem onSelect={onArchive}>Archivieren</MenuItem>}>
    <a href="#mail">Angebot Heizung</a>
  </ContextMenu>
);

/** "e" archives the mail open on the right, whichever row the menu belongs to. */
const PageWithShortcut = ({ onKey }: { onKey: () => void }) => {
  useShortcuts({ e: onKey });
  return <Row onArchive={vi.fn()} />;
};

/** As "Aufgabe aus dieser Mail": the dialog lives with the list, the menu goes away. */
const ListWithTask = () => {
  const [task, setTask] = useState(false);
  return (
    <>
      <ContextMenu
        label="Angebot Heizung"
        menu={<MenuItem onSelect={() => setTask(true)}>Aufgabe aus dieser Mail</MenuItem>}
      >
        <a href="#mail">Angebot Heizung</a>
      </ContextMenu>
      <Dialog open={task} onOpenChange={setTask} title="Aufgabe aus dieser Mail">
        {/* The task dialog's title takes the focus as it mounts. */}
        <input aria-label="Titel" autoFocus />
      </Dialog>
    </>
  );
};

const menu = () => screen.queryByRole("menu", { name: "Angebot Heizung" });
const anchor = () => document.querySelector<HTMLElement>("span[aria-hidden='true'].fixed");

describe("ContextMenu", () => {
  it("opens at the pointer on right-click and runs the item", () => {
    const onArchive = vi.fn();
    render(<Row onArchive={onArchive} />);
    const shown = fireEvent.contextMenu(screen.getByText("Angebot Heizung"), {
      clientX: 120,
      clientY: 80,
    });

    expect(shown).toBe(false); // the browser's own menu stays away
    expect(menu()).not.toBeNull();
    expect(anchor()?.style.left).toBe("120px");
    expect(anchor()?.style.top).toBe("80px");
    fireEvent.click(screen.getByRole("menuitem", { name: "Archivieren" }));
    expect(onArchive).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });

  it("opens below the element from the keyboard, with the first item focused", () => {
    render(<Row onArchive={vi.fn()} />);
    const link = screen.getByText("Angebot Heizung");
    link.getBoundingClientRect = () => ({ left: 16, bottom: 60 }) as DOMRect;
    // As Chromium sends it for the context-menu key and Shift+F10.
    fireEvent.contextMenu(link, { clientX: 208, clientY: 80, button: -1 });

    expect(anchor()?.style.left).toBe("16px");
    expect(anchor()?.style.top).toBe("60px");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Archivieren" }));
  });

  it("closes with Escape and gives the focus back to the element", async () => {
    render(<Row onArchive={vi.fn()} />);
    const link = screen.getByText("Angebot Heizung");
    fireEvent.contextMenu(link, { clientX: 120, clientY: 80 });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    expect(menu()).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it("leaves the browser's menu with Shift and after a long press", () => {
    render(
      <ContextMenu label="Angebot Heizung" menu={<MenuItem>Archivieren</MenuItem>}>
        <a href="#mail" onContextMenu={(event) => event.preventDefault()}>
          Angebot Heizung
        </a>
      </ContextMenu>,
    );
    const link = screen.getByText("Angebot Heizung");
    fireEvent.contextMenu(link, { clientX: 120, clientY: 80 });
    expect(menu()).toBeNull();

    cleanup();
    render(<Row onArchive={vi.fn()} />);
    const shown = fireEvent.contextMenu(screen.getByText("Angebot Heizung"), {
      clientX: 120,
      clientY: 80,
      shiftKey: true,
    });
    expect(shown).toBe(true);
    expect(menu()).toBeNull();
  });

  it("opens nothing on a finger's long press", () => {
    render(<Row onArchive={vi.fn()} />);
    // As Chromium on a phone sends it after a long press.
    const press = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    Object.defineProperty(press, "pointerType", { value: "touch" });
    fireEvent(screen.getByText("Angebot Heizung"), press);

    expect(press.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
  });

  it("opens nothing on a long press whose menu event names no finger", () => {
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    // Safari on an iPad and older browsers: only the press says it is a finger.
    const down = new MouseEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10 });
    Object.defineProperty(down, "pointerType", { value: "touch" });
    fireEvent(text, down);
    const press = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 10,
      clientY: 10,
    });
    fireEvent(text, press);

    expect(press.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();
  });

  it("opens with the mouse after a finger's press", () => {
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    const down = new MouseEvent("pointerdown", { bubbles: true });
    Object.defineProperty(down, "pointerType", { value: "touch" });
    fireEvent(text, down);
    const mouse = new MouseEvent("pointerdown", { bubbles: true, button: 2 });
    Object.defineProperty(mouse, "pointerType", { value: "mouse" });
    fireEvent(text, mouse);
    fireEvent.contextMenu(text, { clientX: 10, clientY: 10, button: 2 });

    expect(menu()).not.toBeNull();
  });

  it("opens from the keyboard after a finger's tap", () => {
    render(<Row onArchive={vi.fn()} />);
    const link = screen.getByText("Angebot Heizung");
    link.getBoundingClientRect = () => ({ left: 16, bottom: 60 }) as DOMRect;
    // A laptop with a touch screen: a tap on the row, then Shift+F10 or the context-menu key.
    const tap = new MouseEvent("pointerdown", { bubbles: true, clientX: 30, clientY: 12 });
    Object.defineProperty(tap, "pointerType", { value: "touch" });
    fireEvent(link, tap);
    const shown = fireEvent.contextMenu(link, { clientX: 208, clientY: 80, button: -1 });

    expect(shown).toBe(false);
    expect(menu()).not.toBeNull();
    expect(anchor()?.style.left).toBe("16px");
    expect(anchor()?.style.top).toBe("60px");
  });

  it("in a row of several controls, opens below and returns to the one it came from", async () => {
    render(
      <ContextMenu label="Angebot Heizung" menu={<MenuItem>Umbenennen</MenuItem>}>
        <div>
          <a href="#folder">Angebot Heizung</a>
          <button type="button">Ordnermenü</button>
        </div>
      </ContextMenu>,
    );
    const link = screen.getByText("Angebot Heizung");
    link.getBoundingClientRect = () => ({ left: 24, bottom: 40 }) as DOMRect;
    link.focus();
    fireEvent.contextMenu(link, { clientX: 100, clientY: 30, button: -1 });

    expect(anchor()?.style.left).toBe("24px");
    expect(anchor()?.style.top).toBe("40px");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it("opened by keys on a button of the row, opens below it and gives the focus back to it", async () => {
    render(
      <ContextMenu label="Angebot Heizung" menu={<MenuItem>Umbenennen</MenuItem>}>
        <div>
          <a href="#folder">Angebot Heizung</a>
          <button type="button" aria-label="Unterordner">
            <svg aria-hidden="true" />
          </button>
        </div>
      </ContextMenu>,
    );
    const toggle = screen.getByRole("button", { name: "Unterordner" });
    toggle.getBoundingClientRect = () => ({ left: 180, bottom: 36 }) as DOMRect;
    toggle.focus();
    // Shift+F10 on the folder's fold-out button, as the "…" next to it.
    fireEvent.contextMenu(toggle, { clientX: 190, clientY: 26, button: -1 });

    expect(anchor()?.style.left).toBe("180px");
    expect(anchor()?.style.top).toBe("36px");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(toggle));
  });

  // Ein Kalender in der Seitenleiste ist nur seine Box: Shift+F10 auf ihr öffnet sein Menü.
  it("opens on a checkbox, where nothing is typed, and gives the focus back to it", async () => {
    render(
      <ContextMenu label="Baustellen" menu={<MenuItem>Teilen</MenuItem>}>
        <label>
          <input type="checkbox" aria-label="Baustellen anzeigen" />
          Baustellen
        </label>
      </ContextMenu>,
    );
    const box = screen.getByRole("checkbox", { name: "Baustellen anzeigen" });
    box.focus();

    expect(fireEvent.contextMenu(box, { clientX: 20, clientY: 20, button: -1 })).toBe(false);
    fireEvent.keyDown(screen.getByRole("menu", { name: "Baustellen" }), { key: "Escape" });
    await waitFor(() => expect(document.activeElement).toBe(box));
  });

  it("leaves a right-click in a dialog the element opened to the browser", () => {
    render(
      <ContextMenu label="Angebot Heizung" menu={<MenuItem>Umbenennen</MenuItem>}>
        <div>
          <a href="#folder">Angebot Heizung</a>
          <Dialog open onOpenChange={vi.fn()} title="Umbenennen">
            <input aria-label="Name des Ordners" />
          </Dialog>
        </div>
      </ContextMenu>,
    );
    // The field is in a portal, outside the row, but React passes the event up to it.
    const shown = fireEvent.contextMenu(screen.getByLabelText("Name des Ordners"), {
      clientX: 100,
      clientY: 30,
    });

    expect(shown).toBe(true);
    expect(menu()).toBeNull();
  });

  it("leaves the browser's menu in a field, on marked text, on what it keeps and without items", () => {
    const bubble = (menu: ReactNode) => (
      <ContextMenu label="Nachricht" menu={menu} keep="a[href], img">
        <div>
          <p>Angebot ist raus</p>
          <a href="https://example.test">Angebot als PDF</a>
          <img alt="Foto" src="data:," />
          <textarea aria-label="Bearbeiten" />
        </div>
      </ContextMenu>
    );
    render(bubble(<MenuItem>Löschen</MenuItem>));
    const at = { clientX: 40, clientY: 40 };
    for (const target of [
      screen.getByRole("textbox", { name: "Bearbeiten" }),
      screen.getByRole("link", { name: "Angebot als PDF" }),
      screen.getByRole("img", { name: "Foto" }),
    ])
      expect(fireEvent.contextMenu(target, at)).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();

    const text = screen.getByText("Angebot ist raus");
    window.getSelection()?.selectAllChildren(text);
    expect(fireEvent.contextMenu(text, at)).toBe(true);
    window.getSelection()?.removeAllRanges();
    expect(fireEvent.contextMenu(text, at)).toBe(false);
    expect(screen.getByRole("menu", { name: "Nachricht" })).toBeTruthy();

    cleanup();
    render(bubble(null));
    expect(fireEvent.contextMenu(screen.getByText("Angebot ist raus"), at)).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("leaves the browser's menu on text marked across several rows, whichever end the click hits", () => {
    const at = { clientX: 40, clientY: 40 };
    render(
      ["Bin im Bad oben", "Aufmaß dazu", "Freitag gibt es Kuchen"].map((text) => (
        <ContextMenu key={text} label={text} menu={<MenuItem>Löschen</MenuItem>}>
          <div>
            <p>{text}</p>
          </div>
        </ContextMenu>
      )),
    );
    const first = screen.getByText("Bin im Bad oben");
    const second = screen.getByText("Aufmaß dazu");
    const third = screen.getByText("Freitag gibt es Kuchen");
    // Dragged downwards from the first message into the second: the click on the second copies.
    window.getSelection()?.setBaseAndExtent(first, 0, second, 1);
    expect(fireEvent.contextMenu(second, at)).toBe(true);
    // Dragged upwards from the second into the first: the click on the first copies.
    window.getSelection()?.setBaseAndExtent(second, 1, first, 0);
    expect(fireEvent.contextMenu(first, at)).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();
    // A message outside what is marked still has its menu.
    expect(fireEvent.contextMenu(third, at)).toBe(false);
    expect(screen.getByRole("menu", { name: "Freitag gibt es Kuchen" })).toBeTruthy();
    window.getSelection()?.removeAllRanges();
  });

  it("opens on a message where a marking only ends, before its first letter", () => {
    render(
      ["Bin im Bad oben", "Aufmaß dazu"].map((text) => (
        <ContextMenu key={text} label={text} menu={<MenuItem>Löschen</MenuItem>}>
          <div>
            <p>{text}</p>
          </div>
        </ContextMenu>
      )),
    );
    const first = screen.getByText("Bin im Bad oben");
    const second = screen.getByText("Aufmaß dazu");
    // As a triple click in Chrome marks a paragraph: up to the start of the next one.
    window.getSelection()?.setBaseAndExtent(first.firstChild!, 0, second.firstChild!, 0);

    expect(fireEvent.contextMenu(second, { clientX: 40, clientY: 40 })).toBe(false);
    expect(screen.getByRole("menu", { name: "Aufmaß dazu" })).toBeTruthy();
    window.getSelection()?.removeAllRanges();
  });

  it("opens on a message where a marking only starts, after its last letter", () => {
    render(
      ["Bin im Bad oben", "Aufmaß dazu"].map((text) => (
        <ContextMenu key={text} label={text} menu={<MenuItem>Löschen</MenuItem>}>
          <div>
            <p>{text}</p>
          </div>
        </ContextMenu>
      )),
    );
    const first = screen.getByText("Bin im Bad oben");
    const second = screen.getByText("Aufmaß dazu");
    // A drag begun right of the first message's last line, down into the second.
    window
      .getSelection()
      ?.setBaseAndExtent(first.firstChild!, "Bin im Bad oben".length, second.firstChild!, 6);

    expect(fireEvent.contextMenu(first, { clientX: 40, clientY: 40 })).toBe(false);
    expect(screen.getByRole("menu", { name: "Bin im Bad oben" })).toBeTruthy();
    window.getSelection()?.removeAllRanges();
  });

  it("opens on a Mac, where the right button marks the word under the pointer first", () => {
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    fireEvent.mouseDown(text, { button: 2 });
    window.getSelection()?.selectAllChildren(text); // what Chrome and Safari on a Mac do

    expect(fireEvent.contextMenu(text, { clientX: 40, clientY: 20 })).toBe(false);
    expect(menu()).not.toBeNull();
    window.getSelection()?.removeAllRanges();
  });

  it("opens again on a Mac, though the word the last right-click marked would still be marked", () => {
    // Chrome and Safari keep a marking as the focus moves into the menu and back; jsdom drops it.
    const focus = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(() => undefined);
    onTestFinished(() => focus.mockRestore());
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    const rightClick = () => {
      fireEvent.mouseDown(text, { button: 2 });
      window.getSelection()?.selectAllChildren(text); // what Chrome and Safari on a Mac do
      return fireEvent.contextMenu(text, { clientX: 40, clientY: 20 });
    };
    expect(rightClick()).toBe(false);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(menu()).toBeNull();

    expect(rightClick()).toBe(false);
    expect(menu()).not.toBeNull();
    window.getSelection()?.removeAllRanges();
  });

  it("keeps the browser's menu for text marked before the right button went down", () => {
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    window.getSelection()?.selectAllChildren(text);
    fireEvent.mouseDown(text, { button: 2 });

    expect(fireEvent.contextMenu(text, { clientX: 40, clientY: 20 })).toBe(true);
    expect(menu()).toBeNull();
    window.getSelection()?.removeAllRanges();
  });

  it("keeps the browser's menu for marked text from the keyboard after a Ctrl+click elsewhere than a Mac", () => {
    render(<Row onArchive={vi.fn()} />);
    const text = screen.getByText("Angebot Heizung");
    // Ctrl+click on Windows and Linux opens the link in a new tab; no menu event follows.
    fireEvent.mouseDown(text, { button: 0, ctrlKey: true });
    fireEvent.mouseUp(text, { button: 0, ctrlKey: true });
    window.getSelection()?.selectAllChildren(document.body); // Ctrl+A
    // As Chromium sends it for the context-menu key and Shift+F10.
    expect(fireEvent.contextMenu(text, { clientX: 208, clientY: 80, button: -1 })).toBe(true);
    expect(menu()).toBeNull();
    expect(window.getSelection()?.toString()).toContain("Angebot Heizung");
    window.getSelection()?.removeAllRanges();
  });

  it("keeps the keys inside the menu from the page's shortcuts", () => {
    // "e" archives the mail open on the right; the menu belongs to another row.
    const archiveOpenMail = vi.fn();
    render(<PageWithShortcut onKey={archiveOpenMail} />);
    fireEvent.contextMenu(screen.getByText("Angebot Heizung"), { clientX: 120, clientY: 80 });
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Archivieren" }), { key: "e" });

    expect(archiveOpenMail).not.toHaveBeenCalled();
    expect(menu()).not.toBeNull();
  });

  it("leaves the focus in a dialog an item opened", async () => {
    render(<ListWithTask />);
    fireEvent.contextMenu(screen.getByText("Angebot Heizung"), { clientX: 120, clientY: 80 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Aufgabe aus dieser Mail" }));
    const dialog = screen.getByRole("dialog", { name: "Aufgabe aus dieser Mail" });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  // DESIGN.md, Dialoge: Der Fokus kehrt zum Auslöser zurück; das Menü ist dann schon fort.
  it("gives the focus back to the element when a dialog an item opened closes", async () => {
    render(<ListWithTask />);
    const row = screen.getByText("Angebot Heizung");
    fireEvent.contextMenu(row, { clientX: 120, clientY: 80 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Aufgabe aus dieser Mail" }));
    await new Promise((resolve) => setTimeout(resolve, 50));

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("places the menu of an element in a frame by the frame's corner", () => {
    const link = document.createElement("a");
    link.getBoundingClientRect = () => ({ left: 16, bottom: 60 }) as DOMRect;
    const frame = { x: 300, y: 100 };
    const click = new MouseEvent("contextmenu", { clientX: 30, clientY: 20, button: 2 });
    const key = new MouseEvent("contextmenu", { clientX: 30, clientY: 20, button: -1 });

    expect(menuPlace(click, link, frame)).toEqual({ x: 330, y: 120, fromKeyboard: false });
    expect(menuPlace(key, link, frame)).toEqual({ x: 316, y: 160, fromKeyboard: true });
  });

  it("knows a request for its menu from one for the browser's or the system's", () => {
    const event = (init: MouseEventInit, pointerType = "mouse") => {
      const request = new MouseEvent("contextmenu", { cancelable: true, ...init });
      Object.defineProperty(request, "pointerType", { value: pointerType });
      return request;
    };
    expect(isMenuRequest(event({ button: 2 }))).toBe(true);
    expect(isMenuRequest(event({ button: 2, shiftKey: true }))).toBe(false);
    expect(isMenuRequest(event({}, "touch"))).toBe(false);
  });

  it("knows a finger's long press, also as Safari on an iPad sends it", () => {
    const event = (init: MouseEventInit, pointerType?: string) => {
      const request = new MouseEvent("contextmenu", { cancelable: true, ...init });
      if (pointerType) Object.defineProperty(request, "pointerType", { value: pointerType });
      return request;
    };
    expect(isFingerPress(event({ clientX: 20, clientY: 30 }, "touch"))).toBe(true);
    // Safari: no finger in the event, but a finger pressed last.
    expect(isFingerPress(event({ button: 2, clientX: 20, clientY: 30 }), true)).toBe(true);
    expect(isFingerPress(event({ button: 2, clientX: 20, clientY: 30 }, "mouse"))).toBe(false);
    // A key after a finger: the context-menu key on an iPad's keyboard.
    expect(isFingerPress(event({ button: -1 }), true)).toBe(false);
  });
});

describe("ContextMenu, a check item", () => {
  // menu.tsx: ein Häkchen-Eintrag lässt das Menü offen, damit mehrere nacheinander gehen.
  it("keeps the menu open and the focus in it when a check item is switched", async () => {
    const onChecked = vi.fn();
    render(
      <ContextMenu
        label="Angebot Heizung"
        menu={
          <>
            <MenuCheckboxItem checked={false} onCheckedChange={onChecked}>
              Wichtig
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={false}>Privat</MenuCheckboxItem>
          </>
        }
      >
        <a href="#mail">Angebot Heizung</a>
      </ContextMenu>,
    );
    const row = screen.getByText("Angebot Heizung");
    fireEvent.contextMenu(row, { clientX: 120, clientY: 80 });
    const item = screen.getByRole("menuitemcheckbox", { name: "Wichtig" });
    item.focus();
    fireEvent.click(item);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(onChecked).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("menu", { name: "Angebot Heizung" })).not.toBeNull();
    expect(document.activeElement).not.toBe(row);
  });
});

describe("ContextMenu, a check item", () => {
  // menu.tsx: ein Häkchen-Eintrag lässt das Menü offen, damit mehrere nacheinander gehen.
  it("keeps the menu open and the focus in it when a check item is switched", async () => {
    const onChecked = vi.fn();
    render(
      <ContextMenu
        label="Angebot Heizung"
        menu={
          <>
            <MenuCheckboxItem checked={false} onCheckedChange={onChecked}>
              Wichtig
            </MenuCheckboxItem>
            <MenuCheckboxItem checked={false}>Privat</MenuCheckboxItem>
          </>
        }
      >
        <a href="#mail">Angebot Heizung</a>
      </ContextMenu>,
    );
    const row = screen.getByText("Angebot Heizung");
    fireEvent.contextMenu(row, { clientX: 120, clientY: 80 });
    const item = screen.getByRole("menuitemcheckbox", { name: "Wichtig" });
    item.focus();
    fireEvent.click(item);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(onChecked).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("menu", { name: "Angebot Heizung" })).not.toBeNull();
    expect(document.activeElement).not.toBe(row);
  });
});
