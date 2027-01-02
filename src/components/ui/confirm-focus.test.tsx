/** Wo der Fokus nach der Rückfrage steht, wenn mit dem Gelöschten auch der Auslöser weg ist. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ConfirmProvider, useConfirm } from "./confirm";
import { Dialog } from "./dialog";

afterEach(() => {
  cleanup();
  pending.length = 0;
  Reflect.deleteProperty(Element.prototype, "checkVisibility");
});

/** Was nach dem Ja noch zu löschen ist: Der Server antwortet, wenn der Test es sagt (`gone`). */
const pending: (() => void)[] = [];

/** Ein Knopf, der fragt und nach dem Ja löscht. */
const Remove = ({ name, onRemoved }: { name: string; onRemoved: () => void }) => {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      onClick={async () => {
        if (await confirm({ title: `${name} löschen?`, action: "Löschen" }))
          pending.push(onRemoved);
      }}
    >
      {name} löschen
    </button>
  );
};

/** Zeilen mit je einem Feld und zwei Knöpfen; ohne Zeile verschwindet die Liste. */
const Rows = ({ names }: { names: string[] }) => {
  const [rows, setRows] = useState(names);
  if (rows.length === 0) return <p>Leer</p>;
  return (
    <ul>
      {rows.map((name) => (
        <li key={name}>
          <input type="checkbox" aria-label={`${name} auswählen`} />
          <button type="button" data-hidden={name === "Versteckt" ? "" : undefined}>
            {name} ändern
          </button>
          <Remove
            name={name}
            onRemoved={() => setRows((all) => all.filter((other) => other !== name))}
          />
        </li>
      ))}
    </ul>
  );
};

/** Eine Liste und daneben der offene Eintrag, mit dem Knopf zum Löschen (wie Chat und Kontakte). */
const Split = () => {
  const [names, setNames] = useState(["A", "B", "C"]);
  const open = names.includes("B");
  return (
    <>
      <nav>
        {names.map((name) => (
          <a key={name} href={`#${name}`} aria-current={name === "B" ? "page" : undefined}>
            {name}
          </a>
        ))}
      </nav>
      <main>
        {open ? (
          <Remove
            name="B"
            onRemoved={() => setNames((all) => all.filter((name) => name !== "B"))}
          />
        ) : null}
      </main>
    </>
  );
};

/** Zeilen, die nur eine Checkbox haben (die Kalender in der Seitenleiste), neben einer Ansicht. */
const Boxes = () => {
  const [names, setNames] = useState(["A", "B", "C"]);
  const confirm = useConfirm();
  const remove = async (name: string) => {
    if (await confirm({ title: `${name} löschen?`, action: "Löschen" }))
      pending.push(() => setNames((all) => all.filter((other) => other !== name)));
  };
  return (
    <>
      <nav>
        <a href="#woche">Woche</a>
        <a href="#monat" aria-current="page">
          Monat
        </a>
      </nav>
      <ul>
        {names.map((name) => (
          <li key={name}>
            <input
              type="checkbox"
              aria-label={name}
              onKeyDown={(event) => event.key === "Delete" && remove(name)}
            />
          </li>
        ))}
      </ul>
    </>
  );
};

/** Ein Knopf ohne Liste, der sich selbst löscht, in einer Ansicht, die stehen bleibt. */
const View = () => {
  const [there, setThere] = useState(true);
  return (
    <>
      <nav>
        <a href="#A" aria-current="page">
          A
        </a>
        <a href="#B">B</a>
      </nav>
      <main>
        {there ? <Remove name="Bild" onRemoved={() => setThere(false)} /> : null}
        <button type="button">Bild hochladen</button>
      </main>
    </>
  );
};

const page = (children: ReactNode) => render(<ConfirmProvider>{children}</ConfirmProvider>);
const button = (name: string) => screen.getByRole("button", { name });

/** Fragt, bestätigt und wartet, bis der Fokus zurück ist. */
const confirmRemoval = async (name: string) => {
  const trigger = button(`${name} löschen`);
  trigger.focus();
  fireEvent.click(trigger);
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: "Löschen" }));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
};
/** Der Server hat gelöscht; der Fokus rückt gleich danach (MutationObserver). */
const gone = async (name: string) => {
  await act(async () => pending.shift()?.());
  expect(screen.queryByRole("button", { name: `${name} löschen` })).toBeNull();
};

it("geht zum nächsten Knopf der Liste, nicht in ein Feld davor", async () => {
  page(<Rows names={["A", "B", "C"]} />);
  await confirmRemoval("B");
  await gone("B");
  expect(document.activeElement).toBe(button("C ändern"));
});

it("bleibt in einer Liste, deren Zeilen nur eine Checkbox haben", async () => {
  page(<Boxes />);
  const box = screen.getByRole("checkbox", { name: "B" });
  box.focus();
  fireEvent.keyDown(box, { key: "Delete" });
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: "Löschen" }));
  await waitFor(() => expect(document.activeElement).toBe(box));
  await act(async () => pending.shift()?.());
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "C" }));
});

it("geht am Ende der Liste zum vorigen, über die Knöpfe der eigenen Zeile hinweg", async () => {
  page(
    <>
      <Rows names={["A", "B"]} />
      <button type="button">Nach der Liste</button>
    </>,
  );
  await confirmRemoval("B");
  await gone("B");
  expect(document.activeElement).toBe(button("A löschen"));
});

