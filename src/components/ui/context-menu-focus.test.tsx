import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useShortcuts } from "../use-shortcuts";
import { ContextMenu } from "./context-menu";
import { Dialog } from "./dialog";
import { MenuItem } from "./menu";

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Element.prototype, "checkVisibility");
});

/** A row that is no control itself, as a calendar in the sidebar: the menu opens a dialog. */
const Row = ({ as: Tag = "div", children }: { as?: "div" | "button"; children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ContextMenu
        label="Zeile"
        menu={<MenuItem onSelect={() => setOpen(true)}>Name und Farbe</MenuItem>}
      >
        <Tag data-testid="row">{children}</Tag>
      </ContextMenu>
      <Dialog open={open} onOpenChange={setOpen} title="Name und Farbe">
        <input aria-label="Name" autoFocus />
      </Dialog>
    </>
  );
};

/** A page with a shortcut of its own and a calendar in the sidebar. */
const CalendarPage = ({ onToday }: { onToday: () => void }) => {
  useShortcuts({ t: onToday }, { onCheckbox: true });
  return (
    <Row>
      <label>
        <input type="checkbox" aria-label="Weber anzeigen" />
        <span>Weber</span>
      </label>
    </Row>
  );
};

/** Right-click `target`, choose the item, close the dialog with Escape. */
const closeDialogAfterMenuOn = async (target: HTMLElement) => {
  fireEvent.contextMenu(target, { clientX: 120, clientY: 80 });
  fireEvent.click(screen.getByRole("menuitem", { name: "Name und Farbe" }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

const showsNothingHidden = () =>
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value(this: Element, options?: { visibilityProperty?: boolean }) {
      const hidden = this.closest("[data-hidden]");
      return !(hidden && (options?.visibilityProperty ?? false));
    },
  });

describe("ContextMenu: where the focus returns for a row that takes none", () => {
  it("goes to the checkbox in it", async () => {
    render(
      <Row>
        <label>
          <input type="checkbox" defaultChecked aria-label="Weber anzeigen" />
          <span>Weber</span>
        </label>
      </Row>,
    );

    await closeDialogAfterMenuOn(screen.getByText("Weber"));

    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Weber anzeigen" });
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(box.checked).toBe(true); // the focus does not toggle it
  });

  it("stays on the row when nothing in it takes the focus", async () => {
    render(<Row>Nur Text</Row>);
    const row = screen.getByTestId("row");

    await closeDialogAfterMenuOn(row);

    // As before: the row itself is asked, and a div does not take it.
    expect(document.activeElement).toBe(document.body);
  });

  it("skips what is disabled, out of the tab order, a hidden input or inside a disabled fieldset", async () => {
    render(
      <Row>
        <fieldset disabled>
          <button type="button">In Fieldset</button>
        </fieldset>
        <button type="button" disabled>
          Gesperrt
        </button>
        <button type="button" tabIndex={-1}>
          Nicht in der Tab-Reihenfolge
        </button>
        <input type="hidden" name="id" />
        <button type="button">Erster brauchbarer</button>
      </Row>,
    );

    await closeDialogAfterMenuOn(screen.getByTestId("row"));

    const first = screen.getByRole("button", { name: "Erster brauchbarer" });
    await waitFor(() => expect(document.activeElement).toBe(first));
  });

  it("skips what is not visible where the browser can tell", async () => {
    showsNothingHidden();
    render(
      <Row>
        <button type="button" data-hidden>
          Unsichtbar
        </button>
        <button type="button">Sichtbar</button>
      </Row>,
    );

    await closeDialogAfterMenuOn(screen.getByTestId("row"));

    const shown = screen.getByRole("button", { name: "Sichtbar" });
    await waitFor(() => expect(document.activeElement).toBe(shown));
  });

  it("counts an element with opacity 0 as visible", async () => {
    render(
      <Row>
        <button type="button" className="opacity-0" style={{ opacity: 0 }}>
          Durchsichtig
        </button>
      </Row>,
    );

    await closeDialogAfterMenuOn(screen.getByTestId("row"));

    const faded = screen.getByRole("button", { name: "Durchsichtig" });
    await waitFor(() => expect(document.activeElement).toBe(faded));
  });

  it("prefers a row that takes the focus itself to what lies in it", async () => {
    render(
      <Row as="button">
        <input type="checkbox" aria-label="Innen" />
      </Row>,
    );
    const row = screen.getByTestId("row");

    await closeDialogAfterMenuOn(row);

    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("prefers the button clicked to the first one in the row", async () => {
    render(
      <Row>
        <input type="checkbox" aria-label="Erste" />
        <button type="button">Angeklickt</button>
      </Row>,
    );
    const clicked = screen.getByRole("button", { name: "Angeklickt" });

    await closeDialogAfterMenuOn(clicked);

    await waitFor(() => expect(document.activeElement).toBe(clicked));
  });

  it("leaves the page its shortcuts when the focus is on the checkbox", async () => {
    const onToday = vi.fn();
    render(<CalendarPage onToday={onToday} />);

    // Only the menu, closed without choosing anything.
    fireEvent.contextMenu(screen.getByText("Weber"), { clientX: 120, clientY: 80 });
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    const box = screen.getByRole("checkbox", { name: "Weber anzeigen" });
    await waitFor(() => expect(document.activeElement).toBe(box));

    fireEvent.keyDown(box, { key: "t" });
    expect(onToday).toHaveBeenCalledOnce();
  });

  it("stays in the row, not on an area around it that takes the focus", async () => {
    render(
      <section tabIndex={-1}>
        <Row>
          <input type="checkbox" aria-label="Weber anzeigen" />
          <span>Weber</span>
        </Row>
      </section>,
    );

    await closeDialogAfterMenuOn(screen.getByText("Weber"));

    const box = screen.getByRole("checkbox", { name: "Weber anzeigen" });
    await waitFor(() => expect(document.activeElement).toBe(box));
  });
});
