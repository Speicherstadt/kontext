import { describe, expect, it } from "vitest";
import { gapLabels, gapsAsSource, withoutGaps } from "./signature-gaps";
import {
  fillNameless,
  foldPictures,
  pastedWithGaps,
  unfoldForEditing,
  unfoldPictures,
} from "./signature-html";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("ein Bild, das mit dem HTML nicht mitkam", () => {
  const source = {
    html: '<p><img src="cid:a" alt="Logo" width="132"><img src="bild-1"><img src="https://weber.test/x.png"></p>',
    pictures: { "bild-1": PNG },
  };

  it("steht beim Bearbeiten als Platzhalter an seiner Stelle, ohne etwas zu laden", () => {
    const html = unfoldForEditing(source);
    expect(html).toBe(
      `<p><img alt="Logo" width="132" data-picture="cid:a"><img src="${PNG}" data-picture="bild-1"><img src="https://weber.test/x.png" data-picture="https://weber.test/x.png"></p>`,
    );
    expect(gapLabels(html)).toEqual(["Logo"]);
  });

  it("wird beim Speichern zu seinem Alternativtext", () => {
    const saved = unfoldPictures(source);
    expect(saved).toBe(`<p>Logo<img src="${PNG}"><img src="https://weber.test/x.png"></p>`);
    expect(withoutGaps('<p>Weber<img alt="Logo" data-picture="cid:a"></p>')).toBe(
      "<p>WeberLogo</p>",
    );
  });

  it("steht im Quelltext wieder mit seinem Verweis", () => {
    expect(gapsAsSource('<p><img alt="Logo" data-picture="cid:a"></p>')).toBe(
      '<p><img alt="Logo" src="cid:a"></p>',
    );
  });

  it("bleibt als Platzhalter stehen, wenn das HTML in den Editor eingefügt wird", () => {
    const html = pastedWithGaps(`<p>Weber<img src="file:///C:/logo.png"><img src="${PNG}"></p>`);
    expect(html).toBe(`<p>Weber<img data-picture="file:///C:/logo.png"><img src="${PNG}"></p>`);
    expect(gapLabels(html)).toEqual(["logo.png"]);
  });

  it("übernimmt keine Kennzeichnung aus fremdem HTML", () => {
    const foreign = `<p><img src="${PNG}" data-picture="x"></p>`;
    expect(unfoldPictures(foldPictures({ html: foreign, pictures: {} }))).toBe(
      `<p><img src="${PNG}"></p>`,
    );
  });

  it("bekommt ohne Verweis im Quelltext einen Namen, sobald es da ist", () => {
    const html = `<!-- <img alt="alt"> --><img src="bild-1"><IMG alt="a > b"><img src='' alt="zwei">`;
    const first = fillNameless({ html, pictures: { "bild-1": PNG } }, 0, PNG);
    expect(first.html).toBe(
      `<!-- <img alt="alt"> --><img src="bild-1"><IMG src="bild-2" alt="a > b"><img src='' alt="zwei">`,
    );
    const both = fillNameless(first, 0, PNG);
    expect(both.html).toContain('<img src="bild-3" alt="zwei">');
    expect(Object.keys(both.pictures)).toEqual(["bild-1", "bild-2", "bild-3"]);
  });

  it("behält seinen Verweis, wenn man es im Editor ausschneidet und wieder einfügt", () => {
    const cut = '<p>Weber<img data-picture="file:///C:/logo.png"><img data-picture="cid:a"></p>';
    expect(pastedWithGaps(cut)).toBe(cut);
  });

  it("geht ohne die Knöpfe der Vorschau hinaus, wenn man die Signatur dort kopiert", () => {
    const copied = `<p><img src="${PNG}" alt="Logo" data-picture="bild-1" role="button" tabindex="0" aria-label="Logo ersetzen"></p>`;
    expect(unfoldPictures(foldPictures({ html: copied, pictures: {} }))).toBe(
      `<p><img src="${PNG}" alt="Logo"></p>`,
    );
  });
});
