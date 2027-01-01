/** Die Vorschau zwischen Hell und Dunkel (#744): nur die Ansicht wechselt, nie die Signatur. */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { markedSignature } from "@/lib/signature-html";
import { SignatureInput } from "./signature-input";
import { useSignature } from "./use-signature";

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("dark");
});

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SIGNATURE = `<p style="color:black;background-color:white">Weber<img src="${PNG}" alt="Logo"></p>`;

const Section = ({ start, onSaved }: { start: string; onSaved: (result: unknown) => void }) => {
  const signature = useSignature(start, "Signatur anna@weber.test");
  return (
    <>
      <SignatureInput signature={signature} />
      <button type="button" onClick={() => void signature.finish().then(onSaved)}>
        Sichern
      </button>
    </>
  );
};

const setup = (html = SIGNATURE) => {
  const saved = vi.fn();
  render(
    <TooltipProvider>
      <ToastProvider>
        <ConfirmProvider>
          <Section start={markedSignature(html)} onSaved={saved} />
        </ConfirmProvider>
      </ToastProvider>
    </TooltipProvider>,
  );
  return { saved };
};

const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => act(async () => fireEvent.click(button(name)));
const pressed = (name: string) => button(name).getAttribute("aria-pressed");
const source = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: /HTML-Quelltext/ });
const preview = () =>
  [...screen.getByRole("region", { name: "Vorschau" }).querySelectorAll("div")].find(
    (element) => element.shadowRoot,
  )!.shadowRoot!;
const colors = () => {
  const { color, backgroundColor } = preview().querySelector("p")!.style;
  return [color, backgroundColor];
};

describe("Vorschau der Signatur in Hell und Dunkel", () => {
  it("beginnt hell, auch im dunklen Design der App", () => {
    document.documentElement.classList.add("dark");
    setup();
    expect([pressed("Hell"), pressed("Dunkel")]).toEqual(["true", "false"]);
    expect(colors()).toEqual(["black", "white"]);
  });

  it("dreht dunkel die festen Farben um und lässt das Logo, wie es ist", async () => {
    setup();
    await click("Dunkel");
    expect([pressed("Hell"), pressed("Dunkel")]).toEqual(["false", "true"]);
    expect(colors()).toEqual(["rgb(255, 255, 255)", "rgb(0, 0, 0)"]);
    expect(preview().querySelector("img")?.getAttribute("src")).toBe(PNG);
    await click("Hell");
    expect(colors()).toEqual(["black", "white"]);
  });

  it("sagt dunkel dazu, dass andere Mailprogramme es anders zeigen", async () => {
    setup();
    const group = screen.getByRole("group", { name: "Vorschau anzeigen in" });
    expect(group.getAttribute("aria-describedby")).toBeNull();
    await click("Dunkel");
    const hint = document.getElementById(group.getAttribute("aria-describedby")!);
    expect(hint?.textContent).toMatch(/Andere Mailprogramme/);
    expect(within(group).getAllByRole("button")).toHaveLength(2);
  });

  it("ändert weder den Quelltext noch die gespeicherte Signatur", async () => {
    const { saved } = setup();
    const before = source().value;
    await click("Sichern");
    await click("Dunkel");
    expect(source().value).toBe(before);
    await click("Sichern");
    expect(saved).toHaveBeenCalledTimes(2);
    expect(saved.mock.calls[1]).toEqual(saved.mock.calls[0]);
    expect(saved.mock.calls[1]![0].html).toBe(markedSignature(SIGNATURE));
  });

  it("lässt Bilder und Platzhalter auch dunkel Knöpfe sein", async () => {
    setup(`${SIGNATURE}<p><img src="cid:x" alt="Siegel"></p>`);
    await click("Dunkel");
    const gap = preview().querySelector<HTMLElement>('[aria-label="Siegel einfügen"]')!;
    const logo = preview().querySelector<HTMLElement>('[aria-label="Logo ersetzen"]')!;
    expect([gap.localName, logo.getAttribute("role"), logo.tabIndex]).toEqual([
      "button",
      "button",
      0,
    ]);
    fireEvent.keyDown(logo, { key: "Enter", bubbles: true, composed: true });
    expect(screen.getByRole("menuitem", { name: "Datei wählen …" })).toBeTruthy();
  });
});
