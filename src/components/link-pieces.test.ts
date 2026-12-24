import { afterEach, describe, expect, it } from "vitest";
import { piecesOf } from "./link-pieces";

/** Ein Rechteck im Fenster von jsdom (1024 × 768): links, oben, Breite, Höhe. */
type Rect = [number, number, number, number];

/** jsdom rechnet kein Layout: Jedes Element mit `id` liegt dort, wo `at` es sagt. */
const linkWith = (html: string, at: Record<string, Rect[]>) => {
  document.body.innerHTML = html;
  for (const [id, rects] of Object.entries(at)) {
    const element = document.getElementById(id)!;
    const boxes = rects.map((rect) => new DOMRect(...rect));
    element.getClientRects = () => boxes as unknown as DOMRectList;
    element.getBoundingClientRect = () => boxes[0]!;
  }
  return document.querySelector("a")!;
};

/** `<a>` in Texthöhe bei x 100 bis 140, y 700 bis 720. */
const TEXT: Rect = [100, 700, 40, 20];
const text = { left: 100, top: 700, right: 140, bottom: 720 };

describe("piecesOf: Inhalt, der höher ist als die Zeile (#676)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("zählt größere Schrift ganz zu ihrer Zeile", () => {
    const link = linkWith(`<a id="a"><span id="gross">Los</span></a>`, {
      a: [TEXT],
      gross: [[100, 670, 40, 60]],
    });
    expect(piecesOf(link, null)).toEqual([{ left: 100, top: 670, right: 140, bottom: 730 }]);
  });

  it("nimmt ein Bild abseits der Textzeile als eigenes Stück", () => {
    const link = linkWith(`<a id="a">Los<img id="bild" alt=""></a>`, {
      a: [TEXT],
      bild: [[300, 600, 200, 60]],
    });
    expect(piecesOf(link, null)).toEqual([text, { left: 300, top: 600, right: 500, bottom: 660 }]);
  });

  it("misst einen Link ohne eigenes Rechteck (display:contents) an seinem Inhalt", () => {
    const link = linkWith(`<a id="a" style="display:contents"><img id="bild" alt=""></a>`, {
      a: [],
      bild: [[100, 660, 200, 60]],
    });
    expect(piecesOf(link, null)).toEqual([{ left: 100, top: 660, right: 300, bottom: 720 }]);
  });

  it("schneidet ein Bild nicht am <a> ab, das nicht abschneiden kann (inline)", () => {
    const link = linkWith(`<a id="a" style="overflow:hidden"><img id="bild" alt=""></a>`, {
      a: [TEXT],
      bild: [[100, 660, 200, 60]],
    });
    expect(piecesOf(link, null)).toEqual([{ left: 100, top: 660, right: 300, bottom: 720 }]);
  });
});

describe("piecesOf: eine Zeile unter dem Rand des Fensters (#676)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("schlägt ein Bild nicht der Zeile darüber zu, wenn seine eigene nicht mehr zu sehen ist", () => {
    // Bei `line-height:0` ragt der Textstreifen eines Bilds ein paar Pixel in das Bild darunter.
    const link = linkWith(`<a id="a"><img id="breit" alt=""><br><img id="schmal" alt=""></a>`, {
      a: [
        [0, 713, 600, 19],
        [0, 813, 150, 19],
      ],
      breit: [[0, 628, 600, 100]],
      schmal: [[0, 728, 150, 100]],
    });
    expect(piecesOf(link, null)).toEqual([
      { left: 0, top: 628, right: 600, bottom: 732 },
      { left: 0, top: 728, right: 150, bottom: 768 },
    ]);
  });
});

