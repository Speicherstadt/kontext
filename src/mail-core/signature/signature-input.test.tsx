import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { markedSignature } from "@/lib/signature-html";
import { SignatureInput } from "./signature-input";
import { useSignature } from "./use-signature";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

vi.mock("./shrink", () => ({
  shrinkPicture: vi.fn(async () => ({ uri: "data:image/png;base64,iVBORw0KGgo=", width: 132 })),
  shrinkDataUri: vi.fn(async () => ({
    uri: "data:image/png;base64,iVBORw0KGgo=",
    width: 132,
  })),
}));

afterEach(cleanup);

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
    expect(screen.getByText(/In der Signatur, 8/)).toBeTruthy();
  });

  it("bleibt bedienbar, wenn die Bilddaten im eingefügten HTML beschädigt sind", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), {
      target: { value: '<p>Weber<img src="data:image/png;base64,iVBORw0KGgo==" alt="Logo"></p>' },
    });
    expect(screen.getByText("Fehlt noch, bitte hochladen")).toBeTruthy();
  });

  it("bleibt bedienbar, wenn die Daten eines Bildes abgeschnitten sind", async () => {
    setup();
    await click("HTML");
    const cut = '<p>Anna<img src="data:image/png;base64,iVBORw0KG..." alt="Logo"></p>';
    fireEvent.change(source(), { target: { value: cut } });
    expect(source().value).toBe(cut);
    expect(screen.getByText("Fehlt noch, bitte hochladen")).toBeTruthy();
  });

  it("nennt ein fehlendes Bild, fragt beim Speichern und nimmt das hochgeladene", async () => {
    const { saved, save } = setup();
    await click("HTML");
    fireEvent.change(source(), { target: { value: '<p><img src="cid:abc" alt="Logo"></p>' } });
    expect(screen.getByText("Fehlt noch, bitte hochladen")).toBeTruthy();
    await save();
    await click("Abbrechen");
    expect(saved).toHaveBeenCalledWith(null);

    const picker = screen
      .getByRole("button", { name: "Logo hochladen" })
      .parentElement!.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = new File(["x"], "logo.png", { type: "image/png" });
    await act(async () => fireEvent.change(picker, { target: { files: [file] } }));
    expect(screen.getByRole("button", { name: "Logo ersetzen" })).toBeTruthy();
    await save();
    expect(saved).toHaveBeenCalledWith({
      html: markedSignature(`<p><img src="${PNG}" alt="Logo"></p>`),
      text: "",
    });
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

  it("warnt auch, wenn dabei ein noch fehlendes Bild wegfiele", async () => {
    setup();
    await click("HTML");
    fireEvent.change(source(), {
      target: { value: '<p>Anna<br><img src="cid:x" alt="Logo"></p>' },
    });
    await click("Editor");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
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
});
