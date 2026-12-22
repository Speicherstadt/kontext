import { act, cleanup, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkWarningStyle } from "@/lib/html";
import { LINK_WARNING } from "@/lib/link-check";
import { markLinks, useLinkGuard, watchLinks, watchMenu } from "./link-guard";
import { type Box, type Hovered, LinkStatus, placeLine } from "./link-status";

// Die Einschätzung eines Links scheitert an dieser einen Adresse; jede andere liest sie wie sonst.
vi.mock("@/lib/link-check", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/link-check")>();
  return {
    ...actual,
    inspectLink: (href: string, text: string) => {
      if (href === "https://unlesbar.example/") throw new Error("nicht einzuschätzen");
      return actual.inspectLink(href, text);
    },
  };
});

const target = { before: "https://", host: "portal.example", after: "/", warning: null };

/**
 * Die Mail von x 100 bis 800; die Zeile, 200 breit, unten im Fenster von y 860 bis 888. Ein Link
 * hat ein Stück je Zeile, über die er umbricht.
 */
const at = (...pieces: Box[]): Hovered => ({ target, left: 100, width: 700, pieces });
const line = { left: 100, right: 300, top: 860, bottom: 888 };

/** Die Seite, auf der die Zeile steht. */
const side = (hovered: Hovered, at: Box) => placeLine(hovered, at).side;

describe("placeLine: nach rechts", () => {
  it("bleibt links, solange sie den Link nicht verdeckt", () => {
    expect(side(at({ left: 120, right: 160, top: 400, bottom: 420 }), line)).toBe("left");
    expect(side(at({ left: 400, right: 440, top: 870, bottom: 889 }), line)).toBe("left");
  });

  it("weicht nach rechts aus, wenn sie links einen Link in der untersten Zeile verdeckt", () => {
    expect(side(at({ left: 120, right: 160, top: 870, bottom: 889 }), line)).toBe("right");
  });

  it("bleibt links, wenn der Link auch rechts darunter läge", () => {
    expect(side(at({ left: 100, right: 800, top: 870, bottom: 910 }), line)).toBe("left");
  });

  it("weicht mit einem langen Ziel nach rechts aus und wird so schmal wie der Platz dort", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    const hier = at({ left: 120, right: 160, top: 870, bottom: 889 });
    expect(placeLine(hier, long)).toEqual({ side: "right", maxWidth: 632 });
  });

  it("bleibt links, wenn rechts weniger als ein Drittel der Mail frei ist", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    // 700 / 3 ≈ 233; rechts frei sind, ohne die 8 px Abstand zum Link, 192 und 242.
    expect(side(at({ left: 120, right: 600, top: 870, bottom: 889 }), long)).toBe("left");
    expect(side(at({ left: 120, right: 550, top: 870, bottom: 889 }), long)).toBe("right");
  });

  it("weicht wie bisher aus, wenn die ganze Zeile rechts Platz hat", () => {
    // Frei rechts 220: weniger als ein Drittel, aber genug für die Zeile (200).
    expect(side(at({ left: 250, right: 580, top: 870, bottom: 889 }), line)).toBe("right");
  });

  it("liest die Seiten eines DOMRect, das sich nicht mit ... kopieren lässt", () => {
    expect(
      side(at({ left: 120, right: 160, top: 870, bottom: 889 }), new DOMRect(100, 860, 200, 28)),
    ).toBe("right");
  });
});

