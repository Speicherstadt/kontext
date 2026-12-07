import { describe, expect, it } from "vitest";
import { impersonatedColleague, nameKey } from "./colleague-name";

const JONAS = { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" };
const MAX = { name: "Max Becker", email: "max@weber-haustechnik.test" };
const SOLO = { name: "Sandra", email: "sandra@weber-haustechnik.test" };
const COLLEAGUES = [JONAS, MAX, SOLO];
const OWN = ["weber-haustechnik.test", "weber-solar.test"];

const from = (name: string | null, email: string) => ({ name, email });
const check = (name: string | null, email: string) =>
  impersonatedColleague(from(name, email), COLLEAGUES, OWN);

describe("nameKey", () => {
  it("ignores case, accents, umlauts, punctuation and order", () => {
    const key = nameKey("Jonas Weber");
    for (const name of [
      "Weber, Jonas",
      "JONAS WEBER",
      "Jonas Wéber",
      "  jonas   weber. ",
      "Wéber Jonas",
    ])
      expect(nameKey(name)).toBe(key);
    expect(nameKey("Jürgen Müller")).toBe(nameKey("Juergen Mueller"));
    expect(nameKey("Jürgen Strauß")).toBe(nameKey("JUERGEN STRAUSS"));
  });

  it("resolves homoglyphs (confusables.txt)", () => {
    // Cyrillic о and е.
    expect(nameKey("Jоnas Wеber")).toBe(nameKey("Jonas Weber"));
  });

  it("keeps other names apart", () => {
    expect(nameKey("Jonas Webers")).not.toBe(nameKey("Jonas Weber"));
    expect(nameKey("Jonas")).not.toBe(nameKey("Jonas Weber"));
  });
});

describe("impersonatedColleague", () => {
  it("finds a colleague's name from a foreign address", () => {
    for (const name of [
      "Jonas Weber",
      "Weber, Jonas",
      "JONAS WEBER",
      "Jonas Wéber",
      '"Jonas Weber"',
    ])
      expect(check(name, "jw.chef@freemail.example")).toEqual(JONAS);
  });

  it("sees through invisible characters in the name (zero-width space, soft hyphen, word joiner)", () => {
    // Die Liste zeigt jeden dieser Namen als „Jonas Weber“.
    for (const name of ["Jo\u200Bnas Weber", "Jo\u00ADnas Weber", "Jonas We\u2060ber"])
      expect(check(name, "jw.chef@freemail.example")).toEqual(JONAS);
  });

  it("finds a colleague's name whose umlaut is a homoglyph (Greek ϋ)", () => {
    const juergen = { name: "Jürgen Müller", email: "juergen@weber-haustechnik.test" };
    // U+03CB ist υ mit Trema, υ in confusables.txt ein u: „Jϋrgen Mϋller“ sieht aus wie „Jürgen Müller“.
    expect(
      impersonatedColleague(from("Jϋrgen Mϋller", "x@freemail.example"), [juergen], OWN),
    ).toEqual(juergen);
  });

  it("finds a colleague's address used as the name", () => {
    expect(check("jonas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
    expect(check("Jonas Weber (JONAS@weber-haustechnik.test)", "x@example.net")).toEqual(JONAS);
  });

  it("finds a colleague's address in the name written with homoglyphs", () => {
    // Kyrillisches о (U+043E) in „jonas“.
    expect(check("j\u043Enas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
  });

  it("finds a colleague's address in the name with an invisible character in it", () => {
    expect(check("jo\u200Bnas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
  });

  it("says nothing about the colleague's own address or one of the company's (an alias)", () => {
    expect(check("Jonas Weber", "jonas@weber-haustechnik.test")).toBeUndefined();
    expect(check("Jonas Weber", "JONAS@Weber-Haustechnik.test")).toBeUndefined();
    expect(check("Jonas Weber", "jonas.weber@weber-haustechnik.test")).toBeUndefined();
    expect(check("Jonas Weber", "jonas@weber-solar.test")).toBeUndefined();
    expect(check("Jonas Weber", "jonas@mail.weber-haustechnik.test")).toBeUndefined();
  });

  it("leaves single names, other names and nameless senders alone", () => {
    expect(check("Max", "max@example.net")).toBeUndefined();
    expect(check("Sandra", "sandra@example.net")).toBeUndefined();
    expect(check("Jonas Webermann", "jonas@example.net")).toBeUndefined();
    expect(check("Petra Keller", "petra@keller-elektro.test")).toBeUndefined();
    expect(check(null, "jonas@example.net")).toBeUndefined();
    expect(check("", "jonas@example.net")).toBeUndefined();
  });

  it("checks nothing before the company's domains are known", () => {
    expect(
      impersonatedColleague(from("Jonas Weber", "x@example.net"), COLLEAGUES, []),
    ).toBeUndefined();
  });
});
