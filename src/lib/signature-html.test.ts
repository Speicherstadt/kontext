import { describe, expect, it } from "vitest";
import { htmlToText } from "./html";
import {
  cleanSignature,
  foldPictures,
  isHtmlSignature,
  losesFormatting,
  markedSignature,
  signatureParts,
  signaturePictures,
  unfoldPictures,
  unmarkedSignature,
  withoutMissingPictures,
  withoutSignatureMarks,
} from "./signature-html";

/** Die acht Bytes, mit denen ein PNG beginnt. */
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const GIF = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

/** Gebaut wie eine Signatur aus einem anderen Mailprogramm: Tabelle als Layout, Logo, Symbole. */
const LAYOUT = `<!-- Vorlage -->
<table role="presentation" cellpadding="0" width="620" style="width:620px;font-family:Arial,Helvetica,sans-serif;mso-table-lspace:0pt;">
  <tbody><tr>
    <td width="132" valign="middle" style="width:132px;padding:0;">
      <a href="https://weber.test/"><img src="cid:A72D@x?targetId=1&amp;b=2" alt="Weber &amp; mehr" width="132"></a>
    </td>
    <td style="font-size:13px;">
      <strong>Weber Haustechnik</strong><br>
      Tel.: <a href="tel:+4972234711">07223 4711</a><br>
      <img src="${PNG}" alt="LinkedIn" width="22">
      <img src="https://weber.test/i.png" alt="Instagram" style="width:22px">
    </td>
  </tr></tbody>
</table>`;

describe("cleanSignature", () => {
  it("takes out scripts, event attributes, forms and stylesheets", () => {
    const html = cleanSignature(
      '<style>p{color:red}</style><p onclick="x()">Hallo<script>x()</script></p>' +
        '<form action="https://x.test"><input name="a"></form><a href="javascript:x()">Link</a>' +
        '<img src="x" onerror="x()"><iframe src="https://x.test"></iframe><svg onload="x()"></svg>',
    );
    expect(html).toContain("Hallo");
    expect(html).not.toMatch(/script|onclick|onerror|onload|<form|<input|<iframe|<svg|<style/i);
  });

  it("keeps layout tables and inline styles with the font", () => {
    const html = cleanSignature(LAYOUT);
    expect(html).toContain(
      'style="width:620px;font-family:Arial,Helvetica,sans-serif;mso-table-lspace:0pt;"',
    );
    expect(html).toContain('<td width="132" valign="middle" style="width:132px;padding:0;">');
    expect(html).toContain('href="tel:+4972234711"');
  });

  it("keeps a picture's local URL, as a draft opened again has it, but no such link", () => {
    expect(cleanSignature('<img src="blob:http://x/1" data-cid="a@b">')).toBe(
      '<img src="blob:http://x/1" data-cid="a@b">',
    );
    expect(cleanSignature('<a href="blob:http://x/1">x</a>')).toBe("<a>x</a>");
  });
});

describe("the mark of an HTML signature", () => {
  it("is found again and comes off", () => {
    const marked = markedSignature("<table></table>");
    expect(isHtmlSignature(marked)).toBe(true);
    expect(unmarkedSignature(marked)).toBe("<table></table>");
    expect(isHtmlSignature("<p>Anna</p>")).toBe(false);
    expect(unmarkedSignature("<p>Anna</p>")).toBe("<p>Anna</p>");
  });

  it("goes from a quoted mail, which stays editable", () => {
    const quoted = `<div style="color:red" data-signature-html="">A</div><p>data-signature-html=""</p>`;
    expect(withoutSignatureMarks(quoted)).toBe(
      '<div style="color:red">A</div><p>data-signature-html=""</p>',
    );
  });

  it("makes no attribute that runs out of a foreign one when it takes the marks out", () => {
    const quoted = '<div title="a" data-signature-htmlonclick="alert(1)">A</div>';
    const left = new DOMParser().parseFromString(withoutSignatureMarks(quoted), "text/html");
    expect(left.querySelector("div")?.hasAttribute("onclick")).toBe(false);
  });
});

