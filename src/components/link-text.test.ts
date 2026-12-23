import { afterEach, describe, expect, it, vi } from "vitest";
import { linkWarningStyle } from "@/lib/html";
import { LINK_WARNING, type LinkWarning } from "@/lib/link-check";
import { markLinks, watchLinks } from "./link-guard";

const link = (text: string, attributes = "", href = "https://b.example/") =>
  `<a href="${href}" ${attributes}>${text}</a>`;

/** Ein Teil, von dem nichts zu sehen ist. */
const unseen = (text: string) => `<span style="font-size: 0">${text}</span>`;

const shown = (html: string) => {
  document.body.innerHTML = html;
  markLinks(document, linkWarningStyle(false));
  return document.querySelector("a") as HTMLElement;
};

/** Was der Klick auf den Link fragt; null, wenn er ohne Frage öffnet. */
const asked = (target: HTMLElement): LinkWarning["kind"] | null => {
  const [ask, controller] = [vi.fn(), new AbortController()];
  watchLinks(document, vi.fn(), ask, controller.signal);
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  controller.abort();
  return ask.mock.calls[0]?.[0].target.warning.kind ?? null;
};

/** Markierung und Klick prüfen dasselbe. */
const warningOf = (html: string) => {
  const target = shown(html);
  const kind = asked(target);
  expect(target.hasAttribute(LINK_WARNING), html).toBe(kind !== null);
  return kind;
};

