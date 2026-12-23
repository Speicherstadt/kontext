import { describe, expect, it } from "vitest";
import { signaturePatches } from "./signature";

describe("signaturePatches", () => {
  it("fills name and address per sender, escaped in HTML", () => {
    const patches = signaturePatches(
      { html: "<p>[Name]<br>[E-Mail]</p><p>Weber Haustechnik</p>", text: "[Name]\n[E-Mail]" },
      [
        { id: "a", name: "Anna <Büro>", email: "anna@firma.de" },
        { id: "b", name: "Anna", email: "info@firma.de" },
      ],
    );
    expect(patches).toEqual({
      a: {
        htmlSignature: "<p>Anna &#60;Büro&#62;<br>anna@firma.de</p><p>Weber Haustechnik</p>",
        textSignature: "Anna <Büro>\nanna@firma.de",
      },
      b: {
        htmlSignature: "<p>Anna<br>info@firma.de</p><p>Weber Haustechnik</p>",
        textSignature: "Anna\ninfo@firma.de",
      },
    });
  });
});

describe("signature details", () => {
  const anna = [{ id: "a", name: "Anna Weber", email: "anna@weber.test" }];
  const details = { phone: "07223 4711-12", mobile: "", position: "Büro", department: "" };

  it("fills phone, mobile, position and department and drops lines left empty (text)", () => {
    const text =
      "[Name]\n[Position] · [Abteilung]\nTel. [Telefon]\nMobil [Mobil]\n\nWeber Haustechnik";
    expect(signaturePatches({ html: "", text }, anna, details).a?.textSignature).toBe(
      "Anna Weber\nTel. 07223 4711-12\n\nWeber Haustechnik",
    );
  });

  it("drops a line of a paragraph with its <br>, and a paragraph of nothing else (HTML)", () => {
    const html =
      "<p>[Name]<br>[Position]<br>Mobil [Mobil]</p><p><strong>Abteilung:</strong> [Abteilung]</p><p></p><p>Tel. [Telefon]</p>";
    expect(signaturePatches({ html, text: "" }, anna, details).a?.htmlSignature).toBe(
      "<p>Anna Weber<br>Büro</p><p></p><p>Tel. 07223 4711-12</p>",
    );
  });

  it("drops a first line too and escapes what people entered", () => {
    expect(
      signaturePatches({ html: "<p>Mobil [Mobil]<br>[Position]</p>", text: "" }, anna, {
        ...details,
        position: "Chef <&> Büro",
      }).a?.htmlSignature,
    ).toBe("<p>Chef &#60;&#38;&#62; Büro</p>");
  });

  it("keeps everything as it was without placeholders of details", () => {
    expect(
      signaturePatches({ html: "<p>[Name]</p><p></p><p>Weber</p>", text: "[Name]" }, anna).a,
    ).toEqual({
      htmlSignature: "<p>Anna Weber</p><p></p><p>Weber</p>",
      textSignature: "Anna Weber",
    });
  });
});

describe("signature details, review", () => {
  const anna = [{ id: "a", name: "Anna Weber", email: "anna@weber.test" }];

  it("keeps a heading before a line that goes", () => {
    const html = "<h3>Weber Haustechnik</h3><p>Mobil [Mobil]<br>[Name]</p>";
    expect(signaturePatches({ html, text: "" }, anna).a?.htmlSignature).toBe(
      "<h3>Weber Haustechnik</h3><p>Anna Weber</p>",
    );
  });

  it("puts in what people entered literally, $ and placeholders included", () => {
    const details = { phone: "", mobile: "", position: "Kasse $& [Abteilung]", department: "Büro" };
    const patches = signaturePatches(
      { html: "<p>[Position]</p>", text: "[Position]" },
      anna,
      details,
    );
    expect(patches.a).toEqual({
      htmlSignature: "<p>Kasse $&#38; [Abteilung]</p>",
      textSignature: "Kasse $& [Abteilung]",
    });
  });

  it("drops a table row whose placeholder stays empty, its label cell too", () => {
    const html =
      "<table><colgroup><col><col></colgroup><tbody>" +
      "<tr><td><p>Telefon</p></td><td><p>[Telefon]</p></td></tr>" +
      "<tr><td><p>E-Mail</p></td><td><p>[E-Mail]</p></td></tr></tbody></table>";
    expect(signaturePatches({ html, text: "" }, anna).a?.htmlSignature).toBe(
      "<table><colgroup><col><col></colgroup><tbody>" +
        "<tr><td><p>E-Mail</p></td><td><p>anna@weber.test</p></td></tr></tbody></table>",
    );
  });

  it("drops a table that loses all its rows", () => {
    const html =
      "<table><tbody><tr><td><p>Mobil [Mobil]</p></td></tr></tbody></table><p>[Name]</p>";
    expect(signaturePatches({ html, text: "" }, anna).a?.htmlSignature).toBe("<p>Anna Weber</p>");
  });
});

