import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LINK_WARNING } from "@/lib/link-check";
import { useLinkGuard } from "./link-guard";

// WCAG 2.2, SC 1.4.13: Die Statuszeile lässt sich ausblenden, ohne Zeiger oder Fokus zu bewegen.

const pressed = vi.fn();

afterEach(() => {
  cleanup();
  document.removeEventListener("keydown", pressed);
  pressed.mockClear();
  document.body.innerHTML = "";
});

const pointer = (type: string, init: MouseEventInit = {}) =>
  Object.assign(new MouseEvent(type, { bubbles: type !== "pointerleave", ...init }), {
    pointerType: "mouse",
  });

const fire = (target: EventTarget, event: Event) => act(() => void target.dispatchEvent(event));

/** Drückt Esc auf `target`; `taken`: Die Statuszeile hat die Taste für sich genommen. */
const esc = (target: EventTarget, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
    ...init,
  });
  pressed.mockClear();
  fire(target, event);
  return { taken: event.defaultPrevented && pressed.mock.calls.length === 0 };
};

/** Notizen in einem Dialog, mit zwei Links und Text; `pressed` hört wie die App auf Tasten. */
const notes = () => {
  document.body.innerHTML =
    `<button>Außerhalb</button><div role="dialog"><p>Text ` +
    `<a id="a" href="https://a.example/">Zum <b>Plan</b></a> ` +
    `<a id="b" href="https://b.example/login">https://bank.example</a></p></div>`;
  document.addEventListener("keydown", pressed);
  const root = document.querySelector("p") as HTMLElement;
  const ref = { current: root };
  const { result } = renderHook(() => useLinkGuard(ref, "Notizen", false));
  const [a, b] = root.querySelectorAll("a");
  /** Bewegt den Zeiger wie ein Browser: erst fort vom einen, dann auf das andere. */
  const moveTo = (to: Element, from?: Element) => {
    if (from) {
      fire(from, pointer("pointerout", { relatedTarget: to }));
      fire(from, pointer("pointerleave"));
    }
    fire(to, pointer("pointerover"));
  };
  return { result, root, a: a!, b: b!, moveTo, host: () => result.current.hovered?.target.host };
};

describe("Esc blendet die Statuszeile aus", () => {
  it("beim Zeigen; erst das nächste Esc erreicht die App", () => {
    const { a, moveTo, host } = notes();
    moveTo(a);
    expect(host()).toBe("a.example");
    expect(esc(document.body).taken).toBe(true);
    expect(host()).toBeUndefined();
    expect(esc(document.body).taken).toBe(false);
  });

  it("bei Tastaturfokus; erneut fokussiert erscheint sie wieder", () => {
    const { a, host } = notes();
    act(() => a.focus());
    expect(host()).toBe("a.example");
    expect(esc(a).taken).toBe(true);
    expect(host()).toBeUndefined();
    act(() => a.blur());
    act(() => a.focus());
    expect(host()).toBe("a.example");
  });

  it("lässt Esc ohne Zeile, mit Strg und andere Tasten in Ruhe", () => {
    const { a, moveTo, host } = notes();
    expect(esc(document.body).taken).toBe(false);
    moveTo(a);
    expect(esc(document.body, { ctrlKey: true }).taken).toBe(false);
    expect(esc(document.body, { key: "j" }).taken).toBe(false);
    expect(host()).toBe("a.example");
  });

  it("nimmt auch die Wiederholungen eines gehaltenen Esc", () => {
    const { a, moveTo } = notes();
    moveTo(a);
    expect(esc(document.body).taken).toBe(true);
    expect(esc(document.body, { repeat: true }).taken).toBe(true);
    expect(esc(document.body).taken).toBe(false);
  });

  it("nimmt die Wiederholungen auch bei Tastaturfokus und nach dem Verlassen des Links", () => {
    const { root, a, moveTo } = notes();
    act(() => a.focus());
    expect(esc(a).taken).toBe(true);
    expect(esc(a, { repeat: true }).taken).toBe(true);
    act(() => a.blur());
    moveTo(a);
    expect(esc(document.body).taken).toBe(true);
    moveTo(root, a);
    expect(esc(document.body, { repeat: true }).taken).toBe(true);
  });

  it("lässt ein gehaltenes Esc, das anderes schloss, die neue Zeile nicht mitnehmen", () => {
    const { a, host } = notes();
    expect(esc(document.body).taken).toBe(false);
    expect(esc(document.body, { repeat: true }).taken).toBe(false);
    act(() => a.focus());
    expect(esc(a, { repeat: true }).taken).toBe(false);
    expect(host()).toBe("a.example");
  });

  it("blendet beim Halten nur eine Zeile aus, nicht die des nächsten Links", () => {
    const { a, b, moveTo, host } = notes();
    moveTo(a);
    esc(document.body);
    moveTo(b, a);
    expect(esc(document.body, { repeat: true }).taken).toBe(true);
    expect(host()).toBe("b.example");
  });

  it("lässt das Esc einer Eingabemethode in Ruhe", () => {
    const { a, moveTo, host } = notes();
    moveTo(a);
    expect(esc(document.body, { isComposing: true }).taken).toBe(false);
    expect(host()).toBe("a.example");
  });

  it("überlässt Esc einem Menü oder einer Rückfrage über dem Link", () => {
    const { a, moveTo, host } = notes();
    moveTo(a);
    for (const role of ["menu", "listbox", "dialog", "alertdialog"]) {
      const layer = document.body.appendChild(document.createElement("div"));
      layer.setAttribute("role", role);
      layer.innerHTML = "<button>Abbrechen</button>";
      const button = layer.querySelector("button") as HTMLButtonElement;
      act(() => button.focus());
      expect(esc(button).taken, role).toBe(false);
      expect(host(), role).toBe("a.example");
      layer.remove();
    }
  });
});

