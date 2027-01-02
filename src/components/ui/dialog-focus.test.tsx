/** Wohin der Fokus geht, wenn ein Dialog schließt, der schon offen eingehängt wird (`?event=new`). */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "./menu";

beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Radix gibt den Fokus erst in der nächsten Task zurück. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve)));

const Page = ({ children }: { children: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Neue Aufgabe
      </button>
      {open ? (
        <Dialog open onOpenChange={setOpen} title="Neue Aufgabe">
          {children}
        </Dialog>
      ) : null}
    </>
  );
};

it.each([
  ["mit autoFocus", <input key="title" aria-label="Titel" autoFocus />],
  ["ohne autoFocus", <input key="title" aria-label="Titel" />],
])("gibt den Fokus dorthin zurück, wo er vor dem Öffnen stand (%s)", async (_, field) => {
  render(<Page>{field}</Page>);
  const opener = screen.getByRole("button", { name: "Neue Aufgabe" });
  opener.focus();
  fireEvent.click(opener);
  await settled();
  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);

  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await settled();

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

/** Ein Dialog, der eingehängt bleibt und nur auf- und zugeht. */
const Mounted = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Hilfe
      </button>
      <button type="button" onClick={() => setTimeout(() => setOpen(true))}>
        Gleich
      </button>
      <Dialog open={open} onOpenChange={setOpen} title="Hilfe">
        <p>Text</p>
      </Dialog>
    </>
  );
};

it("springt nicht zum Knopf vom letzten Mal, wenn beim Öffnen nichts den Fokus hat", async () => {
  render(<Mounted />);
  const button = screen.getByRole("button", { name: "Hilfe" });
  button.focus();
  fireEvent.click(button);
  await settled();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settled();
  expect(document.activeElement).toBe(button);

  button.blur();
  fireEvent.click(screen.getByRole("button", { name: "Gleich" }));
  await screen.findByRole("dialog");
  await settled();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settled();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(document.body);
});

const FromMenu = ({ sub }: { sub: boolean }) => {
  const [open, setOpen] = useState(false);
  const item = <MenuItem onSelect={() => setOpen(true)}>Bearbeiten</MenuItem>;
  return (
    <>
      <MenuRoot>
        <MenuTrigger>Mehr</MenuTrigger>
        <MenuContent>
          {sub ? (
            <MenuSub>
              <MenuSubTrigger>Kategorie</MenuSubTrigger>
              <MenuSubContent>{item}</MenuSubContent>
            </MenuSub>
          ) : (
            item
          )}
        </MenuContent>
      </MenuRoot>
      {open ? (
        <Dialog open onOpenChange={setOpen} title="Bearbeiten">
          <input aria-label="Name" autoFocus />
        </Dialog>
      ) : null}
    </>
  );
};

it.each([
  ["einem Menü", false],
  ["einem Untermenü", true],
])("geht nach einem Dialog aus %s zum Knopf des Menüs", async (_, sub) => {
  render(<FromMenu sub={sub} />);
  const more = screen.getByRole("button", { name: "Mehr" });
  more.focus();
  fireEvent.keyDown(more, { key: "Enter" });
  if (sub) {
    const category = await screen.findByRole("menuitem", { name: "Kategorie" });
    category.focus();
    fireEvent.keyDown(category, { key: "ArrowRight" });
  }
  const edit = await screen.findByRole("menuitem", { name: "Bearbeiten" });
  edit.focus();
  fireEvent.keyDown(edit, { key: "Enter" });
  const dialog = await screen.findByRole("dialog");
  await settled();
  expect(dialog.contains(document.activeElement)).toBe(true);

  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await settled();
  expect(document.activeElement).toBe(more);
});