describe("placeLine", () => {
  const long = { left: 100, right: 800, top: 860, bottom: 888 };

  it("steht links in voller Breite, solange sie den Link nicht verdeckt", () => {
    expect(placeLine(at({ left: 120, right: 160, top: 400, bottom: 420 }), long)).toEqual({
      side: "left",
      left: 100,
      maxWidth: 700,
    });
  });

  it("weicht nach rechts aus und wird so schmal wie der Platz dort", () => {
    expect(placeLine(at({ left: 120, right: 160, top: 870, bottom: 889 }), long)).toEqual({
      side: "right",
      maxWidth: 632,
    });
  });

  it("kürzt sich links auf den Platz vor einem kurzen Link rechts in der untersten Zeile", () => {
    // Rechts frei: 800 - 780 - 8 = 12; links frei: 740 - 100 - 8 = 632.
    expect(placeLine(at({ left: 740, right: 780, top: 870, bottom: 889 }), long)).toEqual({
      side: "left",
      left: 100,
      maxWidth: 632,
    });
  });

  it("bleibt links in voller Breite, wenn weder links noch rechts ein Drittel frei ist", () => {
    // Entscheidung in #479: teilweise Überdeckung statt Sprung an den oberen Rand.
    // 700 / 3 ≈ 233; links frei 192, rechts frei 192.
    expect(placeLine(at({ left: 300, right: 600, top: 870, bottom: 889 }), long)).toEqual({
      side: "left",
      left: 100,
      maxWidth: 700,
    });
    expect(placeLine(at({ left: 100, right: 800, top: 870, bottom: 910 }), long)).toEqual({
      side: "left",
      left: 100,
      maxWidth: 700,
    });
  });
});

describe("placeLine: umbrochener Link (#505)", () => {
  const long = { left: 100, right: 800, top: 860, bottom: 888 };
  // Das Ende links in der untersten Zeile, der Anfang rechts in der Zeile darüber.
  const end = { left: 100, right: 414, top: 870, bottom: 889 };

  it("zählt nur die Stücke in der Höhe der Zeile und weicht nach rechts aus", () => {
    // Der Anfang liegt über der Zeile; rechts neben dem Ende frei: 800 - 414 - 8 = 378.
    expect(placeLine(at({ left: 769, right: 786, top: 830, bottom: 849 }, end), long)).toEqual({
      side: "right",
      maxWidth: 378,
    });
  });

  it("steht zwischen den Stücken, wenn beide in der Höhe der Zeile liegen", () => {
    // Rechts frei 6, links 0; dazwischen 769 - 414 - 2 × 8 = 339, mehr als ein Drittel.
    expect(placeLine(at({ left: 769, right: 786, top: 851, bottom: 870 }, end), long)).toEqual({
      side: "left",
      left: 422,
      maxWidth: 339,
    });
  });

  it("bleibt links in voller Breite, wenn kein Stück unter ihr liegt", () => {
    // Nur der Anfang rechts reicht in die Höhe der Zeile, die links 200 breit bleibt.
    const short = { left: 100, right: 300, top: 860, bottom: 888 };
    expect(
      placeLine(
        at({ left: 769, right: 786, top: 851, bottom: 870 }, { ...end, top: 890, bottom: 909 }),
        short,
      ),
    ).toEqual({ side: "left", left: 100, maxWidth: 700 });
  });

  it("weicht bei einem Link über drei Zeilen nicht über das breite Mittelstück aus", () => {
    // Mitte und Ende beginnen beide am linken Rand; die Mitte reicht bis 797 und liegt wie das
    // Ende in der Höhe der Zeile. Rechts von ihr bleibt nichts frei: Die Zeile bleibt links (#479).
    const pieces = [
      { left: 520, right: 798, top: 820, bottom: 837 },
      { left: 100, right: 797, top: 845, bottom: 862 },
      { left: 100, right: 240, top: 870, bottom: 887 },
    ];
    expect(placeLine(at(...pieces), long)).toEqual({ side: "left", left: 100, maxWidth: 700 });
  });
});

