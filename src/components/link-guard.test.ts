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

  it("rückt über den Link, wenn er auch rechts darunter läge", () => {
    expect(side(at({ left: 100, right: 800, top: 870, bottom: 910 }), line)).toBe("above");
  });

  it("weicht mit einem langen Ziel nach rechts aus und wird so schmal wie der Platz dort", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    const hier = at({ left: 120, right: 160, top: 870, bottom: 889 });
    expect(placeLine(hier, long)).toEqual({ side: "right", maxWidth: 632 });
  });

  it("weicht nicht nach rechts aus, wenn dort weniger als ein Drittel der Mail frei ist", () => {
    const long = { left: 100, right: 800, top: 860, bottom: 888 };
    // 700 / 3 ≈ 233; rechts frei sind, ohne die 8 px Abstand zum Link, 192 und 242.
    expect(side(at({ left: 120, right: 600, top: 870, bottom: 889 }), long)).toBe("above");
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

  it("rückt direkt über den Link, wenn weder links noch rechts ein Drittel frei ist", () => {
    // 700 / 3 ≈ 233; links frei 192, rechts frei 192. Oben: 870 - 4 - 28 = 838.
    expect(placeLine(at({ left: 300, right: 600, top: 870, bottom: 889 }), long)).toEqual({
      side: "above",
      left: 100,
      top: 838,
      maxWidth: 700,
    });
    // Ein Knopf so breit wie die Mail.
    expect(placeLine(at({ left: 100, right: 800, top: 860, bottom: 910 }), long)).toEqual({
      side: "above",
      left: 100,
      top: 828,
      maxWidth: 700,
    });
  });

  it("steht über dem Link bündig mit ihm, aber nicht über die Mail hinaus", () => {
    const short = { ...long, right: 400 };
    // Rechts und links frei je weniger als 233.
    expect(placeLine(at({ left: 320, right: 610, top: 870, bottom: 889 }), short)).toMatchObject({
      side: "above",
      left: 320,
    });
    // 300 breit ab 320 passte bis 620; 500 breit nur ab 800 - 500 = 300.
    const wide = { ...long, right: 600 };
    expect(placeLine(at({ left: 320, right: 610, top: 870, bottom: 889 }), wide)).toMatchObject({
      side: "above",
      left: 300,
    });
  });

  it("rückt bis zu drei Zeilenhöhen (3 · 28 = 84 px) über den Link, darüber nicht", () => {
    expect(side(at({ left: 100, right: 800, top: 816, bottom: 900 }), long)).toBe("above");
    expect(side(at({ left: 100, right: 800, top: 815, bottom: 900 }), long)).toBe("left");
  });

  it("bleibt bei einem hohen Link unten, statt weit weg zu springen (#479)", () => {
    // Ein Werbebild über die ganze Breite: 300 px hoch, die Zeile verdeckt davon nur den Rand.
    expect(placeLine(at({ left: 100, right: 800, top: 600, bottom: 900 }), long)).toEqual({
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
    // Ende in der Höhe der Zeile. Rechts von ihr bleibt nichts frei: Die Zeile rückt über den Link.
    const pieces = [
      { left: 520, right: 798, top: 820, bottom: 837 },
      { left: 100, right: 797, top: 845, bottom: 862 },
      { left: 100, right: 240, top: 870, bottom: 887 },
    ];
    expect(placeLine(at(...pieces), long)).toEqual({
      side: "above",
      left: 100,
      top: 788,
      maxWidth: 700,
    });
  });
});

describe("placeLine: Stück unter dem Zeiger (#511)", () => {
  // Maße aus dem Issue (Demo bei 1280 px): die Mail von x 698 bis 1248, ein Drittel sind 183.
  const mail = (pieces: Box[], pointed?: Box): Hovered => ({
    target,
    left: 698,
    width: 550,
    pieces,
    pointed,
  });
  const line = { left: 698, right: 1248, top: 860, bottom: 888 };
  const above = { side: "above", left: 698, top: 810, maxWidth: 550 };
  // Der Anfang reicht 1 px in die Zeile; dazwischen ist kein Platz, rechts sind 62 px frei.
  const start = { left: 806, right: 1178, top: 842, bottom: 861 };
  const end = { left: 698, right: 797, top: 861, bottom: 880 };

  it("weicht mit dem Zeiger auf dem Ende nach rechts aus und darf den Anfang verdecken", () => {
    // Rechts vom Ende frei: 1248 - 797 - 8 = 443.
    expect(placeLine(mail([start, end], end), line)).toEqual({ side: "right", maxWidth: 443 });
  });

  it("kürzt sich mit dem Zeiger auf dem Anfang auf den Platz davor", () => {
    // Ein langes Ende, ein kurzer Anfang rechts: vor dem Anfang frei 1010 - 8 - 698 = 304.
    const long = { left: 698, right: 1000, top: 861, bottom: 880 };
    const short = { left: 1010, right: 1248, top: 842, bottom: 861 };
    expect(placeLine(mail([short, long], short), line)).toEqual({
      side: "left",
      left: 698,
      maxWidth: 304,
    });
  });

  it("rückt ohne Zeiger über das oberste Stück, das sie verdeckte", () => {
    // 842 - 4 - 28 = 810; so breit wie die Mail beginnt sie an deren Rand.
    expect(placeLine(mail([end, start]), line)).toEqual(above);
  });

  it("rückt über das Stück unter dem Zeiger, wenn auch daneben kein Platz ist", () => {
    // Neben dem Anfang allein: davor 100, dahinter 62.
    expect(placeLine(mail([start, end], start), line)).toEqual(above);
  });

  it("rückt über den ganzen Link, nicht auf seine Zeile über dem Zeiger", () => {
    const first = { left: 698, right: 1248, top: 845, bottom: 862 };
    const second = { left: 698, right: 1240, top: 865, bottom: 882 };
    // 845 - 4 - 28 = 813
    expect(placeLine(mail([first, second], second), line)).toEqual({ ...above, top: 813 });
  });

  it("rückt bei vielen Zeilen nur über die unter dem Zeiger", () => {
    // Fünf Zeilen zu 20 px bis 885: Über allen läge sie 100 px über dem Zeiger.
    const lines = [785, 805, 825, 845, 865].map((top) => ({
      left: 698,
      right: 1248,
      top,
      bottom: top + 20,
    }));
    expect(placeLine(mail(lines, lines[4]), line)).toEqual({ ...above, top: 833 });
  });

  it("nimmt Platz neben allen Stücken vor dem neben dem Stück unter dem Zeiger", () => {
    // Zwischen den Stücken frei: 1100 - 8 - (797 + 8) = 287; rechts vom Ende allein wären es 443.
    const far = { ...start, left: 1100, right: 1248 };
    expect(placeLine(mail([far, end], end), line)).toEqual({
      side: "left",
      left: 805,
      maxWidth: 287,
    });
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

  it("steht über einem Knopf so breit wie die Mail, nicht am unteren Rand", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(100, 860, 700, 28),
    );
    const button = at({ left: 100, right: 800, top: 860, bottom: 910 });
    render(createElement(LinkStatus, { hovered: button }));
    expect(place(line())).toEqual({ left: "100px", right: "", maxWidth: "700px" });
    expect(line().style.top).toBe("828px");
    expect(line().style.bottom).toBe("auto");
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
    expect(show).toHaveBeenLastCalledWith(page.getElementById("unlesbar"), target, { x: 0, y: 0 });
  });

  it("fragt auch, wenn schon das Lesen des Texts scheitert, und markiert nur diesen Link", () => {
    const page = document;
    page.body.innerHTML = `<p><a id="gut" href="https://portal.example/">Portal</a>
      <a id="stumm" href="https://b.example/">Hier</a></p>`;
    const mute = page.getElementById("stumm") as HTMLElement;
    mute.checkVisibility = () => {
      throw new Error("nicht zu lesen");
    };
    markLinks(page, linkWarningStyle(false));
    expect(markedIds(page)).toEqual(["stumm"]);

    const [ask, controller] = [vi.fn(), new AbortController()];
    watchLinks(page, vi.fn(), ask, controller.signal);
    expect(click(mute).defaultPrevented).toBe(true);
    expect(ask.mock.calls[0]?.[0].target.warning).toEqual({ kind: "unchecked" });
    controller.abort();
    page.body.innerHTML = "";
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

describe("useLinkGuard: das Stück unter dem Zeiger (#511)", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  /** Ein umbrochener Link im Frame ab y 100: der Anfang rechts oben, darunter das Ende. */
  const wrapped = () => {
    const page = mailWith(ORDINARY);
    Object.defineProperty(page, "URL", { value: "about:srcdoc" });
    const link = page.querySelector("a") as HTMLAnchorElement;
    link.getClientRects = () =>
      [new DOMRect(300, 0, 100, 20), new DOMRect(0, 20, 400, 20)] as unknown as DOMRectList;
    // Scrollt die Leseansicht, wandert der Frame im Fenster, seine Koordinaten bleiben.
    const frameAt = { left: 0, top: 100 };
    const ref = {
      current: Object.assign(new EventTarget(), {
        contentDocument: page,
        getBoundingClientRect: () => new DOMRect(frameAt.left, frameAt.top, 400, 60),
      }) as unknown as HTMLIFrameElement,
    };
    const { result } = renderHook(() => useLinkGuard(ref, "<p>Mail</p>", false));
    const at = (type: string, clientX: number, clientY: number, pointerType = "mouse") =>
      act(() => void link.dispatchEvent(pointer(type, pointerType, { clientX, clientY })));
    const pointed = () => result.current.hovered?.pointed;
    return { result, link, frameAt, at, pointed };
  };
  const start = { left: 300, top: 100, right: 400, bottom: 120 };
  const end = { left: 0, top: 120, right: 400, bottom: 140 };

  it("meldet es beim Zeigen und beim Wechsel, sonst ohne neu zu zeichnen", () => {
    const { result, at, pointed } = wrapped();
    at("pointerover", 350, 10);
    expect(pointed()).toEqual(start);
    const shown = result.current.hovered;
    at("pointermove", 360, 12);
    expect(result.current.hovered).toBe(shown);
    at("pointermove", 350, 30);
    expect(pointed()).toEqual(end);
    at("pointermove", 350, 10, "touch");
    expect(pointed()).toEqual(end);
  });

  const rects =
    (...of: DOMRect[]) =>
    () =>
      of as unknown as DOMRectList;

  it("misst ein Bild im Link mit: Das <a> selbst ist nur einen Streifen hoch", () => {
    const { result, link, at, pointed } = wrapped();
    link.innerHTML = `<img alt="Winteraktion"><img alt="" id="punkt">`;
    link.getClientRects = rects(new DOMRect(0, 90, 400, 16));
    const [picture, pixel] = link.querySelectorAll("img");
    picture!.getClientRects = rects(new DOMRect(0, 0, 400, 100));
    // Ein Zählpixel ohne Fläche darf nichts verschieben.
    pixel!.getClientRects = rects(new DOMRect(0, 80, 0, 10));
    at("pointerover", 200, 10);
    const whole = { left: 0, top: 100, right: 400, bottom: 206 };
    expect(result.current.hovered?.pieces).toEqual([whole]);
    expect(pointed()).toEqual(whole);
  });

  it("misst ein Bild auch bei font-size:0 mit: Das <a> ist dann 0 px hoch an dessen Rand", () => {
    const { result, link, at } = wrapped();
    link.innerHTML = `<img alt="Winteraktion">`;
    link.getClientRects = rects(new DOMRect(0, 60, 400, 0));
    link.querySelector("img")!.getClientRects = rects(new DOMRect(0, 0, 400, 60));
    at("pointerover", 200, 10);
    expect(result.current.hovered?.pieces).toEqual([
      { left: 0, top: 100, right: 400, bottom: 160 },
    ]);
  });

  it("misst einen Knopf aus einem inline-block im Link mit", () => {
    const { result, link, at } = wrapped();
    link.innerHTML = `<span>Los</span>`;
    link.getClientRects = rects(new DOMRect(0, 31, 400, 19));
    link.querySelector("span")!.getClientRects = rects(new DOMRect(0, 0, 400, 76));
    at("pointerover", 200, 10);
    expect(result.current.hovered?.pieces).toEqual([
      { left: 0, top: 100, right: 400, bottom: 176 },
    ]);
  });

  it("trennt gestapelte Bilder bei font-size:0, deren Streifen sich nur berühren", () => {
    const { result, link, at } = wrapped();
    link.innerHTML = `<img alt="oben"><br><img alt="unten">`;
    const [upper, lower] = link.querySelectorAll("img");
    upper!.getClientRects = rects(new DOMRect(0, 0, 400, 60));
    lower!.getClientRects = rects(new DOMRect(0, 60, 400, 60));
    const pieces = [
      { left: 0, top: 100, right: 400, bottom: 160 },
      { left: 0, top: 160, right: 400, bottom: 220 },
    ];
    // Die Streifen liegen an der Unterkante der Bilder, bei vertical-align:top an der Oberkante.
    link.getClientRects = rects(new DOMRect(0, 60, 400, 0), new DOMRect(0, 120, 400, 0));
    at("pointerover", 200, 10);
    expect(result.current.hovered?.pieces).toEqual(pieces);
    link.getClientRects = rects(new DOMRect(0, 0, 400, 0), new DOMRect(0, 60, 400, 0));
    at("pointerover", 200, 10);
    expect(result.current.hovered?.pieces).toEqual(pieces);
  });

  it("lässt Unsichtbares im Link außen vor", () => {
    const { result, link, at } = wrapped();
    link.innerHTML = `<span style="visibility:hidden">unsichtbar</span>`;
    const hidden = link.querySelector("span")!;
    hidden.getClientRects = rects(new DOMRect(0, 0, 400, 200));
    hidden.checkVisibility = (options) => !options?.visibilityProperty;
    at("pointerover", 350, 10);
    expect(result.current.hovered?.pieces).toEqual([start, end]);
  });

  it("misst auch einen Link mit Hunderten Teilen, ohne die Seite aufzuhalten", () => {
    const { link, at } = wrapped();
    link.innerHTML = "<b>w</b> ".repeat(500);
    const strip = (index: number) =>
      new DOMRect((index % 20) * 20, Math.floor(index / 20) * 20, 20, 20);
    link.getClientRects = rects(...Array.from({ length: 1000 }, (_, index) => strip(index)));
    link.querySelectorAll("b").forEach((bold, index) => {
      bold.getClientRects = rects(strip(index * 2));
    });
    const before = performance.now();
    at("pointerover", 350, 10);
    // Je Zeile neu über alle Teile gerechnet dauerte es Sekunden.
    expect(performance.now() - before).toBeLessThan(1000);
  });

  it("zählt Fettes in einem umbrochenen Link nur zu seiner Zeile", () => {
    const { result, link, at } = wrapped();
    link.innerHTML = `<b>als PDF</b>`;
    // Beide Zeilen stoßen aneinander; das Fette der zweiten ragt 2 px in die erste.
    link.querySelector("b")!.getClientRects = rects(new DOMRect(300, 18, 100, 22));
    at("pointerover", 350, 10);
    expect(result.current.hovered?.pieces).toEqual([start, { ...end, top: 118 }]);
  });

  it("meldet keines, wenn der Zeiger kein Stück trifft", () => {
    const { result, at, pointed } = wrapped();
    at("pointerover", 100, 10);
    expect(result.current.hovered).not.toBeNull();
    expect(pointed()).toBeUndefined();
  });

  it("bestimmt es nach dem Scrollen neu aus der ruhenden Stelle im Fenster", () => {
    const { at, frameAt, pointed } = wrapped();
    at("pointerover", 350, 10);
    frameAt.top = 80;
    act(() => void window.dispatchEvent(new Event("scroll")));
    // Der Zeiger steht weiter bei y 110 im Fenster, jetzt auf dem Ende (100 bis 120).
    expect(pointed()).toEqual({ left: 0, top: 100, right: 400, bottom: 120 });
  });

  it("meldet das Stück neu, wenn es sich ohne Scrollen verschoben hat", () => {
    const { link, at, pointed } = wrapped();
    at("pointerover", 350, 30);
    // Ein nachladendes Bild schiebt alles 20 px tiefer: Unter der Maus liegt jetzt der Anfang.
    link.getClientRects = () =>
      [new DOMRect(300, 20, 100, 20), new DOMRect(0, 40, 400, 20)] as unknown as DOMRectList;
    at("pointermove", 351, 30);
    expect(pointed()).toEqual({ left: 300, top: 120, right: 400, bottom: 140 });
  });

  it("meldet den Wechsel auch bei Links direkt in der Seite", () => {
    document.body.innerHTML = `<p>${ORDINARY}</p>`;
    const notes = document.querySelector("p") as HTMLElement;
    const link = notes.querySelector("a") as HTMLAnchorElement;
    link.getClientRects = () =>
      [new DOMRect(300, 0, 100, 20), new DOMRect(0, 20, 400, 20)] as unknown as DOMRectList;
    const ref = { current: notes };
    const { result } = renderHook(() => useLinkGuard(ref, "Notizen", false));
    const at = (type: string, clientY: number) =>
      act(() => void link.dispatchEvent(pointer(type, "mouse", { clientX: 350, clientY })));
    at("pointerover", 10);
    at("pointermove", 30);
    expect(result.current.hovered?.pointed).toEqual({ left: 0, top: 20, right: 400, bottom: 40 });
  });

  it("rechnet auch den linken Abstand des Frames mit", () => {
    const { at, pointed, frameAt } = wrapped();
    frameAt.left = 698;
    at("pointerover", 350, 10);
    expect(pointed()).toEqual({ left: 998, top: 100, right: 1098, bottom: 120 });
  });

  it("meldet bei Tastaturfokus keines, auch nach dem Zeiger", () => {
    // Links direkt in der Seite: Im Dokument eines Frames setzt jsdom keinen Fokus.
    document.body.innerHTML = `<p>${ORDINARY}</p>`;
    const notes = document.querySelector("p") as HTMLElement;
    const link = notes.querySelector("a") as HTMLAnchorElement;
    link.getClientRects = () =>
      [new DOMRect(300, 0, 100, 20), new DOMRect(0, 20, 400, 20)] as unknown as DOMRectList;
    const ref = { current: notes };
    const { result } = renderHook(() => useLinkGuard(ref, "Notizen", false));
    const at = (element: Element, type: string, clientX: number, clientY: number) =>
      act(() => void element.dispatchEvent(pointer(type, "mouse", { clientX, clientY })));
    const pointed = () => result.current.hovered?.pointed;

    at(link, "pointerover", 350, 10);
    expect(pointed()).toBeDefined();
    act(() => link.focus());
    expect(result.current.hovered).not.toBeNull();
    expect(pointed()).toBeUndefined();
    at(link, "pointermove", 350, 30);
    expect(pointed()).toBeUndefined();
    // Zurück auf den Text der Notizen: Die Zeile zeigt den fokussierten Link, ohne Stück.
    at(notes, "pointerover", 350, 10);
    expect(result.current.hovered).not.toBeNull();
    expect(pointed()).toBeUndefined();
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
