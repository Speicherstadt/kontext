import { describe, expect, it } from "vitest";
import { FORWARD_MARKER } from "./compose";
import { missingPart } from "./empty-mail";
import { quoteHtml } from "./html";

const signature = '<p>Jonas Weber<br>Weber Haustechnik</p><img src="logo.png">';
const signed = (text: string) => `${text}<p></p>${signature}`;
const quote = quoteHtml("Am 24.10.2026 um 09:31 schrieb Markus:", "<p>Wann kommen Sie?</p>");
const mail = (over: Partial<Parameters<typeof missingPart>[0]> = {}) =>
  missingPart({ subject: "Termin", html: "<p>Hallo</p>", signature: "", attached: false, ...over });

describe("missingPart", () => {
  it("nichts fehlt mit Betreff und Text", () => {
    expect(mail()).toBeNull();
    expect(mail({ html: signed("<p>Hallo</p>"), signature })).toBeNull();
  });

  it("nennt, was fehlt; Leerzeichen zählen nicht", () => {
    expect(mail({ subject: "  " })).toBe("subject");
    expect(mail({ html: "<p>&nbsp;</p><p></p>" })).toBe("text");
    expect(mail({ subject: "", html: "<p></p>" })).toBe("both");
  });

  it("die Signatur und das Zitat sind kein Text", () => {
    expect(mail({ html: signed("<p></p>"), signature })).toBe("text");
    expect(mail({ html: quote })).toBe("text");
    expect(mail({ html: `${signed("<p></p>")}${quote}`, signature })).toBe("text");
    expect(mail({ html: `${signed("<p>Morgen.</p>")}${quote}`, signature })).toBeNull();
  });

  it("ein Anhang, ein eingefügtes Bild oder eine Weiterleitung genügt statt Text", () => {
    expect(mail({ html: "<p></p>", attached: true })).toBeNull();
    expect(mail({ html: "", subject: "", attached: true })).toBe("subject");
    expect(mail({ html: signed('<p><img src="blob:1"></p>'), signature })).toBeNull();
    expect(mail({ html: `<p></p><p>${FORWARD_MARKER}<br>Von: A</p><p>Text</p>` })).toBeNull();
  });

  it("eine weitergeleitete Mail im Zitat macht die leere Antwort nicht voll", () => {
    const html = quoteHtml("Am 1.10.2026 schrieb Anna:", `<p>${FORWARD_MARKER}</p>`);
    expect(mail({ html })).toBe("text");
  });
});