describe("LinkStatus", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** Wo die Zeile steht: links ihre linke Kante, rechts ihr Abstand zum rechten Fensterrand. */
  const place = (element: HTMLElement) => ({
    left: element.style.left,
    right: element.style.right,
    maxWidth: element.style.maxWidth,
  });

  /** Die Zeile hängt direkt im body (createPortal), hinter dem Container des Tests. */
  const line = () => document.body.lastElementChild as HTMLElement;

  // Ein Dialog ist mit `translate` zentriert und wird so zum Bezug von `fixed`: In ihm stünde die
  // Zeile nach Fensterkoordinaten zu weit rechts, der Dialog bekäme einen Scrollbalken und hüpfte.
  it("steht direkt im body, nicht im Dialog, der die Notizen zeigt", () => {
    const { container } = render(
      createElement(
        "div",
        { style: { transform: "translate(-50%, -50%)" } },
        createElement(LinkStatus, {
          hovered: at({ left: 120, right: 160, top: 400, bottom: 420 }),
        }),
      ),
    );
    expect(line().parentElement).toBe(document.body);
    expect(line().getAttribute("aria-hidden")).toBe("true");
    expect(container.contains(line())).toBe(false);
  });

  it("misst ein neues Ziel links, nachdem sie für das vorige rechts stand", () => {
    // jsdom zeichnet nicht: Die Zeile steht links unter der Mail, wie in `line` oben.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 860, 200, 28),
    );
    const bottom = at({ left: 120, right: 160, top: 870, bottom: 889 });
    const { rerender } = render(createElement(LinkStatus, { hovered: bottom }));
    expect(place(line()).maxWidth).toBe("632px");

    rerender(
      createElement(LinkStatus, { hovered: at({ left: 120, right: 160, top: 400, bottom: 420 }) }),
    );
    expect(place(line())).toEqual({ left: "100px", right: "", maxWidth: "700px" });
  });

  it("steht zwischen den Stücken eines umbrochenen Links (#505)", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 860, 700, 28),
    );
    const wrapped = at(
      { left: 769, right: 786, top: 851, bottom: 870 },
      { left: 100, right: 414, top: 870, bottom: 889 },
    );
    render(createElement(LinkStatus, { hovered: wrapped }));
    expect(place(line())).toEqual({
      left: "422px",
      right: "",
      maxWidth: "339px",
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
});

/** A mail's page with one link, watched as the frame's document is; the frame sits at 100/50. */
const ORDINARY = `<a href="https://portal.example/rechnung">Rechnung ansehen</a>`;
/** Its text shows another domain than it leads to. */
const SUSPICIOUS = `<a href="https://b.example/login">https://a.example</a>`;

const watched = (html = ORDINARY) => {
  const page = document.implementation.createHTMLDocument("Mail");
  page.body.innerHTML = `<p>${html}</p>`;
  const setMenu = vi.fn();
  const frame = { getBoundingClientRect: () => ({ left: 100, top: 50 }) } as HTMLIFrameElement;
  watchMenu(page, frame, setMenu);
  const link = page.querySelector("a") as HTMLAnchorElement;
  return { link, setMenu };
};

const pointer = (type: string, pointerType: string, init: MouseEventInit = {}) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
};

describe("watchMenu", () => {
  it("opens the link's menu on a right-click, at the pointer in the window", () => {
    const { link, setMenu } = watched();
    const click = pointer("contextmenu", "mouse", { clientX: 20, clientY: 10, button: 2 });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(setMenu).toHaveBeenLastCalledWith(
      expect.objectContaining({
        href: "https://portal.example/rechnung",
        place: { x: 120, y: 60, fromKeyboard: false },
      }),
    );
  });

  it("leaves a long press to the system, though Safari on an iPad names no finger", () => {
    const { link, setMenu } = watched();
    link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
    const press = pointer("contextmenu", "mouse", { clientX: 20, clientY: 10 });
    link.dispatchEvent(press);

    expect(press.defaultPrevented).toBe(false);
    expect(setMenu).not.toHaveBeenCalledWith(expect.objectContaining({ href: expect.any(String) }));
  });

  it("keeps the system's menu from a long press on a suspicious link, and opens none", () => {
    for (const pointerType of ["touch", "mouse"]) {
      // "mouse": Safari on an iPad, after a finger pressed.
      const { link, setMenu } = watched(SUSPICIOUS);
      link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
      const press = pointer("contextmenu", pointerType, { clientX: 20, clientY: 10 });
      link.dispatchEvent(press);

      expect(press.defaultPrevented).toBe(true);
      expect(setMenu).not.toHaveBeenCalledWith(
        expect.objectContaining({ href: expect.any(String) }),
      );
    }
  });

  it("opens the menu of a suspicious link from the keyboard after a finger's tap", () => {
    const { link, setMenu } = watched(SUSPICIOUS);
    link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
    const key = pointer("contextmenu", "", { clientX: 20, clientY: 10, button: -1 });
    link.dispatchEvent(key);

    expect(key.defaultPrevented).toBe(true);
    expect(setMenu).toHaveBeenLastCalledWith(
      expect.objectContaining({ href: "https://b.example/login" }),
    );
  });

  it("opens from the keyboard after a finger's tap", () => {
    const { link, setMenu } = watched();
    link.dispatchEvent(pointer("pointerdown", "touch", { clientX: 20, clientY: 10 }));
    const key = pointer("contextmenu", "", { clientX: 20, clientY: 10, button: -1 });
    link.dispatchEvent(key);

    expect(key.defaultPrevented).toBe(true);
    expect(setMenu).toHaveBeenLastCalledWith(expect.objectContaining({ href: expect.any(String) }));
  });
});

