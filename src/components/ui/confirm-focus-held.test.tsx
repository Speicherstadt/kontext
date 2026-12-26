/** Was die Rückfrage mit dem Fokus nicht tun darf: etwas auslösen, dem Dialog darum vorgreifen. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { ConfirmProvider, useConfirm } from "./confirm";
import { Dialog } from "./dialog";

afterEach(cleanup);

/** Zeilen mit einem Knopf, der nach der Rückfrage sofort löscht. */
const Rows = () => {
  const [names, setNames] = useState(["A", "B"]);
  const confirm = useConfirm();
  const remove = async (name: string) => {
    if (await confirm({ title: `${name} löschen?`, action: "Löschen" }))
      setNames((all) => all.filter((other) => other !== name));
  };
  return (
    <ul>
      {names.map((name) => (
        <li key={name}>
          <button type="button" onClick={() => remove(name)}>
            {name} löschen
          </button>
        </li>
      ))}
    </ul>
  );
};

/** Ein Dialog mit den Zeilen, über einer Seite mit einem Link nach seinem Knopf. */
const Page = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Adressbücher
      </button>
      <a href="#letzter">Letzter Kontakt</a>
      <Dialog open={open} onOpenChange={setOpen} title="Adressbücher">
        <Rows />
      </Dialog>
    </>
  );
};

const button = (name: string) => screen.getByRole("button", { name });

/** Fragt nach `name` und antwortet mit dem Knopf `answer`. */
const ask = async (name: string, answer: string) => {
  const trigger = button(`${name} löschen`);
  trigger.focus();
  fireEvent.click(trigger);
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: answer }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
};

/** Ob der Browser mit dem Tastendruck noch etwas täte, etwa den Knopf drücken. */
const acts = (key: string, repeat: boolean) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, repeat });

it("löst mit der noch gehaltenen Taste nichts am Ersatz aus, mit dem nächsten Druck schon", async () => {
  render(
    <ConfirmProvider>
      <Rows />
    </ConfirmProvider>,
  );
  await ask("B", "Löschen");
  await waitFor(() => expect(document.activeElement).toBe(button("A löschen")));
  expect(acts("Enter", true)).toBe(false);
  expect(acts("Enter", true)).toBe(false);
  fireEvent.keyUp(button("A löschen"), { key: "Enter" });
  expect(acts("Enter", false)).toBe(true);
  expect(acts("Enter", true)).toBe(true);
});

it.each(["Abbrechen", "Löschen"])(
  "springt nach „%s“ nicht in die Seite dahinter, wenn der Dialog darum schließt",
  async (answer) => {
    render(
      <ConfirmProvider>
        <Page />
      </ConfirmProvider>,
    );
    button("Adressbücher").focus();
    fireEvent.click(button("Adressbücher"));
    await screen.findByRole("dialog");
    await ask("B", answer);
    const kept = answer === "Löschen" ? "A löschen" : "B löschen";
    await waitFor(() => expect(document.activeElement).toBe(button(kept)));
    const focused: (string | null)[] = [];
    const note = (event: FocusEvent) => focused.push((event.target as HTMLElement).textContent);
    document.addEventListener("focusin", note);
    await act(async () => fireEvent.keyDown(button(kept), { key: "Escape" }));
    await waitFor(() => expect(document.activeElement).toBe(button("Adressbücher")));
    document.removeEventListener("focusin", note);
    expect(focused).toEqual(["Adressbücher"]);
  },
);
