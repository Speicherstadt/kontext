import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { markedSignature } from "@/lib/signature-html";
import { shrinkDataUri, shrinkPicture } from "./shrink";
import { SignatureInput } from "./signature-input";
import { useSignature } from "./use-signature";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

vi.mock("./shrink", async (original) => ({
  ...(await original<typeof import("./shrink")>()),
  shrinkPicture: vi.fn(async () => ({ uri: "data:image/png;base64,iVBORw0KGgo=", width: 132 })),
  shrinkDataUri: vi.fn(async () => ({
    uri: "data:image/png;base64,iVBORw0KGgo=",
    width: 132,
  })),
}));

// jsdom has no layout for ranges, and the editor measures one when it scrolls to the selection.
Range.prototype.getClientRects = () => [new DOMRect()] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "clipboard");
});

const Section = ({ start, onSaved }: { start: string; onSaved: (result: unknown) => void }) => {
  const signature = useSignature(start, "Signatur anna@weber.test");
  return (
    <>
      <SignatureInput signature={signature} filled={(html) => html.replace("[Name]", "Anna")} />
      <button type="button" onClick={() => void signature.finish().then(onSaved)}>
        Sichern
      </button>
    </>
  );
};

const setup = (start = "") => {
  const saved = vi.fn();
  render(
    <TooltipProvider>
      <ToastProvider>
        <ConfirmProvider>
          <Section start={start} onSaved={saved} />
        </ConfirmProvider>
      </ToastProvider>
    </TooltipProvider>,
  );
  const save = async () => {
    saved.mockClear();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sichern" })));
  };
  return { saved, save };
};

const source = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: /HTML-Quelltext/ });
const click = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
const preview = () =>
  screen.getByRole("region", { name: "Vorschau" }).querySelector("div > div")?.shadowRoot;
/** Der Platzhalter oder das Bild in der Vorschau; Testing Library sieht nicht in den Shadow Root. */
const inPreview = (label: string) =>
  preview()?.querySelector<HTMLElement>(`[aria-label="${label}"]`) ?? null;
const logo = () => new File(["x"], "logo.png", { type: "image/png" });

/** Ein Einfügen mit der Tastatur: `texts` je Typ, daneben ein Bild. */
const pasteEvent = (files: File[], texts: Record<string, string> = {}) =>
  Object.assign(new Event("paste", { bubbles: true, cancelable: true }), {
    clipboardData: {
      files,
      types: Object.keys(texts),
      getData: (type: string) => texts[type] ?? "",
    },
  });

const clipboardWith = (read: () => Promise<unknown[]>) =>
  Object.defineProperty(navigator, "clipboard", { value: { read }, configurable: true });

