import { describe, expect, it } from "vitest";
import { attachmentMention, ownText } from "./attachment-reminder";
import { missingPart } from "./empty-mail";
import { quoteHtml } from "./html";

const quote = quoteHtml("Am 24.10.2026 um 09:31 schrieb Markus:", "<p>Wann kommen Sie?</p>");

describe("Antwort unter dem Zitat", () => {
  it("zählt als Text", () => {
    const html = `${quote}<p>Morgen um neun passt mir.</p>`;
    expect(missingPart({ subject: "Re: Termin", html, signature: "", attached: false })).toBeNull();
  });

  it("erinnert an den vergessenen Anhang", () => {
    expect(attachmentMention("Re: Termin", ownText(`${quote}<p>Plan ist anbei.</p>`))).toBe(
      "anbei",
    );
  });
});
