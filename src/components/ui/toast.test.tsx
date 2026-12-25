import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Select } from "./select";
import { ToastProvider, useToast } from "./toast";

afterEach(cleanup);

const Show = ({ text }: { text: string }) => {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show(text)}>
      zeigen
    </button>
  );
};

const showToast = (text: string) => {
  render(
    <ToastProvider>
      <Show text={text} />
    </ToastProvider>,
  );
  act(() => screen.getByRole("button", { name: "zeigen" }).click());
  return screen.getByRole("status");
};

describe("Toast", () => {
  it("hält eine Adresse zusammen, statt sie am Bindestrich umzubrechen", () => {
    const text = "Nach „Erledigt“ in info@weber-haustechnik.test verschoben";
    const status = showToast(text);
    expect(status.textContent).toBe(text);
    const address = screen.getByText("info@weber-haustechnik.test");
    expect(address).not.toBe(status);
    expect(address.className).toContain("inline-block");
  });

  it("hält auch eine Adresse mit Umlauten ganz zusammen", () => {
    showToast("Nach „Erledigt“ in jörg@bäckerei-müller.de verschoben");
    expect(screen.getByText("jörg@bäckerei-müller.de").className).toContain("inline-block");
  });

  it("lässt einen Text ohne Adresse, wie er ist", () => {
    const status = showToast("Archiviert");
    expect(status.textContent).toBe("Archiviert");
    expect(status.querySelector("span")).toBeNull();
  });
});

type Show = ReturnType<typeof useToast>["show"];

/** Die Seite mit den Meldungen; `show` zeigt eine, wie es jede Ansicht tut. */
const Grab = ({ api }: { api: { show?: Show } }) => {
  api.show = useToast().show;
  return null;
};
const openPage = (page?: ReactNode) => {
  const api: { show?: Show } = {};
  render(
    <ToastProvider>
      <Grab api={api} />
      {page}
    </ToastProvider>,
  );
  return (...args: Parameters<Show>) => {
    const closes: ReturnType<Show>[] = [];
    act(() => void closes.push(api.show!(...args)));
    return closes[0]!;
  };
};

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = (init: KeyboardEventInit, target: Element = document.body) =>
  act(async () => void fireEvent.keyDown(target, init));
const notice = (text: string) =>
  screen.queryAllByRole("status").find((status) => status.textContent?.includes(text));
const undoButton = (text: string) => notice(text)!.querySelector("button")!;

describe("Dauer einer Meldung", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ist ohne Aktion 4 Sekunden, mit Aktion 10", async () => {
    const show = openPage();
    show("Gespeichert");
    show("Archiviert", "info", { undo: vi.fn() });
    show("Wird gesendet", "info", { action: { label: "Senden abbrechen", run: vi.fn() } });
    await wait(4000);
    expect(notice("Gespeichert")).toBeUndefined();
    await wait(5999);
    expect(notice("Archiviert")).toBeTruthy();
    expect(notice("Wird gesendet")).toBeTruthy();
    await wait(1);
    expect(screen.queryAllByRole("status")).toEqual([]);
  });

  it("bleibt die eingestellte, wo es eine gibt (Senden rückgängig)", async () => {
    const show = openPage();
    show("Mail gesendet", "info", { undo: vi.fn(), duration: 30_000 });
    await wait(29_999);
    expect(notice("Mail gesendet")).toBeTruthy();
    await wait(1);
    expect(notice("Mail gesendet")).toBeUndefined();
  });

  it("bleibt die eingestellte auch unter Maus und Fokus: danach ist die Mail unterwegs", async () => {
    const show = openPage();
    const undo = vi.fn();
    show("Mail gesendet", "info", { undo, duration: 5000 });
    fireEvent.pointerEnter(notice("Mail gesendet")!);
    act(() => undoButton("Mail gesendet").focus());
    await wait(4999);
    expect(notice("Mail gesendet")).toBeTruthy();
    await wait(1);
    expect(notice("Mail gesendet")).toBeUndefined();
    await press({ key: "z" });
    expect(undo).not.toHaveBeenCalled();
  });

  it("steht still, solange die Maus darüber ist, und läuft danach weiter", async () => {
    const show = openPage();
    show("Archiviert", "info", { undo: vi.fn() });
    await wait(7000);
    fireEvent.pointerEnter(notice("Archiviert")!);
    await wait(60_000);
    expect(notice("Archiviert")).toBeTruthy();
    fireEvent.pointerLeave(notice("Archiviert")!);
    await wait(2999);
    expect(notice("Archiviert")).toBeTruthy();
    await wait(1);
    expect(notice("Archiviert")).toBeUndefined();
  });

  it("steht still, solange der Fokus darin ist, auch wenn die Maus geht", async () => {
    const show = openPage();
    show("Archiviert", "info", { undo: vi.fn() });
    act(() => undoButton("Archiviert").focus());
    fireEvent.pointerEnter(notice("Archiviert")!);
    fireEvent.pointerLeave(notice("Archiviert")!);
    await wait(60_000);
    expect(notice("Archiviert")).toBeTruthy();
    act(() => undoButton("Archiviert").blur());
    await wait(10_000);
    expect(notice("Archiviert")).toBeUndefined();
  });

  it("hält ohne Aktion auch unter der Maus nicht", async () => {
    const show = openPage();
    show("Gespeichert");
    fireEvent.pointerEnter(notice("Gespeichert")!);
    await wait(4000);
    expect(notice("Gespeichert")).toBeUndefined();
  });

  it("sagt einmal, wenn sie weg ist, aber nicht nach „Rückgängig“ oder dem Schließen", async () => {
    const show = openPage();
    const [expired, undone, closed] = [vi.fn(), vi.fn(), vi.fn()];
    show("Erste", "info", { undo: vi.fn(), onGone: expired });
    show("Zweite", "info", { undo: vi.fn(), onGone: undone });
    const close = show("Dritte", "info", { undo: vi.fn(), onGone: closed });
    fireEvent.click(undoButton("Zweite"));
    act(() => close());
    expect(notice("Dritte")).toBeUndefined();
    await wait(10_000);
    expect(expired).toHaveBeenCalledOnce();
    expect(undone).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });
});

