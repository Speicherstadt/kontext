import { describe, expect, it } from "vitest";
import { mailKey, mailPart } from "./mail-id";

describe("mailPart", () => {
  it("bleibt gleich, wenn Stalwart die Unterhaltung mit einer anderen zusammenlegt", () => {
    // Beide Paare stammen von einem Stalwart 1.3.2.
    expect(mailPart("caaaaaar")).toBe(mailPart("buaaaaar"));
    expect(mailPart("buaaaaan")).toBe(mailPart("byaaaaan"));
    expect(mailKey("jonas", "caaaaaar")).toBe(mailKey("jonas", "buaaaaar"));
  });

  it("unterscheidet zwei Mails derselben Unterhaltung, auch mit großer Nummer", () => {
    expect(mailPart("caaaaaar")).not.toBe(mailPart("caaaaaas"));
    // Das siebte Zeichen von hinten gehört zu beiden Teilen: b und c nennen verschiedene Mails,
    // b und f dieselbe.
    expect(mailPart("bbaaaaar")).not.toBe(mailPart("bcaaaaar"));
    expect(mailPart("bbaaaaar")).toBe(mailPart("bfaaaaar"));
  });

  it("nennt die Mail wie eine Kennung ohne Unterhaltung", () => {
    expect(mailPart("caaaaaar")).toBe("r");
    expect(mailPart("caaaaaaa")).toBe("a");
    expect(mailPart("r")).toBe("r");
  });

  it("lässt Kennungen, die nicht von Stalwart stammen, wie sie sind", () => {
    for (const id of ["jonas-mail-12", "M1234567", "", "abcdefghijklmnop"])
      expect(mailPart(id)).toBe(id);
  });
});
