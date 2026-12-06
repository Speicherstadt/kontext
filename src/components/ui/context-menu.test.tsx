import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu } from "./context-menu";
import { MenuItem } from "./menu";

afterEach(cleanup);

const Row = ({ onArchive }: { onArchive: () => void }) => (
  <ContextMenu label="Angebot Heizung" menu={<MenuItem onSelect={onArchive}>Archivieren</MenuItem>}>
    <a href="#mail">Angebot Heizung</a>
  </ContextMenu>
);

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
});
