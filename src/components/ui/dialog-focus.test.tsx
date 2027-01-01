/** Wohin der Fokus geht, wenn ein Dialog schließt, der schon offen eingehängt wird (`?event=new`). */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, expect, it } from "vitest";
import { Dialog } from "./dialog";

afterEach(cleanup);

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