it("überspringt, was nicht zu sehen ist", async () => {
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value(this: Element) {
      return !this.closest("[data-hidden]");
    },
  });
  page(<Rows names={["A", "Versteckt"]} />);
  await confirmRemoval("A");
  await gone("A");
  expect(document.activeElement).toBe(button("Versteckt löschen"));
});

it("geht aus der leeren Liste zum nächsten Knopf der Seite", async () => {
  page(
    <>
      <button type="button">Davor</button>
      <Rows names={["A"]} />
      <button type="button">Danach</button>
    </>,
  );
  await confirmRemoval("A");
  await gone("A");
  expect(document.activeElement).toBe(button("Danach"));
});

it("rückt weiter, wenn auch der Ersatz verschwindet", async () => {
  page(<Rows names={["A", "B", "C"]} />);
  await confirmRemoval("A");
  await gone("A");
  act(() => button("B ändern").closest("li")?.remove());
  await waitFor(() => expect(document.activeElement).toBe(button("C ändern")));
});

it("lässt den Fokus, wo ihn jemand inzwischen hingesetzt hat", async () => {
  page(
    <>
      <input aria-label="Suche" />
      <Rows names={["A", "B"]} />
    </>,
  );
  await confirmRemoval("A");
  act(() => screen.getByRole("textbox", { name: "Suche" }).focus());
  await gone("A");
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Suche" }));
});

it("holt den Fokus nach einem Klick ins Leere nicht zurück", async () => {
  page(<Rows names={["A", "B"]} />);
  await confirmRemoval("A");
  // Wie im Browser: Der Klick auf eine leere Stelle nimmt den Fokus weg, ohne ihn weiterzugeben.
  button("A löschen").blur();
  fireEvent.click(document.body);
  await gone("A");
  expect(document.activeElement).toBe(document.body);
});

it("rückt nach, wenn ein Tipp den Fokus stehen ließ", async () => {
  page(<Rows names={["A", "B"]} />);
  await confirmRemoval("A");
  fireEvent.click(document.body);
  await gone("A");
  expect(document.activeElement).toBe(button("B ändern"));
});

it("bleibt in dem Dialog, aus dem gefragt wurde", async () => {
  page(
    <>
      <button type="button">Dahinter</button>
      <Dialog open onOpenChange={() => {}} title="Adressbücher">
        <Rows names={["A", "B"]} />
      </Dialog>
    </>,
  );
  await confirmRemoval("A");
  await gone("A");
  expect(document.activeElement).toBe(button("B ändern"));
});

it("bleibt ohne Liste erst im Rest der Ansicht, vor den Nachbarn des offenen Eintrags", async () => {
  page(<View />);
  await confirmRemoval("Bild");
  await gone("Bild");
  expect(document.activeElement).toBe(button("Bild hochladen"));
});

it("geht aus der Ansicht des offenen Eintrags zu dessen Nachbarn in der Liste", async () => {
  page(<Split />);
  await confirmRemoval("B");
  await gone("B");
  expect(document.activeElement).toBe(screen.getByRole("link", { name: "C" }));
});

it("geht in die Liste, die am Handy erst kurz nach dem Eintrag erscheint", async () => {
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value(this: Element) {
      return !this.closest(".hidden");
    },
  });
  page(<Split />);
  const list = screen.getByRole("navigation");
  list.className = "hidden";
  await confirmRemoval("B");
  await gone("B");
  expect(document.activeElement).toBe(document.body);
  await act(async () => {
    list.className = "flex";
  });
  expect(document.activeElement).toBe(screen.getByRole("link", { name: "C" }));
});

describe("Erscheint die Liste erst nach dem Eintrag", () => {
  const removeWithHiddenList = async () => {
    Object.defineProperty(Element.prototype, "checkVisibility", {
      configurable: true,
      value(this: Element) {
        return !this.closest(".hidden");
      },
    });
    page(
      <>
        <Split />
        <input aria-label="Suchen" className="hidden" />
      </>,
    );
    const list = screen.getByRole("navigation");
    list.className = "hidden";
    await confirmRemoval("B");
    await gone("B");
    return () =>
      act(async () => {
        list.className = "flex";
      });
  };

  it("zieht der Fokus nicht um, wenn jemand inzwischen woanders ist", async () => {
    const show = await removeWithHiddenList();
    const field = screen.getByLabelText("Suchen");
    field.focus();
    await show();
    expect(document.activeElement).toBe(field);
  });

  it("zieht der Fokus nach einer Sekunde nicht mehr um", async () => {
    const show = await removeWithHiddenList();
    await new Promise((done) => setTimeout(done, 1100));
    await show();
    expect(document.activeElement).toBe(document.body);
  });
});

it("nimmt nichts in den Leisten der App, auch wenn sonst nichts mehr da ist", async () => {
  page(
    <>
      <button type="button" data-app-bar>
        Zum Inhalt springen
      </button>
      <nav data-app-bar>
        <a href="#mail">Mail</a>
      </nav>
      <Rows names={["A"]} />
    </>,
  );
  await confirmRemoval("A");
  await gone("A");
  expect(document.activeElement).toBe(document.body);
});

it("überlässt den Fokus einem Bereich, der ihn selbst weitergibt (das Schreiben einer Mail)", async () => {
  page(
    <>
      <Rows names={["A"]} />
      <div data-own-focus>
        <Rows names={["Entwurf"]} />
      </div>
    </>,
  );
  await confirmRemoval("Entwurf");
  await gone("Entwurf");
  expect(document.activeElement).toBe(document.body);
});
