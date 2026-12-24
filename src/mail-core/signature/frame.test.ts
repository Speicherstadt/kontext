import { describe, expect, it } from "vitest";
import { showSignature } from "./frame";

/** Die Selektoren der Stile im Shadow Root, ohne die für den Rahmen selbst (`:host`). */
const selectors = (root: ShadowRoot) =>
  [...root.querySelector("style")!.textContent!.matchAll(/([^{}]+)\{/g)]
    .map(([, selector]) => selector!.trim())
    .filter((selector) => !selector.startsWith(":host"));

describe("showSignature", () => {
  it("legt keine eigene Schrift, Farbe oder Abstände auf Blöcke aus der Signatur", () => {
    const host = document.createElement("div");
    showSignature(
      host,
      '<table><tbody><tr><td style="font:11px Arial;color:red"><div id="innen">Weber</div></td></tr></tbody></table>',
    );
    const root = host.shadowRoot!;
    const inner = root.querySelector("#innen")!;
    expect(selectors(root).filter((selector) => inner.matches(selector))).toEqual([]);
  });

  it("ist beim Weiterspringen mit Tab kein Halt: Links darin tun nichts", () => {
    const host = document.createElement("div");
    showSignature(host, '<p><a href="tel:4711">4711</a> <b tabindex="0">Weber</b></p>');
    const stops = [...host.shadowRoot!.querySelectorAll<HTMLElement>("a, b")];
    expect(stops.map((stop) => stop.tabIndex)).toEqual([-1, -1]);
  });
});