describe("Mehr als drei Meldungen", () => {
  it("lassen zuerst die ohne Aktion weg", () => {
    const show = openPage();
    show("Archiviert", "info", { undo: vi.fn() });
    show("Gespeichert");
    show("Kopiert");
    show("Verschoben");
    expect(screen.getAllByRole("status")).toHaveLength(3);
    expect(notice("Archiviert")).toBeTruthy();
    expect(notice("Gespeichert")).toBeUndefined();
  });

  it("nehmen nicht die weg, auf der der Fokus steht, sondern die nächste, und sagen es ihr", () => {
    const show = openPage();
    const gone = vi.fn();
    show("Erste", "info", { undo: vi.fn() });
    act(() => undoButton("Erste").focus());
    show("Zweite", "info", { undo: vi.fn(), onGone: gone });
    show("Dritte", "info", { undo: vi.fn() });
    show("Vierte", "info", { undo: vi.fn() });
    expect(notice("Erste")).toBeTruthy();
    expect(notice("Zweite")).toBeUndefined();
    expect(gone).toHaveBeenCalledOnce();
  });
});

describe("Rückgängig mit der Tastatur", () => {
  it.each([
    ["z", {}],
    ["Strg+Z", { ctrlKey: true }],
    ["Cmd+Z", { metaKey: true }],
  ])("%s nimmt zurück, was die Meldung anbietet, und nur einmal", async (_, modifiers) => {
    const undo = vi.fn();
    openPage()("Archiviert", "info", { undo });
    await press({ key: "z", ...modifiers });
    await press({ key: "z", ...modifiers });
    expect(undo).toHaveBeenCalledOnce();
    expect(notice("Archiviert")).toBeUndefined();
  });

  it("nimmt nicht noch einmal zurück, was die Schaltfläche schon zurücknahm", async () => {
    const undo = vi.fn();
    openPage()("Archiviert", "info", { undo });
    const button = undoButton("Archiviert");
    // Zwei Klicks, bevor React neu zeichnet.
    act(() => {
      button.click();
      button.click();
    });
    await press({ key: "z" });
    expect(undo).toHaveBeenCalledOnce();
  });

  it("nimmt bei mehreren die neueste zuerst; gehalten nur eine", async () => {
    const show = openPage();
    const [first, second] = [vi.fn(), vi.fn()];
    show("Erste", "info", { undo: first });
    show("Zweite", "info", { undo: second });
    show("Gespeichert");
    await press({ key: "z" });
    await press({ key: "z", repeat: true });
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    await press({ key: "z" });
    expect(first).toHaveBeenCalledOnce();
  });

  it("tut nichts mehr, wenn die Meldung weg ist, und lässt die Taste dem Browser", async () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    openPage()("Archiviert", "info", { undo });
    await wait(10_000);
    vi.useRealTimers();
    expect(fireEvent.keyDown(document.body, { key: "z", ctrlKey: true })).toBe(true);
    expect(undo).not.toHaveBeenCalled();
  });

  it("löst andere Aktionen als „Rückgängig“ nicht aus", async () => {
    const run = vi.fn();
    openPage()("Wird gesendet", "info", { action: { label: "Senden abbrechen", run } });
    await press({ key: "z" });
    await press({ key: "z", ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
    expect(notice("Wird gesendet")).toBeTruthy();
  });

  it("lässt Umschalt+Strg+Z (Wiederholen) und Alt in Ruhe", async () => {
    const undo = vi.fn();
    openPage()("Archiviert", "info", { undo });
    await press({ key: "Z", ctrlKey: true, shiftKey: true });
    await press({ key: "z", altKey: true, ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });

  it("gehört in Textfeldern dem Feld, auf Kästchen und Radios der Meldung", async () => {
    const show = openPage(
      <>
        <input aria-label="Betreff" />
        <textarea aria-label="Notiz" />
        <input type="checkbox" />
        <input type="radio" />
      </>,
    );
    const undo = vi.fn();
    show("Archiviert", "info", { undo });
    for (const field of screen.getAllByRole("textbox")) {
      await press({ key: "z" }, field);
      await press({ key: "z", ctrlKey: true }, field);
    }
    expect(undo).not.toHaveBeenCalled();
    await press({ key: "z" }, screen.getByRole("checkbox"));
    show("Verschoben", "info", { undo });
    await press({ key: "z", ctrlKey: true }, screen.getByRole("radio"));
    expect(undo).toHaveBeenCalledTimes(2);
  });

  it("lässt `z` einer Auswahl mit Fokus, die damit zum Eintrag springt; Strg+Z nimmt zurück", async () => {
    const [undo, change] = [vi.fn(), vi.fn()];
    const options = ["Anna", "Zoe"].map((name) => ({ value: name, label: name }));
    openPage(<Select value="Anna" onValueChange={change} options={options} />)(
      "Archiviert",
      "info",
      { undo },
    );
    const select = screen.getByRole("combobox");
    await press({ key: "z" }, select);
    expect(change).toHaveBeenCalledWith("Zoe");
    expect(undo).not.toHaveBeenCalled();
    await press({ key: "z", ctrlKey: true }, select);
    expect(undo).toHaveBeenCalledOnce();
  });

  it.each(["dialog", "alertdialog", "menu", "listbox"])(
    "ruht, solange etwas mit der Rolle %s offen ist",
    async (role) => {
      const undo = vi.fn();
      openPage(<div role={role} />)("Archiviert", "info", { undo });
      await press({ key: "z" });
      await press({ key: "z", ctrlKey: true });
      expect(undo).not.toHaveBeenCalled();
      expect(notice("Archiviert")).toBeTruthy();
    },
  );

  it("meldet, wenn „Rückgängig“ scheitert, sofort oder später", async () => {
    const show = openPage();
    show("Archiviert", "info", { undo: () => Promise.reject(new Error("Keine Rechte")) });
    await press({ key: "z" });
    expect(screen.getByRole("alert").textContent).toContain("Keine Rechte");
  });
});

describe("Für Screenreader", () => {
  it("nennt die Meldung die Tasten für „Rückgängig“", () => {
    openPage()("Archiviert", "info", { undo: vi.fn() });
    expect(notice("Archiviert")!.textContent).toContain("Strg+Z");
    expect(undoButton("Archiviert").textContent).toBe("Rückgängig");
  });

  it("nennt sie bei einer anderen Aktion, wo die Schaltfläche steht, und keine Taste", () => {
    openPage()("Wird gesendet", "info", { action: { label: "Senden abbrechen", run: vi.fn() } });
    expect(notice("Wird gesendet")!.textContent).toContain("am Ende der Seite");
    expect(notice("Wird gesendet")!.textContent).not.toContain("Strg");
  });
});
