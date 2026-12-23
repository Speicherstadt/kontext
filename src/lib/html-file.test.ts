import { describe, expect, it } from "vitest";
import { binaryToBytes } from "./bytes";
import { decodeHtmlFile } from "./html-file";

describe("decodeHtmlFile", () => {
  it("reads Outlook's windows-1252, where 0x80 is the euro sign", () => {
    const file = '<meta http-equiv=Content-Type content="text/html; charset=windows-1252">';
    expect(decodeHtmlFile(binaryToBytes(`${file}Gr\xfc\xdfe \x80`))).toBe(`${file}Grüße €`);
  });

  it("reads UTF-8 without a word about it, and with an unknown one", () => {
    expect(decodeHtmlFile(new TextEncoder().encode("Grüße"))).toBe("Grüße");
    expect(decodeHtmlFile(new TextEncoder().encode("<meta charset=xyz>Grüße"))).toBe(
      "<meta charset=xyz>Grüße",
    );
  });

  it("reads UTF-8 by its byte order mark, whatever the <meta> says", () => {
    // Im Editor von Windows als „UTF-8 mit BOM“ gespeichert, das <meta> von Outlook blieb stehen.
    const file = '<meta http-equiv=Content-Type content="text/html; charset=windows-1252">Grüße';
    expect(decodeHtmlFile(new TextEncoder().encode(`\ufeff${file}`))).toBe(file);
  });

  it("reads UTF-16 by its byte order mark", () => {
    expect(decodeHtmlFile(binaryToBytes("\xff\xfeA\x00\xfc\x00"))).toBe("Aü");
  });
});
