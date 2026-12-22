import { describe, expect, it } from "vitest";
import { cpuTime } from "../../src/lib/cpu-time";
import { mailFacts } from "./eml";

const receivedAt = (date: string) => mailFacts(`Date: ${date}\n\n`).receivedAt;

describe("mailFacts", () => {
  it("reads Message-ID, date and read state, also readpst's doubled date", () => {
    const raw = [
      "Date: Mon, 29 Oct 2001 22:16:28 -0800 (PST),Mon, 29 Oct 2001 22:16:28 -0800  (PST)",
      "Message-ID: <FBULX@zlsvr22>",
      "Subject: Test",
      "Status: RO",
      "",
      "Status: not a header",
    ].join("\r\n");
    expect(mailFacts(raw)).toEqual({
      messageId: "FBULX@zlsvr22",
      receivedAt: "2001-10-30T06:16:28Z",
      seen: true,
    });
  });

  it("reads the first date up to the zone in brackets before the comma, whatever follows", () => {
    expect(receivedAt("Mon, 29 Oct 2001 22:16:28 -0800 \t(PST) , (CET), kaputt (x")).toBe(
      "2001-10-30T06:16:28Z",
    );
    // Nur Großbuchstaben in der Klammer trennen zwei Daten.
    expect(receivedAt("Mon, 29 Oct 2001 22:16:28 -0800 (Pst), kaputt")).toBeNull();
  });

  it("reads a date without the comment in brackets at its end", () => {
    expect(receivedAt("29 Oct 2001 22:16:28 -0800 (Pacific Standard Time)  ")).toBe(
      "2001-10-30T06:16:28Z",
    );
    expect(receivedAt("29 Oct 2001 22:16:28 -0800 ((PST)")).toBe("2001-10-30T06:16:28Z");
    expect(receivedAt("29 Oct 2001 22:16:28 -0800 (PST) kaputt")).toBeNull();
  });

  // Geprüft wird ein Verhältnis, nicht die Dauer; die Grenze ist das Zwanzigfache.
  it.each([
    ["spaces", " "],
    ["opening brackets", "("],
  ])("reads a date of %s in about the time of one of letters", (_, fill) => {
    const facts = (char: string) => () =>
      Array.from({ length: 20 }, () => receivedAt(`x${char.repeat(5000)}y`));
    expect(cpuTime(facts(fill)) / cpuTime(facts("a"))).toBeLessThan(20);
  });

  it("copes with missing fields and folded lines", () => {
    expect(mailFacts("Subject: a\n b\nDate: kaputt\n\nHallo")).toEqual({
      messageId: null,
      receivedAt: null,
      seen: false,
    });
    expect(mailFacts("Message-ID:\n <x@y>\n\n").messageId).toBe("x@y");
  });
});