describe("piecesOf: was nicht zu sehen ist, verschiebt nichts (#676)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("lässt weg, was seitlich aus der Mail geschoben ist", () => {
    const link = linkWith(`<a id="a">hier<b id="raus">x</b></a>`, {
      a: [TEXT],
      raus: [[-9999, 700, 9999, 20]],
    });
    expect(piecesOf(link, null)).toEqual([text]);
  });

  it("schneidet am Rahmen der Mail ab, nicht erst am Fenster", () => {
    const frame = document.createElement("iframe");
    frame.getBoundingClientRect = () => new DOMRect(400, 100, 500, 2000);
    // Im Frame gemessen: der Text ab x 100, das andere ragt links 300 px hinaus.
    const link = linkWith(`<a id="a">hier<b id="raus">x</b></a>`, {
      a: [[100, 500, 40, 20]],
      raus: [[-300, 500, 300, 20]],
    });
    expect(piecesOf(link, frame)).toEqual([{ left: 500, top: 600, right: 540, bottom: 620 }]);
  });

  it("zählt von einem abgeschnittenen Inhalt nur den sichtbaren Teil", () => {
    const link = linkWith(
      `<a id="a"><span id="fenster" style="display:inline-block;overflow:hidden"><b id="breit">x</b></span></a>`,
      { a: [TEXT], fenster: [TEXT], breit: [[100, 700, 3000, 20]] },
    );
    expect(piecesOf(link, null)).toEqual([text]);
  });

  it("schneidet auch an dem ab, was um den Link herum liegt", () => {
    const link = linkWith(
      `<div id="spalte" style="overflow:hidden"><a id="a"><b id="breit">x</b></a></div>`,
      { spalte: [[100, 690, 40, 40]], a: [[100, 700, 3000, 20]], breit: [[100, 700, 3000, 20]] },
    );
    expect(piecesOf(link, null)).toEqual([text]);
  });

  it("lässt weg, was in einem Kasten ohne Höhe steckt (max-height:0)", () => {
    const link = linkWith(
      `<a id="a">hier<span id="zu" style="display:block;overflow:hidden"><b id="vorschau">x</b></span></a>`,
      { a: [TEXT], zu: [[0, 710, 600, 0]], vorschau: [[0, 700, 600, 20]] },
    );
    expect(piecesOf(link, null)).toEqual([text]);
  });

  it("schneidet nicht ab, was nach dem Rand eines anderen Elements gesetzt ist (absolute)", () => {
    const link = linkWith(
      `<div id="kasten" style="position:relative"><a id="a"><span id="fenster" style="display:inline-block;overflow:hidden"><img id="bild" alt="" style="position:absolute"></span></a></div>`,
      { kasten: [[0, 600, 600, 160]], a: [TEXT], fenster: [TEXT], bild: [[100, 660, 200, 60]] },
    );
    // Der Bezug von `absolute` ist der nächste positionierte Vorfahr (CSS 2.2, 10.1).
    Object.defineProperty(document.getElementById("bild"), "offsetParent", {
      value: document.getElementById("kasten"),
    });
    expect(piecesOf(link, null)).toEqual([{ left: 100, top: 660, right: 300, bottom: 720 }]);
  });
});

describe("piecesOf: was abschneidet und was nicht (#676)", () => {
  afterEach(() => {
    document.body.removeAttribute("style");
    document.body.innerHTML = "";
  });

  const OUTSIDE: Rect = [100, 640, 200, 60];
  const outside = { left: 100, top: 640, right: 300, bottom: 700 };

  it("schneidet nicht ab, was am Fenster hängt (fixed)", () => {
    const link = linkWith(
      `<div id="kasten" style="overflow:hidden"><a id="a" style="position:fixed"></a></div>`,
      { kasten: [[0, 0, 600, 5]], a: [OUTSIDE] },
    );
    expect(piecesOf(link, null)).toEqual([outside]);
  });

  it("schneidet nicht am <body> ab, dessen overflow dem ganzen Fenster gilt", () => {
    const link = linkWith(`<a id="a"></a>`, { a: [OUTSIDE] });
    document.body.style.overflow = "hidden";
    document.body.getBoundingClientRect = () => new DOMRect(0, 0, 50, 768);
    try {
      expect(piecesOf(link, null)).toEqual([outside]);
    } finally {
      Reflect.deleteProperty(document.body, "getBoundingClientRect");
    }
  });

  it("schneidet an einer Grafik ab, obwohl sie inline ist (svg)", () => {
    const link = linkWith(
      `<a id="a"><svg id="grafik" style="display:inline;overflow:hidden"><rect id="flaeche"/></svg></a>`,
      { a: [TEXT], grafik: [TEXT], flaeche: [[100, 700, 3000, 20]] },
    );
    expect(piecesOf(link, null)).toEqual([text]);
  });
});

describe("piecesOf: eine Mail kann die Oberfläche nicht aufhalten (#676)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("misst nur eine begrenzte Zahl von Nachfahren", () => {
    const link = linkWith(`<a id="a">${"<b>w</b>".repeat(20_000)}</a>`, { a: [TEXT] });
    const measured = { count: 0 };
    for (const part of link.children)
      part.getClientRects = () => {
        measured.count += 1;
        return [new DOMRect(...TEXT)] as unknown as DOMRectList;
      };
    expect(piecesOf(link, null)).toEqual([text]);
    expect(measured.count).toBeLessThanOrEqual(1000);
  });

  it("hört bei verschachtelten Teilen auf, die alle über Tausende Zeilen reichen", () => {
    const depth = 300;
    const link = linkWith(`<a id="a">${"<b>".repeat(depth)}w${"</b>".repeat(depth)}</a>`, {
      a: [TEXT],
    });
    const lines = Array.from({ length: 5000 }, (_, index) => new DOMRect(0, index * 20, 400, 20));
    const measured = { count: 0 };
    link.getClientRects = () => lines as unknown as DOMRectList;
    for (const part of link.querySelectorAll("b"))
      part.getClientRects = () => {
        measured.count += 1;
        return lines as unknown as DOMRectList;
      };
    const pieces = piecesOf(link, null);
    // Nur die Zeilen im Fenster (768 px hoch, je 20 px) zählen.
    expect(pieces).toHaveLength(39);
    expect(measured.count).toBeLessThanOrEqual(2);
  });
});