describe("Reihenfolge im Text eines Links einer Mail", () => {
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "checkVisibility");
    document.body.innerHTML = "";
    document.body.removeAttribute("style");
    vi.restoreAllMocks();
  });

  const hidesUnseen = () => {
    // jsdom kennt kein checkVisibility; erst mit ihm zählt nur der sichtbare Text.
    Object.defineProperty(Element.prototype, "checkVisibility", {
      configurable: true,
      value: () => true,
    });
    document.body.style.fontSize = "16px";
  };

  it("fragt nach, wenn ein Zeichen seine Buchstaben umkehrt", () => {
    for (const html of [
      link("\u202eelpmaxe.a/x"),
      link("\u202eⓔⓛⓟⓜⓐⓧⓔ.ⓐ"),
      link("<b>\u202e</b><i>elpmaxe.a/x</i>"),
      link("\u202e/x/elpmaxe.a//:sptth", `style="display: block"`),
      // Ein LRO kehrt hebräische und arabische Buchstaben um.
      link("\u202dאב.example\u202c", "", "https://אב.example/"),
      `<p>\u202dתל ${link("אב.example", "", "https://אב.example/")}</p>`,
      `<p>\u202d<bdi>\u202c</bdi>${link("אב.example", "", "https://אב.example/")}</p>`,
    ])
      expect(warningOf(html), html).toBe("unchecked");
  });

  it("fragt nach, wenn der Text davor umkehrt, auch wenn er wieder schließt", () => {
    for (const html of [
      `<p>\u202e ${link("https://b.example/")}</p>`,
      `<p>\u202e${link("https://b.example/")}\u202c</p>`,
      `<p><span>\u202e</span><b>${link("https://b.example/")}</b></p>`,
      `<p>\u202e<span style="display: none">\u202c</span>${link("https://b.example/")}</p>`,
      `<p>\u202e<bdi>\u202c</bdi>${link("https://b.example/")}</p>`,
      `<p>\u202e<span dir="ltr">x\u202c</span>${link("https://b.example/")}</p>`,
      `<p>\u202e ${link("https://b.example/", `style="display: contents"`)}</p>`,
      // Bis wohin es reicht, zählt nicht: In gewöhnlichen Mails kommt keins vor.
      `<p>\u202e</p><p>${link("Kontakt")}</p>`,
      `<p>\u202e ${link("Zur Rechnung", `style="display: block"`)}</p>`,
      `<style>p::before { content: "\\202e" }</style><p>${link("https://b.example/")}</p>`,
      `<p>\u202e <ruby style="display: ruby">${link("https://b.example/")}</ruby></p>`,
    ])
      expect(warningOf(html), html).toBe("unchecked");
  });

  it("fragt nach, wenn <bdo> oder unicode-bidi umkehrt: am Link, in ihm oder um ihn", () => {
    const override = "unicode-bidi: bidi-override; direction: rtl";
    for (const html of [
      `<p><bdo dir="rtl">${link("https://b.example/")}</bdo></p>`,
      `<p style="${override}">${link("https://b.example/")}</p>`,
      link("elpmaxe.a/x", `style="${override}"`),
      link(`<bdo dir="rtl">elpmaxe.a/x</bdo>`),
      link(`<span style="${override}">elpmaxe.a/x</span>`),
      `<style>a * { unicode-bidi: isolate-override !important; direction: rtl !important }</style>${link("<b><i>elpmaxe.a/x</i></b>")}`,
      link(`<bdo dir="ltr">אב.example</bdo>`, "", "https://אב.example/"),
    ])
      expect(warningOf(html), html).toBe("unchecked");
  });

  it("fragt nach, wenn SVG-Text umkehrt, was auch immer display dort sagt", () => {
    const block = link("https://b.example/", `style="display: block"`);
    for (const text of [
      `<text>\u202e${block}</text>`,
      `<text>\u202e<tspan style="display: block">${link("https://b.example/")}</tspan></text>`,
      `<text style="unicode-bidi: bidi-override; direction: rtl">${block}</text>`,
      `<text style="direction: rtl">${link(`b.example/<tspan style="display: block">a.example</tspan>`)}</text>`,
    ])
      expect(warningOf(`<svg>${text}</svg>`), text).toBe("unchecked");
  });

  it("fragt nach, wenn -webkit-rtl-ordering umkehrt", () => {
    // jsdom kennt die Eigenschaft nicht; ein Browser gibt sie im berechneten Stil an, geerbt.
    const computed = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = computed(element);
      const read = style.getPropertyValue.bind(style);
      const visual = element.closest(".visual") ? "visual" : "logical";
      style.getPropertyValue = (name) => (name === "-webkit-rtl-ordering" ? visual : read(name));
      return style;
    });
    expect(warningOf(`<p class="visual" dir="rtl">${link("https://b.example/")}</p>`)).toBe(
      "unchecked",
    );
    expect(warningOf(`<p class="visual">${link("https://b.example/")}</p>`)).toBeNull();
  });

  it("fragt nach, wenn Leerraum am Rand neben etwas Unsichtbarem steht", () => {
    hidesUnseen();
    for (const text of [
      "\u2067a \u200f\u2069.example",
      "\u202ba \u200f\u202c.example",
      "\u2067a \u2060\u2069.example",
      "\u2067a \u070f\u2069.example",
      "a.\u2067\u200f example\u2069",
      `<span dir="rtl">a \u200f</span>.example`,
      `<span dir="rtl">a \u200b</span>.example`,
      `<span dir="rtl">a \u2800</span>.example`,
      `<span dir="rtl">a ${unseen("א")}</span>.example`,
      `<span dir="rtl">a <i style="color: transparent">א</i></span>.example`,
    ])
      expect(warningOf(`<p>${link(text)}</p>`), JSON.stringify(text)).toBe("unchecked");
  });

  it("hält nur für einen Dateinamen, was nicht umgekehrt eine Adresse ist", () => {
    for (const text of ["net\u200f.php", "org\u200f.json", "ck\u200f.php", "com?x\u200f.pdf"])
      expect(warningOf(`<p dir="rtl">${link(text)}</p>`), text).toBe("unchecked");
  });

  it("liest den Text verschachtelter Elemente nicht je Ebene neu", () => {
    const text = "1".repeat(1000);
    const normalize = vi.spyOn(String.prototype, "normalize");
    warningOf(link(`${`<bdo dir="rtl">`.repeat(200)}${text}${"</bdo>".repeat(200)}`));
    expect(
      normalize.mock.contexts.filter((read) => String(read).includes(text)).length,
    ).toBeLessThan(50);
  });

  it("fragt nach, wenn mitten in einer Adresse ein Zeichen steht, das umordnen kann", () => {
    for (const text of [
      "\u2067b.example/\u200fa.example\u2069",
      // Punkt und Leerraum zählen wie in der Prüfung: „。“ ist einer, unsichtbare Zeichen am Ende nicht.
      "\u2067b。example/\u200fa。example\u2069",
      "\u2067b.example/\u200fa.example \u200b\u2069",
      // Mit Leerraum ist es eine Adresse, wenn Doppelpunkt und zwei Schrägstriche darin stehen.
      "https://b.example/ \u200fa.example",
      "https://b.example/ x/\u200fa.example",
      // R, AL und AN ohne Buchstaben zu sein (DerivedBidiClass.txt).
      ...["\u070f", "\u0600", "\u0661/", "\u05c0", "\u06d4", "\u07c0"].map(
        (sign) => `b.example/${sign}a.example`,
      ),
      // Leerraum am Rand eines Isolats rückt an den Rand des Texts.
      "b.example/\u2068 \u2068a.example",
      "b.example/\u202b\u200e a.example",
      "com\u200f.\u200fexample\u200f.pdf",
      "a.example\u200f.pdf",
    ])
      expect(warningOf(`<p dir="rtl">${link(text)}</p>`), JSON.stringify(text)).toBe("unchecked");
  });

  it("zählt dabei auch, was im Link nicht zu sehen ist", () => {
    hidesUnseen();
    for (const text of [
      `${unseen("\u202e")}elpmaxe.a/x`,
      `b.example/${unseen("\u200f")}a.example`,
      `b.example/${unseen("א")}a.example`,
      `b.example/<span style="color: transparent">א</span>a.example`,
      `\u2067b.example/\u200fa.example\u2069<span style="opacity: .01">א</span>`,
    ])
      expect(warningOf(`<p dir="rtl">${link(text)}</p>`), text).toBe("unchecked");
  });

  it("zählt vom Text ohne Darstellung nur, was er ordnet", () => {
    hidesUnseen();
    expect(warningOf(`<p>${link(`b.example${unseen(" x")}`)}</p>`)).toBeNull();
    expect(warningOf(`<p>${link(`a.example${unseen(" x")}`)}</p>`)).toBe("mismatch");
    expect(warningOf(`<p>${link(`b.example/${unseen("א")}a.example`)}</p>`)).toBe("unchecked");
    const embedded = `<i style="unicode-bidi: embed; direction: rtl">${unseen("/x")}</i>`;
    expect(warningOf(`<p dir="rtl">${link(`b.example/${embedded}a.example`)}</p>`)).toBe(
      "unchecked",
    );
    expect(warningOf(`<p dir="rtl">${link(`b.example/${unseen("\u001f")}a.example`)}</p>`)).toBe(
      "unchecked",
    );
  });

  it("liest auch den Text eines Elements ohne eigenen Kasten", () => {
    Object.defineProperty(Element.prototype, "checkVisibility", {
      configurable: true,
      value(this: Element) {
        return getComputedStyle(this).display !== "contents";
      },
    });
    document.body.style.fontSize = "16px";
    const part = `<span style="display: contents">\u200fa.example</span>`;
    expect(warningOf(`<p dir="rtl">${link(`b.example/${part}`)}</p>`)).toBe("unchecked");
  });

  it("liest ihn auch, wenn seine Umgebung selbst nicht zu sehen ist", () => {
    Object.defineProperty(Element.prototype, "checkVisibility", {
      configurable: true,
      value(this: Element, options?: { visibilityProperty?: boolean }) {
        const { display, visibility } = getComputedStyle(this);
        return display !== "contents" && !(options?.visibilityProperty && visibility !== "visible");
      },
    });
    document.body.style.fontSize = "16px";
    const part = (style: string) => `<span style="display: contents; ${style}">a.example</span>`;
    for (const html of [
      link(part("font-size: 16px"), `style="font-size: 0"`),
      link(part("visibility: visible"), `style="visibility: hidden"`),
    ])
      expect(warningOf(`<p>${html}</p>`), html).toBe("mismatch");
    for (const html of [
      link(part(""), `style="font-size: 0"`),
      link(part(""), `style="visibility: hidden"`),
    ])
      expect(warningOf(`<p>${html}</p>`), html).toBeNull();
  });

  it("trennt Zeilen auch an einem leeren Block", () => {
    for (const block of [
      `<div style="height: 10px"></div>`,
      "<hr>",
      `<img alt="" style="display: block">`,
      "<table><tr><td></td></tr></table>",
    ])
      expect(warningOf(`<div>${link(`Shop${block}portal.example`)}</div>`), block).toBeNull();
    expect(warningOf(`<div>${link(`<div></div>a.example<hr>`)}</div>`)).toBe("mismatch");
  });

  it("schätzt die Links auch in einer sehr langen Mail ein", () => {
    // So viel Text lädt die App höchstens; im HTML steht jedes „&“ als „&amp;“.
    const text = "&".repeat(2_000_000);
    expect(warningOf(`<p>${link("Kontakt")} \u202d${text}</p>`)).toBeNull();
    expect(warningOf(`<p>${link("Kontakt")} \u202e${text}</p>`)).toBe("unchecked");
  });

  it("fragt nach, wenn ein Element eine Adresse in Text von rechts nach links teilt", () => {
    for (const html of [
      `<p dir="rtl">${link(`b.example/<span dir="ltr">a.example</span>`)}</p>`,
      `<p dir="rtl">${link(`b.example/<bdi>a.example</bdi>/x`)}</p>`,
      `<p dir="rtl">${link(`b.example/<bdi> a.example</bdi>`)}</p>`,
      `<p dir="rtl">${link(`b.example<span dir="rtl">/</span>a.example`)}</p>`,
      `<p dir="rtl">${link(`<b style="display: inline-block">b.example</b>/a.example`)}</p>`,
      `<p>\u2067${link(`b.example/<span dir="ltr">a.example</span>`)}</p>`,
      link(`b.example/<span dir="ltr">a.example</span>`, `dir="rtl"`),
      link(`<div dir="rtl">b.example/<bdi>a.example</bdi></div>`),
      // Ein Tabulator und andere Trennzeichen teilen sie ebenso (UAX #9, L1).
      `<p dir="rtl">${link("b.example/\u001fa.example")}</p>`,
      `<p dir="rtl">${link("https://b.example/\ta.example", `style="white-space: pre"`)}</p>`,
      `<p style="unicode-bidi: plaintext">א ${link(`b.example/<bdi>a.example</bdi>`)}</p>`,
    ])
      expect(warningOf(html), html).toBe("unchecked");
  });

  it("liest in Text von rechts nach links auch ohne die Zeichen, die dort ans Ende rücken", () => {
    for (const text of [
      "/a.example",
      "1/a.example",
      "192.0.2.1/a.example",
      "\u07c0a.example",
      "- https://a.example",
    ])
      expect(warningOf(`<p dir="rtl">${link(text)}</p>`), text).toBe("mismatch");
    for (const text of ["/b.example", "24.b.example", "2024.pdf", "1. Angebot", "(b.example)"])
      expect(warningOf(`<p dir="rtl">${link(text)}</p>`), text).toBeNull();
    expect(warningOf(`<p>${link("/a.example")}</p>`)).toBeNull();
    // Zwischen Ziffern und Buchstaben ohne Zeichen dazwischen rückt nichts.
    expect(
      warningOf(`<p dir="rtl">${link("1b.example", "", "https://1b.example/")}</p>`),
    ).toBeNull();
  });

  it("prüft beim Klick, was dann gilt", () => {
    const target = shown(`<style></style><p>${link("https://b.example/")}</p>`);
    expect(asked(target)).toBeNull();
    const style = document.querySelector("style") as HTMLStyleElement;
    style.textContent = "p { unicode-bidi: bidi-override; direction: rtl }";
    expect(asked(target)).toBe("unchecked");
  });

  it("lässt die Links jeder anderen Mail, wie sie sind", () => {
    for (const html of [
      `<p>شكرا ${link("https://portal.example/\u200e", "", "https://portal.example/")} مرحبا</p>`,
      `<p dir="rtl">\u2067שלום ${link("\u2068אבי\u2069 שיתף קובץ")}\u2069</p>`,
      `<p dir="rtl">${link("\u202awww.b.example\u202c")}</p>`,
      `<p dir="rtl">${link("Microsoft\u200f Office")} ${link("חשבונית\u200f.pdf")}</p>`,
      `<p dir="rtl">${link("Invoice\u200f.pdf")} ${link("קישור\u200f: \u200ehttps://b.example/x")}</p>`,
      `<p dir="rtl">${link("https://b.example/שלום/x")}</p>`,
      // Ein Datum hat keine Buchstaben, ein Satz mit Punkt oder Doppelpunkt Leerraum: keine Adressen.
      `<p dir="rtl">${link("12\u200f.3\u200f.2024")} ${link("Office 2.0\u200f: Download")}</p>`,
      // Eine Telefonnummer aus dem Adressbuch bringt LRO und PDF mit; sie kehren nichts um.
      `<p dir="rtl">${link("חייגו \u202d+49 (30) 123-456\u202c")}</p>`,
      `<p dir="rtl">${link("اتصل \u202d030 123456\u202c")}</p>`,
      `<p dir="rtl">${link("\u202d030 123456\u202c Dr. Cohen")}</p>`,
      `<p dir="rtl">${link(`<bdo dir="ltr">030 123456</bdo> משרד`)}</p>`,
      // Ein Dateiname mit arabischen oder persischen Ziffern.
      `<p dir="rtl">${link("Invoice-٢٠٢٤.pdf")} ${link("Report_۱۴۰۳-۰۹.xlsx")}</p>`,
      `<p>\u202d030 123456\u202c ${link("Kontakt")} ${link("קישור")}</p>`,
      `<p>${link("\u202d030 123456\u202c")}</p>`,
      `<p>\u202e${link("\u202eed.amrif@ofni", "", "mailto:info@firma.example")}</p>`,
      // Ein Bild hat keine Buchstaben.
      `<p>\u202e ${link(`<img alt="">`)}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">https://b.example/</span>`)}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">https://b.example</span>/`)}</p>`,
      // Word setzt leere Elemente für die Richtung.
      `<p dir="rtl">${link(`https://b.example/<span dir="rtl"></span>x`)}</p>`,
      `<p dir="rtl">${link(`קובץ <span dir="ltr">Plan.pdf</span>`)}</p>`,
      `<div dir="rtl">${link(`<div>Shop</div><div>https://b.example/x</div>`)}</div>`,
      `<div dir="rtl">${link("\n\t\tלחצו כאן\n\t\thttps://b.example/x\n\t")}</div>`,
      // Die Tabulatoren einer Einrückung werden zu Leerzeichen.
      `<div dir="rtl">${link("\n\t\t<b>Shop</b>\n\t\t<i>https://b.example/x</i>\n\t")}</div>`,
      `<p>${link(`<bdi>b</bdi>.example`)}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">Office 365 </span>ו-<span dir="ltr">Dr. Web</span>`)}</p>`,
      `<p dir="rtl">${link("\u2068Max\u2069 shared \u2068Plan.pdf\u2069")}</p>`,
      `<p dir="rtl">${link("\u2068Max\u2069 \u2068Plan.pdf\u2069")}</p>`,
      `<p>${link("a.example<br>Shop")}</p>`,
      // Ohne etwas, das von rechts nach links läuft, ordnen auch Zeichen mitten darin nichts um.
      `<p>${link("b.example\u2066/x\u2069/y")}</p>`,
      `<p>${link("\u2068Max\u2069 shared \u2068Plan 2.pdf\u2069")}</p>`,
      `<p>${link(`<img alt=""><div>Zur Rechnung\u034f</div>`)}</p>`,
    ]) {
      expect(warningOf(html), html).toBeNull();
      const given = document.createElement("body");
      given.innerHTML = html;
      expect(document.body.innerHTML).toBe(given.innerHTML);
      // Ein Klick auf jeden weiteren Link der Mail fragt ebenso wenig.
      expect([...document.querySelectorAll<HTMLElement>("a")].map(asked)).not.toContain(
        "unchecked",
      );
    }
  });
});