/** Die Seite einer Mail mit diesen Links. */
const mailWith = (html: string) => {
  const page = document.implementation.createHTMLDocument("Mail");
  page.body.innerHTML = `<p>${html}</p>`;
  return page;
};

/** Ein Link, dessen Text eine andere Domain zeigt als sein Ziel. */
const suspicious = (id: string) =>
  `<a id="${id}" href="https://b.example/login">https://a.example</a>`;
/** Ein Link, an dem die Einschätzung scheitert (siehe `vi.mock` oben). */
const UNREADABLE = `<a id="unlesbar" href="https://unlesbar.example/">Hier</a>`;

const markedIds = (page: Document) =>
  [...page.querySelectorAll(`[${LINK_WARNING}]`)].map((link) => link.id);

const click = (link: Element | null) => {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  link?.dispatchEvent(event);
  return event;
};

describe("markLinks", () => {
  it("prüft jeden Link für sich: Einer, der sich nicht einschätzen lässt, gilt als auffällig", () => {
    const page = mailWith(
      `${suspicious("davor")}${UNREADABLE}${suspicious("danach")}<a id="gut" href="https://portal.example/">Portal</a>`,
    );
    markLinks(page, linkWarningStyle(false));

    expect(markedIds(page)).toEqual(["davor", "unlesbar", "danach"]);
    expect(page.getElementById("unlesbar")?.getAttribute("aria-description")).toBe(
      "Der Link führt zu unlesbar.example",
    );
  });

  it("markiert die übrigen Links, wenn sich einer nicht markieren lässt", () => {
    const page = mailWith(`${suspicious("erster")}${suspicious("zweiter")}`);
    const first = page.getElementById("erster") as HTMLElement;
    vi.spyOn(first, "setAttribute").mockImplementation(() => {
      throw new Error("nicht zu markieren");
    });
    markLinks(page, linkWarningStyle(false));

    expect(markedIds(page)).toEqual(["zweiter"]);
  });
});

describe("markLinks: der Text eines Links", () => {
  /** Eine Mail im Dokument der Seite; anders als `mailWith` hat sie ein Fenster. */
  const shownMail = (html: string) => {
    document.body.innerHTML = `<p>${html}</p>`;
    return document;
  };
  const HIDDEN = `<a id="teils" href="https://b.example/">https://a.example<span hidden> Hier</span></a>`;
  const PLAIN = `<a id="gut" href="https://portal.example/">Portal</a>`;

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "checkVisibility");
  });

  it("liest ohne checkVisibility den ganzen Text und fragt nur bei auffälligen Links", () => {
    expect("checkVisibility" in Element.prototype).toBe(false);
    markLinks(shownMail(`${PLAIN}${suspicious("anders")}`), linkWarningStyle(false));
    expect(markedIds(document)).toEqual(["anders"]);
  });

  it("zählt mit checkVisibility nur den sichtbaren Text", () => {
    Object.defineProperty(Element.prototype, "checkVisibility", {
      configurable: true,
      value(this: Element) {
        return !this.closest("[hidden]");
      },
    });
    document.body.style.fontSize = "16px";
    markLinks(shownMail(`${PLAIN}${HIDDEN}`), linkWarningStyle(false));
    expect(markedIds(document)).toEqual(["teils"]);
  });
});