describe("pictures of a signature", () => {
  it("shows a name instead of the data and leaves the rest of the source as written", () => {
    const { html, pictures } = foldPictures({ html: LAYOUT, pictures: {} });
    expect(html).toBe(LAYOUT.replace(PNG, "bild-1"));
    expect(pictures).toEqual({ "bild-1": PNG });
  });

  it("asks for a picture whose base64 is broken, and does not save it", () => {
    const pasted = '<p>Weber<img src="data:image/png;base64,iVBORw0KGgo==" alt="Logo"></p>';
    const source = foldPictures({ html: pasted, pictures: {} });
    expect(signaturePictures(source).map(({ state }) => state)).toEqual(["missing"]);
    expect(unfoldPictures(source)).toBe("<p>WeberLogo</p>");
    expect(withoutMissingPictures(pasted)).toEqual({ html: "<p>Weber</p>", missing: ["Logo"] });
  });

  it("gives each picture a name that is not taken", () => {
    const { html, pictures } = foldPictures({
      html: `<img src="bild-1"><img src='${PNG}'><img src="${GIF}">`,
      pictures: { "bild-1": GIF },
    });
    expect(html).toBe('<img src="bild-1"><img src="bild-2"><img src="bild-3">');
    expect(pictures).toEqual({ "bild-1": GIF, "bild-2": PNG, "bild-3": GIF });
  });

  it("takes over a picture that calls itself image/jpg, by its registered name", () => {
    const { html, pictures } = foldPictures({
      html: '<img src="data:image/jpg;base64,/9j/">',
      pictures: {},
    });
    expect(html).toBe('<img src="bild-1">');
    expect(pictures).toEqual({ "bild-1": "data:image/jpeg;base64,/9j/" });
  });

  it("counts a picture whose data is cut off as missing, and a mail can still be written", () => {
    const source = foldPictures({
      html: `<img src="data:image/png;base64,iVBORw0KG..." alt="Logo"><img src="${PNG}">`,
      pictures: {},
    });
    expect(signaturePictures(source).map(({ state }) => state)).toEqual(["missing", "embedded"]);
    // Fünf Zeichen sind kein base64 (RFC 4648, 4); so gespeichert, ließe sich keine Mail beginnen.
    expect(signatureParts('<img src="data:image/png;base64,iVBOR">', () => "a@b").parts).toEqual(
      [],
    );
  });

  it("says which are in it, on the web, or still missing", () => {
    expect(signaturePictures(foldPictures({ html: LAYOUT, pictures: {} }))).toEqual([
      { src: "cid:A72D@x?targetId=1&b=2", label: "Weber & mehr", width: 132, state: "missing" },
      { src: "bild-1", label: "LinkedIn", width: 22, state: "embedded" },
      { src: "https://weber.test/i.png", label: "Instagram", width: 22, state: "web" },
    ]);
  });

  it("names a picture from Word by its file, one from a mail not by its cid", () => {
    const names = (html: string) =>
      signaturePictures({ html, pictures: {} }).map(({ label }) => label);
    expect(names('<img src="file:///C:/Temp/Weber-Dateien/image001.png">')).toEqual([
      "image001.png",
    ]);
    expect(names('<img src="cid:abc">')).toEqual([""]);
  });

  it("puts an uploaded picture where the source refers to it, the text of one still missing", () => {
    const folded = foldPictures({ html: LAYOUT, pictures: {} });
    expect(unfoldPictures(folded)).toContain('<a href="https://weber.test/">Weber &amp; mehr</a>');
    const uploaded = { ...folded.pictures, "cid:A72D@x?targetId=1&b=2": GIF };
    const html = unfoldPictures({ html: folded.html, pictures: uploaded });
    expect(html).toContain(`<img src="${GIF}" alt="Weber &amp; mehr" width="132">`);
    expect(html).toContain(`src="${PNG}"`);
    expect(html).not.toContain("cid:");
  });

  it("drops the source's line breaks, so the text part reads like the signature", () => {
    const html = unfoldPictures(foldPictures({ html: LAYOUT, pictures: {} }));
    expect(html).not.toContain("\n");
    // Zwischen zwei Symbolen bleibt der Abstand.
    expect(html).toMatch(/LinkedIn"[^>]*> <img/);
    expect(htmlToText(html)).toBe("Weber & mehr\tWeber Haustechnik\nTel.: 07223 4711");
  });

  it("leaves no blank in front of the lines when each is a block of its own", () => {
    // So legt Outlook seine Signaturen ab: ein <p> je Zeile, dazwischen Leerzeilen.
    const html = unfoldPictures({
      html: "<p>Anna Weber</p>\n\n<p>Weber Haustechnik</p>\n<ul>\n  <li>Bad</li>\n  <li>Heizung</li>\n</ul>\n<div>Tel. 4711</div>",
      pictures: {},
    });
    expect(htmlToText(html)).toBe("Anna Weber\nWeber Haustechnik\nBad\nHeizung\nTel. 4711");
  });

  it.each([
    ["<div>Anna Weber\n  <div>Weber Haustechnik</div>\n  <div>Tel. 4711</div>\n</div>"],
    ["<div>Anna Weber<div>Weber Haustechnik</div><div>Tel. 4711</div></div>"],
    ["<span><p>Anna Weber</p></span><div>Weber Haustechnik</div><div>Tel. 4711</div>"],
    [
      "<b>Anna Weber</b>\n<table>\n<tr><td>Weber Haustechnik</td></tr>\n<tr><td>Tel. 4711</td></tr>\n</table>",
    ],
  ])("keeps a loose first line apart from the block after it: %s", (source) => {
    // So schreibt Gmail seine Signaturen: die erste Zeile lose, jede weitere in einem <div>.
    const html = unfoldPictures({ html: source, pictures: {} });
    expect(htmlToText(html)).toBe("Anna Weber\nWeber Haustechnik\nTel. 4711");
    expect(unfoldPictures({ html, pictures: {} })).toBe(html);
  });

  it("leaves out of pasted HTML what nobody can load, and names it", () => {
    const pasted = `<p>Weber<img src="file:///C:/logo.png"><img src="${PNG}"></p>`;
    expect(withoutMissingPictures(pasted)).toEqual({
      html: `<p>Weber<img src="${PNG}"></p>`,
      missing: ["logo.png"],
    });
  });
});

describe("a signature file from Outlook", () => {
  const OUTLOOK = `<html><head><style><!--
 /* Font Definitions */
 @font-face {font-family:Calibri; panose-1:2 15 5 2 2 2 4 3 2 4;}
 @media print { p { color:red; } }
 p.MsoNormal, li.MsoNormal
	{margin:0cm;
	mso-pagination:widow-orphan;
	font-size:11.0pt;
	font-family:"Calibri",sans-serif;}
 p {margin:1cm; color:#123456}
 a:link {color:#0563C1;}
--></style></head><body lang="DE" style="font-family:Arial">
<p class="MsoNormal" style="font-size:9pt">Anna <a href="https://weber.test">Web</a></p></body></html>`;
  const shown = () => {
    const div = document.createElement("div");
    div.innerHTML = unfoldPictures({ html: OUTLOOK, pictures: {} });
    return div;
  };

  it("keeps the fonts and spacing of its stylesheet, each at its element", () => {
    const line = shown().querySelector("p")!;
    // Genauere Regel vor allgemeiner (CSS Cascade 4, 6.1), das eigene style vor beiden.
    expect(line.style.marginTop).toBe("0cm");
    expect(line.style.color).toBe("rgb(18, 52, 86)");
    expect(line.style.fontFamily).toContain("Calibri");
    expect(line.style.fontSize).toBe("9pt");
    expect(line.getAttribute("style")).not.toContain("mso-");
    expect(shown().innerHTML).not.toMatch(/<style|font-face|red/);
  });

  it("keeps the font of its <body>", () => {
    expect((shown().firstElementChild as HTMLElement).style.fontFamily).toBe("Arial");
  });

  it("colours its links", () => {
    expect(shown().querySelector("a")!.style.color).toBe("rgb(5, 99, 193)");
  });
});

describe("signatureParts", () => {
  it("survives a picture whose base64 is broken, so mails can still be written", () => {
    const broken = '<p>Weber<img src="data:image/png;base64,iVBORw0KGgo=="></p>';
    expect(() => signatureParts(broken, () => "bild-a@kontext")).not.toThrow();
    expect(signatureParts(broken, () => "bild-a@kontext").parts).toEqual([]);
  });

  it("makes every embedded picture a part with its Content-ID", () => {
    const { html, parts } = signatureParts(
      `<p><img src="${PNG}"><img src="https://weber.test/i.png" data-cid="fremd@x"></p>`,
      () => "bild-a@kontext",
    );
    expect(parts).toEqual([
      {
        cid: "bild-a@kontext",
        name: "signatur-1.png",
        type: "image/png",
        bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      },
    ]);
    expect(html).toBe(
      `<p><img src="${PNG}" data-cid="bild-a@kontext"><img src="https://weber.test/i.png"></p>`,
    );
  });
});

describe("losesFormatting", () => {
  it("does not mind what the editor only writes differently", () => {
    expect(
      losesFormatting(
        "<div><b>Weber</b> <i>x</i></div>",
        "<p><strong>Weber</strong> <em>x</em></p>",
      ),
    ).toBe(false);
  });

  it("sees a lost font, a lost width and a lost picture", () => {
    expect(losesFormatting('<p style="font-family:Arial">x</p>', "<p>x</p>")).toBe(true);
    const cell = (attributes: string) =>
      `<table><tbody><tr><td${attributes}>x</td></tr></tbody></table>`;
    expect(losesFormatting(cell(' width="16"'), cell(""))).toBe(true);
    expect(losesFormatting('<p><img src="https://x.test/a.png"></p>', "<p></p>")).toBe(true);
  });

  it("sees a lost spacing of a layout table and a lost background picture", () => {
    const table = (attributes: string) =>
      `<table${attributes}><tbody><tr><td>x</td></tr></tbody></table>`;
    for (const attribute of ["cellpadding", "cellspacing", "background"])
      expect(losesFormatting(table(` ${attribute}="0"`), table(""))).toBe(true);
  });
});