describe("Esc und andere Felder", () => {
  it("schließt zuerst die offenen Vorschläge, solange man tippt (Erwähnung im Chat)", () => {
    const { a, moveTo, host } = notes();
    const field = document.body.appendChild(document.createElement("textarea"));
    const list = document.body.appendChild(document.createElement("div"));
    list.setAttribute("role", "listbox");
    moveTo(a);
    act(() => field.focus());
    expect(esc(field).taken).toBe(false);
    expect(host()).toBe("a.example");
    list.remove();
    expect(esc(field).taken).toBe(true);
    expect(host()).toBeUndefined();
  });

  it("blendet trotz offener Vorschläge aus, wenn man nicht tippt", () => {
    const { a, moveTo, host } = notes();
    document.body.appendChild(document.createElement("div")).setAttribute("role", "listbox");
    const button = document.querySelector("button") as HTMLButtonElement;
    moveTo(a);
    act(() => button.focus());
    expect(esc(button).taken).toBe(true);
    expect(host()).toBeUndefined();
  });
});

describe("Nach Esc", () => {
  it("holen Scrollen und Mausbewegung auf demselben Link die Zeile nicht zurück", () => {
    const { a, moveTo, host } = notes();
    moveTo(a);
    esc(document.body);
    fire(window, new Event("scroll"));
    fire(a, pointer("pointermove", { clientX: 5, clientY: 5 }));
    // Auf das Fette im selben Link: ein `pointerover`, ohne den Link zu verlassen.
    moveTo(a.querySelector("b")!);
    expect(host()).toBeUndefined();
  });

  it("zeigen ein anderer Link und erneutes Zeigen sie wieder", () => {
    const { root, a, b, moveTo, host } = notes();
    moveTo(a);
    esc(document.body);
    moveTo(b, a);
    expect(host()).toBe("b.example");
    moveTo(a, b);
    expect(host()).toBe("a.example");
    esc(document.body);
    moveTo(root, a);
    expect(host()).toBeUndefined();
    moveTo(a, root);
    expect(host()).toBe("a.example");
  });

  it("bleibt sie am fokussierten Link aus, auch wenn der Zeiger über andere Links wandert", () => {
    const { root, a, b, moveTo, host } = notes();
    act(() => a.focus());
    esc(a);
    moveTo(b);
    expect(host()).toBe("b.example");
    moveTo(root, b);
    expect(host()).toBeUndefined();
  });

  it("bleibt sie aus, wenn der Zeiger den zugleich fokussierten Link verlässt; neu gezeigt kommt sie", () => {
    const { root, a, moveTo, host } = notes();
    act(() => a.focus());
    moveTo(a);
    esc(a);
    moveTo(root, a);
    expect(host()).toBeUndefined();
    moveTo(a, root);
    expect(host()).toBe("a.example");
  });

  it("zeigt der Tastaturfokus sie wieder, wenn sie beim Zeigen ausgeblendet war", () => {
    const { root, a, moveTo, host } = notes();
    moveTo(a);
    esc(document.body);
    moveTo(root, a);
    act(() => a.focus());
    expect(host()).toBe("a.example");
  });

  it("bleibt sie aus, wenn sie für den Fokus stand und der Zeiger auf demselben Link ruht", () => {
    const { a, moveTo, host } = notes();
    act(() => a.focus());
    // jsdom kennt keinen ruhenden Zeiger.
    const matches = a.matches.bind(a);
    vi.spyOn(a, "matches").mockImplementation((query) => query === ":hover" || matches(query));
    esc(a);
    moveTo(a.querySelector("b")!);
    expect(host()).toBeUndefined();
  });

  it("bleiben Markierung und Rückfrage vor einem auffälligen Link", () => {
    const { result, b, moveTo } = notes();
    moveTo(b);
    esc(document.body);
    expect(b.hasAttribute(LINK_WARNING)).toBe(true);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    fire(b, click);
    expect(click.defaultPrevented).toBe(true);
    expect(result.current.pending?.href).toBe("https://b.example/login");
  });
});