describe("markLinks: die Reihenfolge im Text eines Links", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  /** Der erste Link einer Mail, nachdem sie geprüft ist. */
  const settled = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    markLinks(document, linkWarningStyle(false));
    return document.querySelector("a") as HTMLElement;
  };
  const link = (text: string, href = "https://b.example/") => `<a href="${href}">${text}</a>`;

  it("zeigt einen Linktext in der Reihenfolge, in der er geprüft wird", () => {
    // Ein RLO kehrt um, was folgt; mit einem RLM wechseln Teile in einem Absatz von rechts nach links die Plätze.
    expect(settled(link("\u202eelpmaxe.a/x")).textContent).toBe("elpmaxe.a/x");
    expect(settled(link("\u2067b.example/\u200fa.example\u2069")).textContent).toBe(
      "b.example/a.example",
    );
    // Punkt und Leerraum zählen wie in der Prüfung: „。“ ist einer, unsichtbare Zeichen am Ende nicht.
    expect(settled(link("\u2067b。example/\u200fa。example\u2069")).textContent).toBe(
      "b。example/a。example",
    );
    expect(settled(link("\u2067b.example/\u200fa.example \u200b\u2069")).textContent).toBe(
      "b.example/a.example \u200b",
    );
    // Mit Leerraum ist es eine Adresse, wenn Doppelpunkt und zwei Schrägstriche darin stehen.
    expect(settled(link("https://b.example/ \u200fa.example")).textContent).toBe(
      "https://b.example/ a.example",
    );
    expect(settled(link("<b>\u202e</b><i>elpmaxe.a/x</i>")).textContent).toBe("elpmaxe.a/x");
    expect(settled(link("\u202dאב.example\u202c")).textContent).toBe("אב.example\u202c");
  });

  it("ordnet einen Linktext auch mit <bdo> oder unicode-bidi nicht um", () => {
    for (const inner of [
      `<bdo dir="rtl">elpmaxe.a/x</bdo>`,
      `<span style="unicode-bidi: bidi-override; direction: rtl">elpmaxe.a/x</span>`,
    ])
      expect(getComputedStyle(settled(link(inner)).firstElementChild!).unicodeBidi).toBe("normal");
    // In einem Absatz von rechts nach links stünde der zweite Teil sonst vor dem ersten.
    const part = settled(`<p dir="rtl">${link(`b.example/<span dir="ltr">a.example</span>`)}</p>`);
    expect(getComputedStyle(part.firstElementChild!).unicodeBidi).toBe("normal");
  });

  it("stellt einen Link für sich, wenn der Text davor umordnet", () => {
    for (const html of [
      `<p>\u202e ${link("https://b.example/")}</p>`,
      `<p><span>\u202e</span><b>${link("https://b.example/")}</b></p>`,
      `<p><bdo dir="rtl">${link("https://b.example/")}</bdo></p>`,
      `<p style="unicode-bidi: bidi-override; direction: rtl">${link("https://b.example/")}</p>`,
    ]) {
      const { unicodeBidi, display } = settled(html).style;
      expect([unicodeBidi, display], html).toEqual(["isolate", "inline-block"]);
    }
  });

  it("lässt einem Knopf nach solchem Text seine Breite", () => {
    const button = `<a href="https://b.example/" style="display: block">Zur Rechnung</a>`;
    expect(settled(`<p>\u202e ${button}</p>`).style.display).toBe("block");
  });

  it("lässt die Links jeder anderen Mail, wie sie sind", () => {
    for (const html of [
      `<p>شكرا ${link("https://portal.example/\u200e", "https://portal.example/")} مرحبا</p>`,
      `<p dir="rtl">\u2067שלום ${link("\u2068אבי\u2069 שיתף קובץ")}\u2069</p>`,
      `<p dir="rtl">${link("\u202awww.b.example\u202c")}</p>`,
      `<p dir="rtl">${link("Microsoft\u200f Office")} ${link("חשבונית\u200f.pdf")}</p>`,
      // Ein Datum hat keine Buchstaben, ein Satz mit Punkt oder Doppelpunkt Leerraum: keine Adressen.
      `<p dir="rtl">${link("12\u200f.3\u200f.2024")} ${link("Office 2.0\u200f: Download")}</p>`,
      // Eine Telefonnummer aus dem Adressbuch bringt LRO und PDF mit; ohne sie stünde sie verkehrt herum.
      `<p dir="rtl">${link("חייגו \u202d+49 (30) 123-456\u202c")}</p>`,
      `<p dir="rtl">${link("اتصل \u202d030 123456\u202c")}</p>`,
      `<p>\u202d030 123456\u202c ${link("Kontakt")}</p>`,
      `<p>\u202e</p><p>${link("Kontakt")}</p>`,
      `<p>${link("\u202d030 123456\u202c")}</p>`,
      `<p>\u202e${link("\u202eed.amrif@ofni", "mailto:info@firma.example")}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">https://b.example/</span>`)}</p>`,
      `<p dir="rtl">${link(`קובץ <span dir="ltr">Plan.pdf</span>`)}</p>`,
      `<p>${link(`<img alt=""><div>Zur Rechnung\u034f</div>`)}</p>`,
    ]) {
      settled(html);
      const [shown, given] = [document.body.innerHTML, document.createElement("body")];
      given.innerHTML = html;
      expect(shown).toBe(given.innerHTML);
    }
  });
});

describe("watchLinks", () => {
  it("fragt vor einem Link nach, der sich nicht einschätzen lässt, und zeigt sein Ziel", () => {
    const page = mailWith(UNREADABLE);
    const [show, ask] = [vi.fn(), vi.fn()];
    watchLinks(page, show, ask);
    const target = {
      before: "https://",
      host: "unlesbar.example",
      after: "/",
      warning: { kind: "unchecked" },
    };

    expect(click(page.getElementById("unlesbar")).defaultPrevented).toBe(true);
    expect(ask).toHaveBeenCalledWith({ href: "https://unlesbar.example/", target });
    page.getElementById("unlesbar")?.dispatchEvent(pointer("pointerover", "mouse"));
    expect(show).toHaveBeenLastCalledWith(page.getElementById("unlesbar"), target);
  });
});

describe("useLinkGuard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** Das Dokument einer Mail, wie es im Frame steht. */
  const framed = (html: string, url = "about:srcdoc") => {
    const page = mailWith(html);
    Object.defineProperty(page, "URL", { value: url });
    return page;
  };
  const frameWith = (contentDocument: Document) => ({
    current: Object.assign(new EventTarget(), {
      contentDocument,
      getBoundingClientRect: () => new DOMRect(),
    }) as unknown as HTMLIFrameElement,
  });

  it("setzt die Listener eines Dokuments, bevor es dessen Links markiert", () => {
    const page = framed(suspicious("auffaellig"));
    const listened = vi.spyOn(page, "addEventListener");
    const marked = vi.spyOn(page, "querySelectorAll");
    const frame = frameWith(page);
    const { result } = renderHook(() => useLinkGuard(frame, "<p>Mail</p>", false));

    const listeners = listened.mock.calls.map(([type]) => type);
    expect(listeners).toEqual(
      expect.arrayContaining(["click", "auxclick", "dragstart", "contextmenu"]),
    );
    expect(Math.max(...listened.mock.invocationCallOrder)).toBeLessThan(
      Math.min(...marked.mock.invocationCallOrder),
    );
    expect(markedIds(page)).toEqual(["auffaellig"]);
    expect(result.current.pending).toBeNull();
  });

  it("beobachtet jedes Dokument des Frames genau einmal, auch das neue nach dem Laden", async () => {
    const first = framed(suspicious("alt"));
    const second = framed(suspicious("neu"));
    const clicksOf = (page: Document) => {
      const listened = vi.spyOn(page, "addEventListener");
      return () => listened.mock.calls.filter(([type]) => type === "click").length;
    };
    const [firstClicks, secondClicks] = [clicksOf(first), clicksOf(second)];
    const frame = frameWith(first);
    const { rerender } = renderHook(({ source }) => useLinkGuard(frame, source, false), {
      initialProps: { source: "<p>alt</p>" },
    });
    // Das neue `srcDoc` steht erst nach einigen Bildern im Frame; bis dahin zeigt er das alte.
    rerender({ source: "<p>neu</p>" });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(firstClicks()).toBe(1);

    Object.assign(frame.current, { contentDocument: second });
    await vi.waitFor(() => expect(markedIds(second)).toEqual(["neu"]));
    rerender({ source: "<p>neu, noch einmal</p>" });
    expect([firstClicks(), secondClicks()]).toEqual([1, 1]);
  });

  it("beobachtet auch das Dokument, das der Frame ohne neues srcDoc noch einmal lädt", () => {
    const [first, second] = [framed(suspicious("alt")), framed(suspicious("neu"))];
    const frame = frameWith(first);
    const listened = vi.spyOn(second, "addEventListener");
    const { result, unmount } = renderHook(() => useLinkGuard(frame, "<p>Mail</p>", false));
    Object.assign(frame.current, { contentDocument: second });
    act(() => void frame.current.dispatchEvent(new Event("load")));

    expect(markedIds(second)).toEqual(["neu"]);
    act(() => void click(second.getElementById("neu")));
    expect(result.current.pending?.href).toBe("https://b.example/login");
    // Ein weiteres `load` am selben Dokument setzt keine zweiten Listener.
    frame.current.dispatchEvent(new Event("load"));
    expect(listened.mock.calls.filter(([type]) => type === "click")).toHaveLength(1);

    const third = framed(suspicious("danach"));
    unmount();
    Object.assign(frame.current, { contentDocument: third });
    frame.current.dispatchEvent(new Event("load"));
    expect(markedIds(third)).toEqual([]);
  });

  it("wartet beim erneuten Laden nicht auf die Bilder", async () => {
    const [first, second] = [framed(suspicious("alt")), framed(suspicious("neu"))];
    const page = new EventTarget();
    Object.defineProperty(first, "defaultView", { value: page });
    const frame = frameWith(first);
    renderHook(() => useLinkGuard(frame, "<p>Mail</p>", false));
    page.dispatchEvent(new Event("pagehide"));
    Object.assign(frame.current, { contentDocument: second });

    // Ohne `load`: Das kommt erst nach dem letzten Bild.
    await vi.waitFor(() => expect(markedIds(second)).toEqual(["neu"]));
  });

  it("beobachtet ein Dokument auch mit Anker in der Adresse", () => {
    const page = framed(suspicious("auffaellig"), "about:srcdoc#abschnitt");
    const { result } = renderHook(() => useLinkGuard(frameWith(page), "<p>Mail</p>", false));
    expect(markedIds(page)).toEqual(["auffaellig"]);
    act(() => void click(page.getElementById("auffaellig")));
    expect(result.current.pending?.href).toBe("https://b.example/login");
  });

  it("hält die leere Seite vor der Mail nicht für die Mail", async () => {
    const [empty, mail] = [framed("", "about:blank"), framed(suspicious("auffaellig"))];
    const listened = vi.spyOn(empty, "addEventListener");
    const frame = frameWith(empty);
    renderHook(() => useLinkGuard(frame, "<p>Mail</p>", false));
    expect(listened).not.toHaveBeenCalled();
    Object.assign(frame.current, { contentDocument: mail });
    // Ohne `load`: Das kommt erst nach dem letzten Bild.
    await vi.waitFor(() => expect(markedIds(mail)).toEqual(["auffaellig"]));
  });

  it("sucht kein neues Dokument, wenn der Browser die Seite nur zurücklegt", () => {
    // Vor- und Zurück-Cache: Die Seite kommt mit demselben Dokument im Frame wieder.
    const page = framed(suspicious("auffaellig"));
    const view = new EventTarget();
    Object.defineProperty(page, "defaultView", { value: view });
    renderHook(() => useLinkGuard(frameWith(page), "<p>Mail</p>", false));
    const waited = vi.spyOn(window, "requestAnimationFrame");
    view.dispatchEvent(Object.assign(new Event("pagehide"), { persisted: true }));
    expect(waited).not.toHaveBeenCalled();
  });

  it("sucht nach dem Aufräumen kein neues Dokument des Frames mehr", async () => {
    const [first, second] = [framed(suspicious("alt")), framed(suspicious("neu"))];
    const frame = frameWith(first);
    const { rerender, unmount } = renderHook(({ source }) => useLinkGuard(frame, source, false), {
      initialProps: { source: "<p>alt</p>" },
    });
    rerender({ source: "<p>neu</p>" });
    unmount();
    Object.assign(frame.current, { contentDocument: second });
    for (const _ of [1, 2, 3]) await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(markedIds(second)).toEqual([]);
  });
});

describe("useLinkGuard: Links in der Seite", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  /** Notizen in der Seite ab x 100, y 200, mit einem Link darin; davor ein Link, der nicht dazugehört. */
  const guarded = () => {
    document.body.innerHTML = `<a id="davor" href="https://davor.example/">Davor</a><p>${suspicious("drin")}</p>`;
    const notes = document.querySelector("p")!;
    const link = document.getElementById("drin")!;
    const measured = vi.fn(() => new DOMRect(100, 200, 400, 60));
    notes.getBoundingClientRect = measured;
    link.getClientRects = () => [new DOMRect(120, 210, 50, 20)] as unknown as DOMRectList;
    const ref = { current: notes };
    const hook = renderHook(({ dark }) => useLinkGuard(ref, "Notizen", dark), {
      initialProps: { dark: false },
    });
    return { ...hook, notes, link, measured };
  };
  const over = (element: Element) =>
    act(() => void element.dispatchEvent(pointer("pointerover", "mouse")));

  it("meldet Link und Menü, wo sie im Fenster liegen", () => {
    const { result, link } = guarded();
    over(link);
    expect(result.current.hovered).toMatchObject({
      left: 100,
      width: 400,
      pieces: [{ left: 120, top: 210, right: 170, bottom: 230 }],
    });
    act(
      () =>
        void link.dispatchEvent(
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            button: 2,
            clientX: 130,
            clientY: 215,
          }),
        ),
    );
    expect(result.current.menu?.place).toEqual({ x: 130, y: 215, fromKeyboard: false });
  });

  it("zeigt nach dem Zeiger nur einen fokussierten Link der Notizen, keinen daneben", () => {
    const { result, notes, link } = guarded();
    act(() => link.focus());
    over(notes);
    expect(result.current.hovered?.target.host).toBe("b.example");
    act(() => document.getElementById("davor")?.focus());
    over(link);
    over(notes);
    expect(result.current.hovered).toBeNull();
  });

  it("beobachtet nach einem Wechsel des Themas einmal und nach dem Aufräumen nicht mehr", () => {
    const { rerender, unmount, link, measured } = guarded();
    rerender({ dark: true });
    over(link);
    expect(measured).toHaveBeenCalledTimes(1);
    unmount();
    window.dispatchEvent(new Event("scroll"));
    over(link);
    expect(measured).toHaveBeenCalledTimes(1);
    const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    link.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
  });
});
