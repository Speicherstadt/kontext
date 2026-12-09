import { describe, expect, it } from "vitest";
import { impersonatedColleague, sameName } from "./colleague-name";

const JONAS = { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" };
const MAX = { name: "Max Becker", email: "max@weber-haustechnik.test" };
const SOLO = { name: "Sandra", email: "sandra@weber-haustechnik.test" };
const COLLEAGUES = [JONAS, MAX, SOLO];
const OWN = ["weber-haustechnik.test", "weber-solar.test"];

const from = (name: string | null, email: string) => ({ name, email });
const check = (name: string | null, email: string) =>
  impersonatedColleague(from(name, email), COLLEAGUES, OWN);

describe("sameName", () => {
  it("ignores case, accents, umlauts, punctuation and order", () => {
    for (const name of [
      "Weber, Jonas",
      "JONAS WEBER",
      "Jonas Wéber",
      "  jonas   weber. ",
      "Wéber Jonas",
    ])
      expect(sameName(name, "Jonas Weber")).toBe(true);
    expect(sameName("Jürgen Müller", "Juergen Mueller")).toBe(true);
    expect(sameName("Jürgen Strauß", "JUERGEN STRAUSS")).toBe(true);
  });

  it("resolves homoglyphs (confusables.txt)", () => {
    // Cyrillic о and е.
    expect(sameName("Jоnas Wеber", "Jonas Weber")).toBe(true);
  });

  it("drops common titles and salutations at the start", () => {
    for (const name of [
      "Dr. Jonas Weber",
      "Prof. Dr. Jonas Weber",
      "Dipl.-Ing. Jonas Weber",
      "Herr Jonas Weber",
      "Frau Anna Weber",
      "Mr. Jonas Weber",
      "Mrs Jonas Weber",
      "Ms. Jonas Weber",
    ])
      expect(sameName(name, name.includes("Anna") ? "Anna Weber" : "Jonas Weber")).toBe(true);
    expect(sameName("Jonas Weber", "Dr. Jonas Weber")).toBe(true);
  });

  it("drops additions in brackets", () => {
    expect(sameName("Jonas Weber (CEO)", "Jonas Weber")).toBe(true);
    expect(sameName("[extern] Jonas Weber", "Jonas Weber")).toBe(true);
    expect(sameName("Jonas (privat) Weber [extern]", "Jonas Weber")).toBe(true);
  });

  it("takes an umlaut as the letter with e and as the plain letter", () => {
    for (const name of ["Juergen Mueller", "Jurgen Muller", "Jürgen Mueller", "JURGEN MÜLLER"])
      expect(sameName(name, "Jürgen Müller")).toBe(true);
    expect(sameName("Jürgen Müller", "Jurgen Muller")).toBe(true);
    expect(sameName("Björn Öztürk", "Bjoern Oeztuerk")).toBe(true);
    expect(sameName("Björn Öztürk", "Bjorn Ozturk")).toBe(true);
  });

  it("does no more than that: no typos, no I for l, no nicknames", () => {
    expect(sameName("Ingo Weber", "Inga Weber")).toBe(false);
    expect(sameName("Jonas Webre", "Jonas Weber")).toBe(false);
    expect(sameName("PauI Becker", "Paul Becker")).toBe(false);
    expect(sameName("Max Becker", "Maximilian Becker")).toBe(false);
    expect(sameName("Dr. Weber", "Jonas Weber")).toBe(false);
    expect(sameName("Jonas Weber CEO", "Jonas Weber")).toBe(false);
  });

  it("stays cheap for a long name full of umlauts, which the sender chooses", {
    timeout: 1000,
  }, () => {
    expect(sameName("Jürgen Müller ".repeat(20), "Jürgen Müller")).toBe(false);
  });

  it("keeps other names apart", () => {
    expect(sameName("Jonas Webers", "Jonas Weber")).toBe(false);
    expect(sameName("Jonas", "Jonas Weber")).toBe(false);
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

  it("sees through an interlinear annotation character (U+FFF9–U+FFFB), drawn without width", () => {
    // Nicht Default_Ignorable, aber Chromium zeichnet „Jo‹FFF9›nas Weber“ so breit wie „Jonas Weber“.
    for (const name of ["Jo\uFFF9nas Weber", "Jonas We\uFFFAber", "Jonas We\uFFFBber"])
      expect(check(name, "jw.chef@freemail.example")).toEqual(JONAS);
  });

  it("takes an invisible character that is drawn as a blank (Hangul filler) as a space", () => {
    // U+3164 und U+FFA0 sind Default_Ignorable, werden aber als Lücke gezeichnet: „Jonas Weber“.
    for (const name of ["Jonas\u3164Weber", "Jonas\uFFA0Weber"])
      expect(check(name, "jw.chef@freemail.example")).toEqual(JONAS);
  });

  it("compares a name with bidi controls as it is shown: without them, in the order written", () => {
    // Die Liste zeichnet keine Bidi-Steuerzeichen (lib/bidi.ts): „‹RLO›rebew sanoj“ steht dort als
    // „rebew sanoj“ und gibt sich für niemanden aus.
    for (const name of [
      "\u202Erebew sanoj",
      "Jonas \u202Erebew\u202C",
      "\u202E\u2066\u2069rebew sanoj",
      "\u202E\u2066rebew sanoj\u2069",
    ])
      expect(check(name, "jw.chef@freemail.example"), JSON.stringify(name)).toBeUndefined();
    expect(check("\u202Etset.kinhcetsuah-rebew@sanoj", "x@example.net")).toBeUndefined();
  });

  it("sees through bidi controls before, inside and between the words of a name", () => {
    // Ohne die Steuerzeichen, wie die Liste den Namen zeigt, steht überall „Jonas Weber“.
    for (const name of [
      "\u202E\u202DJonas Weber",
      "\u202E\u2066Jonas Weber",
      "Jonas\u202E\u202C Weber",
      "Jo\u202Enas Weber",
      "Jonas We\u2067ber\u2069",
      "Jo\u200Fnas\u061C Weber\u200E",
    ])
      expect(check(name, "jw.chef@freemail.example"), JSON.stringify(name)).toEqual(JONAS);
    expect(check("jo\u202Enas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
  });

  it("finds a colleague's name whose umlaut is a homoglyph (Greek ϋ)", () => {
    const juergen = { name: "Jürgen Müller", email: "juergen@weber-haustechnik.test" };
    // U+03CB ist υ mit Trema, υ in confusables.txt ein u: „Jϋrgen Mϋller“ sieht aus wie „Jürgen Müller“.
    expect(
      impersonatedColleague(from("Jϋrgen Mϋller", "x@freemail.example"), [juergen], OWN),
    ).toEqual(juergen);
  });

  it("takes a symbol after the name as a break, even if NFKC makes letters of it", () => {
    // ™, ℠, № und ㎡ werden nach NFKC zu „TM“, „SM“, „No“ und „m2“; gezeichnet bleiben sie
    // Zeichen hinter dem Namen.
    for (const name of [
      "Jonas Weber\u2122",
      "Jonas Weber\u2120",
      "Jonas Weber\u2116",
      "Jonas Weber\u33A1",
    ])
      expect(check(name, "jw.chef@freemail.example"), JSON.stringify(name)).toEqual(JONAS);
  });

  it("finds a colleague's address used as the name", () => {
    expect(check("jonas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
    expect(check("Jonas Weber (JONAS@weber-haustechnik.test)", "x@example.net")).toEqual(JONAS);
  });

  it("finds a colleague's address in the name written with homoglyphs", () => {
    // Kyrillisches о (U+043E) in „jonas“.
    expect(check("j\u043Enas@weber-haustechnik.test", "x@example.net")).toEqual(JONAS);
  });

  it("finds a colleague's address in the name with a fullwidth or small @", () => {
    // U+FF20 und U+FE6B sehen aus wie @ (NFKC: @).
    for (const name of ["jonas\uFF20weber-haustechnik.test", "jonas\uFE6Bweber-haustechnik.test"])
      expect(check(name, "x@example.net")).toEqual(JONAS);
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

  it("finds a colleague's name with a title, an addition or another umlaut spelling", () => {
    const colleagues = [
      ...COLLEAGUES,
      { name: "Jürgen Müller", email: "jm@weber-haustechnik.test" },
    ];
    const find = (name: string) =>
      impersonatedColleague(from(name, "x@freemail.example"), colleagues, OWN)?.name;
    expect(find("Dr. Jonas Weber")).toBe("Jonas Weber");
    expect(find("Jonas Weber (CEO)")).toBe("Jonas Weber");
    expect(find("Jurgen Muller")).toBe("Jürgen Müller");
    expect(find("Herr Weber")).toBeUndefined();
    expect(find("Jonas")).toBeUndefined();
  });

  it("finds a colleague's name that stands in brackets itself", () => {
    // Die Liste zeigt die Klammern mit, der Name bleibt „Jonas Weber“; vor den Klammerzusätzen traf das.
    for (const name of ["(Jonas Weber)", "[Jonas Weber]", "Jonas (Weber)", "(Jonas) Weber"])
      expect(check(name, "jw.chef@freemail.example")).toEqual(JONAS);
  });

  it("counts no lone combining marks as words of the name", () => {
    // Fünf Punkte (U+0307) hinter Leerzeichen, ohne Buchstaben: Der Name bleibt zwei Wörter lang.
    expect(
      check("Jonas Weber \u0307 \u0307 \u0307 \u0307 \u0307", "jw.chef@freemail.example"),
    ).toEqual(JONAS);
  });

  it("stays cheap for a long display name with umlauts and many colleagues", {
    timeout: 1000,
  }, () => {
    // Den Anzeigenamen wählt der Absender; die Prüfung läuft für jede fremde Zeile der Liste.
    const colleagues = Array.from({ length: 500 }, (_, i) => ({
      name: `Jürgen${i} Müller${i}`,
      email: `p${i}@weber-haustechnik.test`,
    }));
    const name = Array.from({ length: 6 }, () => "ü".repeat(1000)).join(" ");
    expect(
      impersonatedColleague(from(name, "x@freemail.example"), colleagues, OWN),
    ).toBeUndefined();
  });

  it("stays cheap for a list of foreign senders and many colleagues", { timeout: 1000 }, () => {
    // Die Marke prüft jede fremde Zeile der Liste bei jedem Render, gegen dieselbe Liste der Kollegen.
    const colleagues = Array.from({ length: 2000 }, (_, i) => ({
      name: `Vorname${i} Müller-Lüdenscheid`,
      email: `p${i}@weber-haustechnik.test`,
    }));
    for (let row = 0; row < 50; row++)
      expect(
        impersonatedColleague(from(`Händler ${row} GmbH`, `r${row}@shop.test`), colleagues, OWN),
      ).toBeUndefined();
  });

  it("stays cheap for a long display name without spaces (search for addresses)", {
    timeout: 1000,
  }, () => {
    // 50 000 Zeichen ohne @ und ohne Trennzeichen: Die Suche nach Adressen darf nicht quadratisch sein.
    expect(check("a".repeat(50_000), "x@freemail.example")).toBeUndefined();
  });

  it("stays cheap for a long display name of addresses and many colleagues", {
    timeout: 1000,
  }, () => {
    // 50 000 Zeichen, die als eine Adresse gelten, gegen 2000 Kollegen: das Skeleton einmal,
    // nicht je Kollege.
    const colleagues = Array.from({ length: 2000 }, (_, i) => ({
      name: `Vorname${i} Müller-Lüdenscheid`,
      email: `p${i}@weber-haustechnik.test`,
    }));
    expect(
      impersonatedColleague(from("a@".repeat(25_000), "x@freemail.example"), colleagues, OWN),
    ).toBeUndefined();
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
