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
      link("<b>\u202e</b><i>elpmaxe.a/x</i>"),
      link("\u202e/x/elpmaxe.a//:sptth", `style="display: block"`),
      // Ein LRO kehrt hebräische und arabische Buchstaben um.
      link("\u202dאב.example\u202c", "", "https://אב.example/"),
      `<p>\u202dתל ${link("אב.example", "", "https://אב.example/")}</p>`,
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

  it("fragt nach, wenn mitten in einer Adresse ein Zeichen steht, das umordnen kann", () => {
    for (const text of [
      "\u2067b.example/\u200fa.example\u2069",
      // Punkt und Leerraum zählen wie in der Prüfung: „。“ ist einer, unsichtbare Zeichen am Ende nicht.
      "\u2067b。example/\u200fa。example\u2069",
      "\u2067b.example/\u200fa.example \u200b\u2069",
      // Mit Leerraum ist es eine Adresse, wenn Doppelpunkt und zwei Schrägstriche darin stehen.
      "https://b.example/ \u200fa.example",
      // R, AL und AN ohne Buchstaben zu sein (DerivedBidiClass.txt).
      ...["\u070f", "\u0600", "\u0661/", "\u05c0", "\u06d4", "\u07c0"].map(
        (sign) => `b.example/${sign}a.example`,
      ),
      // Leerraum am Rand eines Isolats rückt an den Rand des Texts.
      "b.example/\u2068 \u2068a.example",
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

  it("fragt nach, wenn ein Element eine Adresse in Text von rechts nach links teilt", () => {
    for (const html of [
      `<p dir="rtl">${link(`b.example/<span dir="ltr">a.example</span>`)}</p>`,
      `<p dir="rtl">${link(`b.example/<bdi>a.example</bdi>/x`)}</p>`,
      `<p dir="rtl">${link(`b.example/<bdi> a.example</bdi>`)}</p>`,
      `<p dir="rtl">${link(`b.example<span dir="rtl">/</span>a.example`)}</p>`,
      `<p dir="rtl">${link(`<b style="display: inline-block">b.example</b>/a.example`)}</p>`,
      `<p>\u2067${link(`b.example/<span dir="ltr">a.example</span>`)}</p>`,
      link(`b.example/<span dir="ltr">a.example</span>`, `dir="rtl"`),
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
      `<p>\u202d030 123456\u202c ${link("Kontakt")} ${link("קישור")}</p>`,
      `<p>\u202e</p><p>${link("Kontakt")}</p>`,
      `<p>${link("\u202d030 123456\u202c")}</p>`,
      `<p>\u202e${link("\u202eed.amrif@ofni", "", "mailto:info@firma.example")}</p>`,
      // Ein Knopf ist ein eigener Absatz, ein Bild hat keine Buchstaben.
      `<p>\u202e ${link("Zur Rechnung", `style="display: block"`)} ${link(`<img alt="">`)}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">https://b.example/</span>`)}</p>`,
      `<p dir="rtl">${link(`<span dir="ltr">https://b.example</span>/`)}</p>`,
      `<p dir="rtl">${link(`קובץ <span dir="ltr">Plan.pdf</span>`)}</p>`,
      `<div dir="rtl">${link(`<div>Shop</div><div>https://b.example/x</div>`)}</div>`,
      `<div dir="rtl">${link("\n\t\tלחצו כאן\n\t\thttps://b.example/x\n\t")}</div>`,
      `<p>${link(`<bdi>b</bdi>.example`)}</p>`,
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
