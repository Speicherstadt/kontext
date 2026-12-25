/** Der Fokus nach dem Löschen, wenn die Einträge in Gruppen stehen: je Gruppe eine eigene Liste. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { ConfirmProvider, useConfirm } from "./confirm";

afterEach(cleanup);

const GROUPS = { Heute: ["Baubesprechung"], Woche: ["Angebot", "Abfluss"], Ohne: ["Zaun"] };
/** Der Server hat gelöscht. */
let gone = () => {};

/**
 * Wie Aufgaben (nach Fälligkeit) und Kontakte (nach Buchstaben): die Ansichten in der Seitenleiste,
 * die Gruppen und daneben der offene Eintrag. Ohne `opened` löscht ein Knopf in der Zeile, und
 * daneben ist ein anderer Eintrag offen.
 */
const Page = ({ opened }: { opened?: string }) => {
  const [deleted, setDeleted] = useState<string[]>([]);
  const confirm = useConfirm();
  const remove = async (name: string) => {
    if (await confirm({ title: `${name} löschen?`, action: "Löschen" }))
      gone = () => setDeleted((all) => [...all, name]);
  };
  return (
    <>
      <nav aria-label="Apps" data-app-bar>
        <a href="#aufgaben" aria-current="page">
          Aufgaben
        </a>
      </nav>
      <nav aria-label="Ansichten">
        <a href="#meine" aria-current="page">
          Meine
        </a>
        <a href="#heute">Ansicht Heute</a>
      </nav>
      <section>
        {Object.entries(GROUPS).map(([group, names]) => {
          const left = names.filter((name) => !deleted.includes(name));
          return left.length ? (
            <ul key={group} aria-label={group}>
              {left.map((name) => (
                <li key={name}>
                  <a href={`#${name}`} aria-current={name === opened ? "true" : undefined}>
                    {name}
                  </a>
                  {opened ? null : (
                    <button type="button" onClick={() => remove(name)}>
                      {name} löschen
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null;
        })}
      </section>
      <main>
        {opened && !deleted.includes(opened) ? (
          <button type="button" onClick={() => remove(opened)}>
            {opened} löschen
          </button>
        ) : null}
        {opened ? null : <button type="button">Anderen Eintrag bearbeiten</button>}
      </main>
    </>
  );
};

/** Löscht `name` und gibt den Text dessen zurück, was danach den Fokus hat. */
const focusAfterRemoving = async (name: string, opened?: string) => {
  render(
    <ConfirmProvider>
      <Page opened={opened} />
    </ConfirmProvider>,
  );
  const trigger = screen.getByRole("button", { name: `${name} löschen` });
  trigger.focus();
  fireEvent.click(trigger);
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: "Löschen" }));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  await act(async () => gone());
  return document.activeElement?.textContent;
};

it("geht nach dem einzigen Eintrag einer Gruppe in die nächste, nicht in die Seitenleiste", async () => {
  expect(await focusAfterRemoving("Baubesprechung")).toBe("Angebot");
});

it("geht vom offenen einzigen Eintrag einer Gruppe in die nächste, nicht in die Ansichten", async () => {
  expect(await focusAfterRemoving("Baubesprechung", "Baubesprechung")).toBe("Angebot");
});

it("geht vom offenen Eintrag zum nächsten seiner Gruppe, nicht zur markierten Ansicht", async () => {
  expect(await focusAfterRemoving("Angebot", "Angebot")).toBe("Abfluss");
});

it("geht nach dem einzigen Eintrag der letzten Gruppe zum vorigen, nicht in die Ansicht daneben", async () => {
  expect(await focusAfterRemoving("Zaun")).toBe("Abfluss löschen");
});
