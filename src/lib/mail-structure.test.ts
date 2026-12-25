import { describe, expect, it } from "vitest";
import { bodyStructureOf, charsetOf } from "./mail-structure";

const file = { blobId: "b1", name: "Angebot.pdf", type: "application/pdf" };
const image = { blobId: "b2", name: "foto.png", type: "image/png", cid: "bild-1@kontext" };

describe("bodyStructureOf", () => {
  it("is text and HTML as alternatives without files", () => {
    expect(bodyStructureOf([])).toEqual({
      type: "multipart/alternative",
      subParts: [
        { partId: "text", type: "text/plain" },
        { partId: "html", type: "text/html" },
      ],
    });
  });

  it("puts the images with the HTML in multipart/related, the files after it", () => {
    expect(bodyStructureOf([file], [image])).toEqual({
      type: "multipart/mixed",
      subParts: [
        {
          type: "multipart/alternative",
          subParts: [
            { partId: "text", type: "text/plain" },
            {
              type: "multipart/related",
              subParts: [
                { partId: "html", type: "text/html" },
                { ...image, disposition: "inline" },
              ],
            },
          ],
        },
        { ...file, disposition: "attachment" },
      ],
    });
  });

  it("names a text file's own charset, so the recipient reads its umlauts", () => {
    const text = { blobId: "b3", name: "liste.csv", type: "text/csv", charset: "windows-1252" };
    expect(bodyStructureOf([text])).toMatchObject({
      subParts: [{}, { ...text, disposition: "attachment" }],
    });
  });
});

describe("charsetOf", () => {
  it("takes the charset a text names", () => {
    expect(charsetOf({ type: "text/plain", charset: "iso-8859-1" })).toEqual({
      charset: "iso-8859-1",
    });
  });

  it("leaves out what no one named: us-ascii stands for none (RFC 8621 §4.1.4)", () => {
    expect(charsetOf({ type: "text/plain", charset: "us-ascii" })).toEqual({});
    expect(charsetOf({ type: "text/plain", charset: null })).toEqual({});
    expect(charsetOf({ type: "application/pdf", charset: "utf-8" })).toEqual({});
  });

  it("takes nothing that could write another header", () => {
    expect(charsetOf({ type: "text/plain", charset: 'x"\r\nBcc: a@b.test' })).toEqual({});
  });
});