describe("Esc mit dem Fokus im Frame der Mail", () => {
  /** Eine Mail im Frame mit einem Link, auf dem der Zeiger steht. */
  const mail = (href: string) => {
    const page = document.implementation.createHTMLDocument();
    page.body.innerHTML = `<a href="${href}">Plan</a>`;
    Object.defineProperty(page, "URL", { value: "about:srcdoc" });
    page.addEventListener("keydown", pressed);
    const frame = document.body.appendChild(document.createElement("iframe"));
    Object.defineProperty(frame, "contentDocument", { value: page });
    const ref = { current: frame };
    const hook = renderHook(() => useLinkGuard(ref, "<p>Mail</p>", false));
    fire(page.querySelector("a")!, pointer("pointerover"));
    return { ...hook, page, host: () => hook.result.current.hovered?.target.host };
  };

  it("blendet die Zeile aus, bevor die App die Taste bekommt", () => {
    const { page, host } = mail("https://a.example/");
    expect(host()).toBe("a.example");
    expect(esc(page.body).taken).toBe(true);
    expect(host()).toBeUndefined();
    expect(esc(page.body).taken).toBe(false);
  });

  it("blendet in einer Unterhaltung auch die Zeile einer anderen Mail aus", () => {
    const first = mail("https://a.example/");
    const second = mail("https://b.example/");
    expect([first.host(), second.host()]).toEqual(["a.example", "b.example"]);
    expect(esc(first.page.body).taken).toBe(true);
    expect([first.host(), second.host()]).toEqual([undefined, undefined]);
    expect(esc(first.page.body).taken).toBe(false);
  });

  it("nimmt Esc nicht mehr für die Zeile einer schon geschlossenen Mail", () => {
    const closed = mail("https://a.example/");
    const open = mail("https://b.example/");
    esc(open.page.body);
    fire(closed.page.querySelector("a")!, pointer("pointerout"));
    fire(closed.page.querySelector("a")!, pointer("pointerleave"));
    fire(closed.page.querySelector("a")!, pointer("pointerover"));
    expect(closed.host()).toBe("a.example");
    closed.unmount();
    expect(esc(open.page.body).taken).toBe(false);
  });
});