describe("SignatureInput", () => {
  it("nimmt HTML-Quelltext und zeigt ihn mit eingesetzten Platzhaltern", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), {
      target: { value: '<p style="font-family:Arial" onclick="x()">[Name]</p>' },
    });
    expect(preview()?.querySelector("p")?.textContent).toBe("Anna");
    await save();
    expect(saved).toHaveBeenCalledWith({
      html: markedSignature('<p style="font-family:Arial">[Name]</p>'),
      text: "[Name]",
    });
  });

  it("öffnet eine HTML-Signatur im Quelltext, die Bilder darin nur mit Namen", () => {
    setup(markedSignature(`<p><img src="${PNG}" alt="Logo"></p>`));
    expect(source().value).toBe('<p><img src="bild-1" alt="Logo"></p>');
    fireEvent.click(inPreview("Logo ersetzen")!);
    expect(screen.getByText(/In der Signatur, 8/)).toBeTruthy();
  });

  it("bleibt bedienbar, wenn die Bilddaten im eingefügten HTML beschädigt sind", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), {
      target: { value: '<p>Weber<img src="data:image/png;base64,iVBORw0KGgo==" alt="Logo"></p>' },
    });
    expect(inPreview("Logo einfügen")).toBeTruthy();
  });

  it("bleibt bedienbar, wenn die Daten eines Bildes abgeschnitten sind", async () => {
    setup();
    await click("HTML");
    const cut = '<p>Anna<img src="data:image/png;base64,iVBORw0KG..." alt="Logo"></p>';
    fireEvent.change(source(), { target: { value: cut } });
    expect(source().value).toBe(cut);
    expect(inPreview("Logo einfügen")).toBeTruthy();
  });

  const MISSING = '<p>Anna<img src="cid:abc" alt="Logo" width="132"></p>';
  const FILLED = markedSignature(`<p>Anna<img src="${PNG}" alt="Logo" width="132"></p>`);

  it("fragt beim Speichern nach einem Bild, das noch fehlt", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    await save();
    expect(screen.getByRole("alertdialog").textContent).toContain("Logo");
    await click("Abbrechen");
    expect(saved).toHaveBeenCalledWith(null);
  });

  it("setzt ein fehlendes Bild an seiner Stelle ein: aus einer Datei", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    fireEvent.click(inPreview("Logo einfügen")!);
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Datei wählen/ })));
    const picker = screen
      .getByRole("region", { name: "Vorschau" })
      .querySelector<HTMLInputElement>("input[type=file]")!;
    await act(async () => fireEvent.change(picker, { target: { files: [logo()] } }));
    expect(inPreview("Logo ersetzen")).toBeTruthy();
    await save();
    expect(saved).toHaveBeenCalledWith({ html: FILLED, text: "Anna" });
  });

  it("setzt ein fehlendes Bild an seiner Stelle ein: aus der Zwischenablage über das Menü", async () => {
    const getType = async () => new Blob(["x"], { type: "image/png" });
    clipboardWith(async () => [{ types: ["text/html", "image/png"], getType }]);
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    fireEvent.click(inPreview("Logo einfügen")!);
    await act(async () =>
      fireEvent.click(screen.getByRole("menuitem", { name: /Zwischenablage/ })),
    );
    await save();
    expect(saved).toHaveBeenCalledWith({ html: FILLED, text: "Anna" });
  });

  it("setzt ein fehlendes Bild an seiner Stelle ein: mit Strg+V auf dem Platzhalter", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    inPreview("Logo einfügen")!.focus();
    await act(async () => void document.body.dispatchEvent(pasteEvent([logo()])));
    await save();
    expect(saved).toHaveBeenCalledWith({ html: FILLED, text: "Anna" });
  });

  it.each([
    ["kein Bild darin ist", async () => [], /ist kein Bild/],
    ["der Browser sie nicht freigibt", () => Promise.reject(new Error("denied")), /Strg\+V/],
  ])("sagt, wenn aus der Zwischenablage nichts kommt, weil %s", async (_why, read, message) => {
    clipboardWith(read);
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    fireEvent.click(inPreview("Logo einfügen")!);
    await act(async () =>
      fireEvent.click(screen.getByRole("menuitem", { name: /Zwischenablage/ })),
    );
    expect(screen.getByText(message)).toBeTruthy();
    expect(inPreview("Logo einfügen")).toBeTruthy();
  });

  it("fügt ein Bild im Quelltext dort ein, wo man steht", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>Anna</p>" } });
    source().setSelectionRange(3, 3);
    await act(async () => void source().dispatchEvent(pasteEvent([logo()])));
    expect(source().value).toBe('<p><img src="bild-1" alt="logo" width="132">Anna</p>');
  });

  it("nimmt eine sichtbare Signatur mit Layout und Bild in den Quelltext", async () => {
    const { saved, save } = setup();
    await click("HTML");
    const html = `<table><tbody><tr><td><img src="${PNG}" alt="Logo" width="132"></td><td>Anna</td></tr></tbody></table>`;
    const event = pasteEvent([], { "text/plain": "Logo Anna", "text/html": html });
    await act(async () => void source().dispatchEvent(event));
    expect(source().value).toBe(html.replace(PNG, "bild-1"));
    await save();
    expect(saved).toHaveBeenCalledWith({ html: markedSignature(html), text: "Anna" });
  });

  it("behält neben Text aus der Zwischenablage den Text", async () => {
    setup();
    await click("HTML");
    const event = pasteEvent([logo()], { "text/plain": "Weber" });
    await act(async () => void source().dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(source().value).toBe("");
  });

  it("warnt vor dem Wechsel in den Editor, wenn er etwas verwirft", async () => {
    setup(markedSignature('<p style="font-family:Arial">Anna</p>'));
    await click("Editor");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    await click("Abbrechen");
    expect(source().value).toContain("Arial");
    await click("Editor");
    await click("Trotzdem wechseln");
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Signatur anna@weber.test" }).textContent).toBe(
        "Anna",
      ),
    );
  });

  it("behält den Platzhalter im Editor und füllt ihn dort, in seiner Breite", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    await click("Editor");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Logo einfügen" }));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: /Datei wählen/ })));
    const pickers = document.querySelectorAll<HTMLInputElement>("input[type=file]");
    await act(async () =>
      fireEvent.change(pickers[pickers.length - 1]!, { target: { files: [logo()] } }),
    );
    expect(screen.queryByRole("button", { name: "Logo einfügen" })).toBeNull();
    await save();
    const { html } = saved.mock.calls[0]![0] as { html: string };
    expect(html).toContain(`src="${PNG}"`);
    expect(html).toContain('alt="Logo"');
    expect(html).toContain('width="132"');
    expect(html).not.toContain("data-picture");
  });

  it("zeigt einen Platzhalter, wo in den Editor eingefügtes HTML ein Bild nicht mitbringt", async () => {
    const { saved, save } = setup();
    const field = screen.getByRole("textbox", { name: "Signatur anna@weber.test" });
    const html = '<p>Weber <img src="file:///C:/logo.png"></p>';
    await act(async () => void field.dispatchEvent(pasteEvent([], { "text/html": html })));
    expect(screen.getByRole("button", { name: "logo.png einfügen" })).toBeTruthy();
    await save();
    await click("Ohne fehlende Bilder speichern");
    const [result] = saved.mock.calls[0] as [{ html: string }];
    expect(result.html).toContain("Weber");
    expect(result.html).not.toMatch(/<img|file:|data-picture/);
    // Und mit Strg+V auf dem ausgewählten Platzhalter.
    fireEvent.click(screen.getByRole("button", { name: "logo.png einfügen" }));
    await act(async () => void field.dispatchEvent(pasteEvent([logo()])));
    await save();
    expect((saved.mock.calls[0] as [{ html: string }])[0].html.match(/<img/g)).toHaveLength(1);
  });

  it("nimmt aus der Zwischenablage ein Bild, neben Text aber das HTML", async () => {
    const { saved, save } = setup();
    const field = screen.getByRole("textbox", { name: "Signatur anna@weber.test" });
    const paste = async (texts: Record<string, string>) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      const file = new File(["x"], "logo.png", { type: "image/png" });
      const getData = (type: string) => texts[type] ?? "";
      Object.assign(event, {
        clipboardData: { files: [file], types: Object.keys(texts), getData },
      });
      await act(async () => void field.dispatchEvent(event));
      await save();
      return (saved.mock.calls[0]![0] as { html: string }).html;
    };
    // Word und Outlook legen neben HTML und Text ein Bild des Ganzen ab.
    const fromWord = await paste({ "text/plain": "Weber", "text/html": "<p>Weber</p>" });
    expect(fromWord).toBe("<p>Weber</p>");
    const copied = await paste({ "text/html": '<img src="https://weber.test/logo.png">' });
    expect(copied).toMatch(/<img [^>]*src="data:image\/png;base64,iVBORw0KGgo="[^>]*>/);
    expect(copied).toContain('alt="logo"');
    expect(copied).not.toContain("https://weber.test");
  });

  it.each(["png", "jpg"])(
    "verkleinert auch ein Bild, das mit HTML in den Editor eingefügt wird (image/%s)",
    async (type) => {
      const large = `data:image/${type};base64,iVBORw0KGgoAAAA=`;
      const { saved, save } = setup("<p>Anna</p>");
      const field = screen.getByRole("textbox", { name: "Signatur anna@weber.test" });
      const paste = new Event("paste", { bubbles: true, cancelable: true });
      Object.assign(paste, {
        clipboardData: {
          files: [],
          types: ["text/html"],
          getData: (type: string) => (type === "text/html" ? `<p><img src="${large}"></p>` : ""),
        },
      });
      await act(async () => void field.dispatchEvent(paste));
      await save();
      const { html } = saved.mock.calls[0]![0] as { html: string };
      expect(html).toContain(`src="${PNG}"`);
      expect(html).toContain('width="132"');
      expect(html).not.toContain(large);
    },
  );

  it("wechselt ohne Frage, wenn nichts verloren geht", async () => {
    const { saved, save } = setup("<p><strong>Anna</strong></p>");
    await click("HTML");
    expect(source().value).toBe("<p><strong>Anna</strong></p>");
    await click("Editor");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await save();
    expect(saved).toHaveBeenCalledWith({ html: "<p><strong>Anna</strong></p>", text: "Anna" });
  });

  it("speichert keine Signatur, die Stalwart nicht nähme", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: `<p>${"ü".repeat(50_000)}</p>` } });
    await save();
    expect(saved).toHaveBeenCalledWith(null);
    expect(screen.getByText(/zu groß/)).toBeTruthy();
  });

  /** Wählt eine Datei im Feld, das `accept` nennt. */
  const pick = (accept: string, file: File) => {
    const input = document.querySelector<HTMLInputElement>(
      `input[type=file][accept*="${accept}"]`,
    )!;
    return act(async () => fireEvent.change(input, { target: { files: [file] } }));
  };

  it("fragt, bevor eine HTML-Datei den Quelltext ersetzt", async () => {
    setup(markedSignature("<p>Anna</p>"));
    const file = Object.assign(new File([], "neu.htm", { type: "text/html" }), {
      arrayBuffer: async () => new TextEncoder().encode("<p>Neu</p>").buffer,
    });
    await pick("html", file);
    await click("Abbrechen");
    expect(source().value).toBe("<p>Anna</p>");
    await pick("html", file);
    await click("Ersetzen");
    await waitFor(() => expect(source().value).toBe("<p>Neu</p>"));
  });

  it("sagt, wenn ein Bild ein Format hat, das nicht geht", async () => {
    setup(markedSignature("<p>Anna</p>"));
    await pick("image/png", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));
    expect(screen.getByRole("alert").textContent).toContain("PNG, JPEG, GIF oder WebP");
  });

  /** Die Auswahl im Quelltext, wie sie React nach Tastatur oder Maus erfährt. */
  const select = (start: number, end: number) => {
    source().focus();
    source().setSelectionRange(start, end);
    fireEvent.keyUp(source());
  };
  it("fügt ein zweites Bild hinter dem ersten ein und lässt dessen Tag ganz", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>LOGO Anna</p>" } });
    select(3, 7);
    source().blur();
    await pick("image/png", logo());
    await pick("image/png", new File(["x"], "zwei.png", { type: "image/png" }));
    expect(source().value).toBe(
      '<p><img src="bild-1" alt="logo" width="132"><img src="bild-2" alt="zwei" width="132"> Anna</p>',
    );
  });

  it("fügt ein Bild nach dem Laden einer Datei nicht mitten in deren Tags ein", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>Anna</p>" } });
    select(3, 3);
    source().blur();
    const file = new File(["<table><tr><td>Neu</td></tr></table>"], "s.html", {
      type: "text/html",
    });
    await pick(".html", file);
    await click("Ersetzen");
    await waitFor(() => expect(source().value).toContain("Neu"));
    await pick("image/png", logo());
    expect(source().value).toContain("<table><tr><td>Neu</td></tr></table>");
  });

  it("lässt den Cursor nach dem Einfügen hinter dem Bild", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>Anna</p>" } });
    select(3, 3);
    await act(async () => void source().dispatchEvent(pasteEvent([logo()])));
    expect(source().value.slice(source().selectionStart)).toBe("Anna</p>");
  });

  it("behält die Auswahl und sagt es, wenn die gewählte Datei kein brauchbares Bild ist", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>LOGO Anna</p>" } });
    select(3, 7);
    source().blur();
    await pick("image/png", new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" }));
    expect(source().value).toBe("<p>LOGO Anna</p>");
    expect(screen.getByText(/kein Bild/)).toBeTruthy();
  });

  it("setzt ein Bild nur an seine Stelle, wenn mehrere gar keinen Verweis haben", async () => {
    // So kopiert der Browser gesperrte Bilder aus einer geöffneten Mail.
    const blocked = '<p><img alt="Logo" width="132"><img alt="LinkedIn" width="22"></p>';
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: blocked } });
    inPreview("LinkedIn einfügen")!.focus();
    await act(async () => void document.body.dispatchEvent(pasteEvent([logo()])));
    expect(inPreview("LinkedIn ersetzen")).toBeTruthy();
    expect(inPreview("Logo einfügen")).toBeTruthy();
    await save();
    await click("Ohne fehlende Bilder speichern");
    const [{ html }] = saved.mock.calls[0] as [{ html: string }];
    expect(html.match(/<img[^>]*>/g)).toEqual([`<img src="${PNG}" alt="LinkedIn" width="22">`]);
  });

  it("füllt im Editor den Platzhalter ohne Verweis, auf den man die Datei zieht", async () => {
    const { saved, save } = setup();
    const field = screen.getByRole("textbox", { name: "Signatur anna@weber.test" });
    const html = '<p><img alt="Logo" width="132"><img alt="LinkedIn" width="22"></p>';
    await act(async () => void field.dispatchEvent(pasteEvent([], { "text/html": html })));
    const drop = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), {
      dataTransfer: { files: [logo()], types: ["Files"], getData: () => "" },
    });
    // jsdom kennt keine Punkte auf dem Bildschirm; ProseMirror fragt vor jedem Ablegen danach.
    const { view } = (field as unknown as { editor: Editor }).editor;
    vi.spyOn(view, "posAtCoords").mockReturnValue({ pos: 1, inside: 0, affinity: 1 });
    const gap = screen.getByRole("button", { name: "LinkedIn einfügen" });
    vi.mocked(shrinkPicture).mockClear();
    await act(async () => void gap.dispatchEvent(drop));
    expect(screen.queryByRole("button", { name: "LinkedIn einfügen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Logo einfügen" })).toBeTruthy();
    // In seiner Breite, nicht in der des ersten Platzhalters.
    expect(vi.mocked(shrinkPicture).mock.calls[0]?.[1]).toBe(22);
    await save();
    await click("Ohne fehlende Bilder speichern");
    expect((saved.mock.calls[0] as [{ html: string }])[0].html).toMatch(/<img[^>]*alt="LinkedIn"/);
  });

  it("lässt den Fokus auf dem Bild, das an die Stelle des Platzhalters kam", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    inPreview("Logo einfügen")!.focus();
    await act(async () => void document.body.dispatchEvent(pasteEvent([logo()])));
    expect(inPreview("Logo ersetzen")).toBeTruthy();
    expect(preview()?.activeElement).toBe(inPreview("Logo ersetzen"));
  });

  it("setzt in der Vorschau die Datei ein, die man auf den Platzhalter zieht", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    const drop = Object.assign(
      new Event("drop", { bubbles: true, cancelable: true, composed: true }),
      { dataTransfer: { files: [logo()] } },
    );
    await act(async () => void inPreview("Logo einfügen")!.dispatchEvent(drop));
    expect(drop.defaultPrevented).toBe(true);
    await save();
    expect(saved).toHaveBeenCalledWith({ html: FILLED, text: "Anna" });
  });

  it("nimmt eine Datei auch neben dem einzigen Platzhalter und überlässt sie nie dem Browser", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    const dropped = (files: File[]) =>
      Object.assign(new Event("drop", { bubbles: true, cancelable: true, composed: true }), {
        dataTransfer: { files, types: ["Files"] },
      });
    const text = preview()!.querySelector("p")!;
    const svg = dropped([new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" })]);
    await act(async () => void text.dispatchEvent(svg));
    expect(svg.defaultPrevented).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("PNG, JPEG, GIF oder WebP");
    await act(async () => void text.dispatchEvent(dropped([logo()])));
    await save();
    expect(saved).toHaveBeenCalledWith({ html: FILLED, text: "Anna" });
  });

  it("lässt das Menü am Bild, wenn die Seite darunter rollt", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: MISSING } });
    const gap = inPreview("Logo einfügen")!;
    const at = vi
      .spyOn(gap, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(10, 300, 132, 40));
    fireEvent.click(gap);
    const anchor = document.querySelector<HTMLElement>("span[aria-haspopup=menu]")!;
    expect(anchor.style.top).toBe("300px");
    at.mockReturnValue(new DOMRect(10, 100, 132, 40));
    fireEvent.scroll(document.body);
    expect(anchor.style.top).toBe("100px");
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});