describe("signature from HTML source", () => {
  const anna = [{ id: "a", name: "Anna Weber", email: "anna@weber.test" }];
  const fill = (html: string, details = {}) =>
    signaturePatches({ html, text: "" }, anna, {
      phone: "",
      mobile: "",
      position: "",
      department: "",
      ...details,
    }).a?.htmlSignature;

  it("drops only the line in the cell of a layout table, not the row with the logo", () => {
    const html =
      '<div data-signature-html=""><table><tbody><tr><td width="132"><img src="l.png"></td>' +
      '<td><strong>[Name]</strong><br>Direkt: <a href="tel:[Telefon]" style="color:#007FA3">[Telefon]</a><br>' +
      "Weber Haustechnik</td></tr></tbody></table></div>";
    expect(fill(html)).toBe(
      '<div data-signature-html=""><table><tbody><tr><td width="132"><img src="l.png"></td>' +
        "<td><strong>Anna Weber</strong><br>Weber Haustechnik</td></tr></tbody></table></div>",
    );
    expect(fill(html, { phone: "4711" })).toContain(
      '<a href="tel:4711" style="color:#007FA3">4711</a><br>Weber Haustechnik',
    );
  });

  it("keeps the row a logo beside several rows starts in, and its cells", () => {
    const html =
      '<table><tbody><tr><td rowspan="2"><img src="l.png"></td><td style="padding:0">[Position]</td></tr>' +
      "<tr><td>[Name]</td></tr></tbody></table>";
    expect(fill(html)).toBe(
      '<table><tbody><tr><td rowspan="2"><img src="l.png"></td><td style="padding:0"></td></tr>' +
        "<tr><td>Anna Weber</td></tr></tbody></table>",
    );
  });

  it("drops the icon in front of a missing number with its line", () => {
    expect(fill('<p>[Name]<br><img src="phone.png"> [Mobil]</p>')).toBe("<p>Anna Weber</p>");
    expect(
      fill(
        '<table><tbody><tr><td><img src="phone.png"></td><td>[Mobil]</td></tr><tr><td></td><td>[Name]</td></tr></tbody></table>',
      ),
    ).toBe("<table><tbody><tr><td></td><td>Anna Weber</td></tr></tbody></table>");
  });

  it("drops the label beside a missing number, so none stands beside another one's", () => {
    const row = (labels: string, values: string) =>
      `<table><tbody><tr><td>${labels}</td><td>${values}</td></tr></tbody></table>`;
    const paragraphs = row("<p>Telefon</p><p>Mobil</p>", "<p>[Telefon]</p><p>[Mobil]</p>");
    expect(fill(paragraphs, { mobile: "0171" })).toBe(row("<p>Mobil</p>", "<p>0171</p>"));
    const breaks = row("Telefon<br>Mobil<br>E-Mail", "[Telefon]<br>[Mobil]<br>[E-Mail]");
    expect(fill(breaks, { phone: "4711" })).toBe(
      row("Telefon<br>E-Mail", "4711<br>anna@weber.test"),
    );
  });

  it("keeps what stands beside a line that names its own number", () => {
    const html =
      "<table><tbody><tr><td>Weber GmbH<br>Hauptstr. 1</td><td>Tel. [Telefon]<br>Mobil [Mobil]</td></tr></tbody></table>";
    expect(fill(html, { phone: "4711" })).toBe(
      "<table><tbody><tr><td>Weber GmbH<br>Hauptstr. 1</td><td>Tel. 4711</td></tr></tbody></table>",
    );
  });

  it("empties the label too in the row a logo beside several rows starts in", () => {
    const html =
      '<table><tbody><tr><td rowspan="2"><img src="l.png"></td><td>Telefon</td><td>[Telefon]</td></tr>' +
      "<tr><td>Name</td><td>[Name]</td></tr></tbody></table>";
    expect(fill(html)).toBe(
      '<table><tbody><tr><td rowspan="2"><img src="l.png"></td><td></td><td></td></tr>' +
        "<tr><td>Name</td><td>Anna Weber</td></tr></tbody></table>",
    );
  });

  it("keeps the text and the logo in front of a block whose line goes", () => {
    // So schreibt Gmail seine Signaturen: die erste Zeile lose, jede weitere in einem <div>.
    expect(fill("<div>[Name]<div>[Position]</div><div>Weber Haustechnik</div></div>")).toBe(
      "<div>Anna Weber<div>Weber Haustechnik</div></div>",
    );
    const cell = (html: string) =>
      `<table><tbody><tr><td><img src="l.png">${html}</td></tr></tbody></table>`;
    expect(fill(cell("<p>[Position]</p><p>[Name]</p>"))).toBe(cell("<p>Anna Weber</p>"));
    const inner = (html: string) => `<table><tbody><tr><td>${html}</td></tr></tbody></table>`;
    expect(fill(cell(inner("[Position]<br>[Name]")))).toBe(cell(inner("Anna Weber")));
  });
});