describe("Speichern, während ein Bild noch verkleinert wird", () => {
  const SMALL = { uri: PNG, width: 132 };
  /** Hält das nächste Verkleinern an, bis `done` gerufen wird. */
  const held = (shrink: typeof shrinkPicture | typeof shrinkDataUri) => {
    const { promise, resolve } = Promise.withResolvers<typeof SMALL>();
    vi.mocked(shrink as typeof shrinkPicture).mockImplementationOnce(() => promise);
    return () => act(async () => resolve(SMALL));
  };
  const savedHtml = (saved: ReturnType<typeof setup>["saved"]) =>
    (saved.mock.calls[0]?.[0] as { html: string } | undefined)?.html;

  it("nimmt eine gerade eingefügte sichtbare Signatur mit", async () => {
    const { saved, save } = setup();
    await click("HTML");
    const done = held(shrinkDataUri);
    const html = `<p>Weber<img src="${PNG}" alt="Logo"></p>`;
    await act(
      async () =>
        void source().dispatchEvent(
          pasteEvent([], { "text/html": html, "text/plain": "Weber\nBonn" }),
        ),
    );
    await save();
    await done();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(savedHtml(saved)).toBe(markedSignature(html));
  });

  it("nimmt ein gerade eingefügtes Bild im Quelltext mit", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>Anna</p>" } });
    const done = held(shrinkPicture);
    await act(async () => void source().dispatchEvent(pasteEvent([logo()])));
    await save();
    await done();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(savedHtml(saved)).toContain(PNG);
  });

  it("nimmt ein gerade eingefügtes Bild im Editor mit", async () => {
    const { saved, save } = setup("<p>Anna</p>");
    const done = held(shrinkPicture);
    const picker = document.querySelector<HTMLInputElement>("input[type=file]")!;
    await act(async () => fireEvent.change(picker, { target: { files: [logo()] } }));
    await save();
    await done();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(savedHtml(saved)).toContain(PNG);
    // The editor focuses and scrolls in the next frame; an error there would hit any later test.
    await act(() => new Promise((done) => requestAnimationFrame(done)));
  });

  it("verliert beim Wechsel in den Editor ein gerade eingefügtes Bild nicht", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: "<p>Anna</p>" } });
    const done = held(shrinkPicture);
    await act(async () => void source().dispatchEvent(pasteEvent([logo()])));
    await click("Editor");
    await done();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Editor" }).getAttribute("aria-pressed")).toBe(
        "true",
      ),
    );
    await save();
    expect(savedHtml(saved)).toContain(PNG);
  });
});
