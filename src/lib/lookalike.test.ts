import { describe, expect, it } from "vitest";
import { cpuTime } from "./cpu-time";
import { lookalikeOf, registered, skeleton, unicodeDomain, withinAny } from "./lookalike";

const OWN = "weber-haustechnik.test";
const PARTNER = "keller-elektro.de";
const SHIELDED = [OWN, PARTNER];

describe("skeleton", () => {
  it("maps characters that look alike to the same letters (confusables.txt)", () => {
    // Cyrillic е and о, Greek ο, digit 1 and |, fullwidth ａ, mathematical 𝐛.
    expect(skeleton("wеber")).toBe(skeleton("weber"));
    expect(skeleton("gооgle")).toBe(skeleton("google"));
    expect(skeleton("micrοsoft")).toBe(skeleton("microsoft"));
    expect(skeleton("paypa1")).toBe(skeleton("paypal"));
    expect(skeleton("paypa|")).toBe(skeleton("paypal"));
    expect(skeleton("ａmazon")).toBe(skeleton("amazon"));
    expect(skeleton("𝐛ank")).toBe(skeleton("bank"));
  });

  it("takes rn for m and ignores case", () => {
    expect(skeleton("rnüller")).toBe(skeleton("müller"));
    expect(skeleton("WEBER")).toBe(skeleton("weber"));
  });

  it("takes a letter that looks like a capital M for m, too (Lisu ꓟ, confusables.txt: M)", () => {
    expect(skeleton("ꓟayer")).toBe(skeleton("mayer"));
  });

  it("keeps letters apart that only differ by an accent", () => {
    expect(skeleton("wéber")).not.toBe(skeleton("weber"));
  });
});

describe("unicodeDomain", () => {
  it("decodes IDN labels (RFC 3492)", () => {
    expect(unicodeDomain("xn--mller-kva.de")).toBe("müller.de");
    expect(unicodeDomain("XN--MLLER-KVA.DE")).toBe("müller.de");
    expect(unicodeDomain("mail.xn--bcher-kva.example")).toBe("mail.bücher.example");
  });

  it("decodes what the browser encodes", () => {
    for (const domain of ["wеber-haustechnik.test", "bäckerei-öztürk.de", "例え.jp"])
      expect(unicodeDomain(new URL(`http://${domain}`).hostname)).toBe(domain);
  });

  it("decodes the samples of RFC 3492, section 7.1", () => {
    // (A) Arabisch, (C) Chinesisch (traditionell), (E) Hebräisch: keine Basiszeichen
    expect(unicodeDomain("xn--egbpdaj6bu4bxfgehfvwxn.example")).toBe("ليهمابتكلموشعربي؟.example");
    expect(unicodeDomain("xn--ihqwctvzc91f659drss3x8bo0yb.example")).toBe(
      "他們爲什麽不說中文.example",
    );
    expect(unicodeDomain("xn--4dbcagdahymbxekheh6e0a7fei0b.example")).toBe(
      "למההםפשוטלאמדבריםעברית.example",
    );
    // (O), (Q), (R): Zeichen vor, um und ohne Basiszeichen
    expect(unicodeDomain("xn--2-u9tlzr9756bt3uc0v.jp")).toBe("ひとつ屋根の下2.jp");
    expect(unicodeDomain("xn--de-jg4avhby1noc0d.jp")).toBe("パフィーdeルンバ.jp");
    expect(unicodeDomain("xn--d9juau41awczczp.jp")).toBe("そのスピードで.jp");
  });

  it("leaves a broken label as it is", () => {
    expect(unicodeDomain("xn--mller-kva!.de")).toBe("xn--mller-kva!.de");
    expect(unicodeDomain("xn--.de")).toBe("xn--.de");
    // Die Zahl bricht mit dem Label ab (RFC 3492 §6.2: „fail if there was none to consume“).
    expect(unicodeDomain("xn--mller-kv.de")).toBe("xn--mller-kv.de");
    expect(unicodeDomain("xn--99999999999.de")).toBe("xn--99999999999.de");
    // Von Hand (RFC 3492 §6.2, §6.3): „dn32g“ ist U+10FFFF, „en32g“ einer hinter dem letzten.
    expect(unicodeDomain("xn--dn32g.de")).toBe("\u{10ffff}.de");
    expect(unicodeDomain("xn--en32g.de")).toBe("xn--en32g.de");
  });

  it("leaves a label whose number overflows as it is (RFC 3492, section 6.4)", () => {
    const domain = `xn--${"9".repeat(400)}a.de`;
    expect(unicodeDomain(domain)).toBe(domain);
  });

  it("leaves a label longer than a label may be as it is (RFC 1035, section 2.3.4)", () => {
    // Mit Node gerechnet (`punycode.encode`): „ü“ und 55 „a“ füllen mit „xn--“ die 63 Zeichen.
    expect(unicodeDomain(`xn--${"a".repeat(55)}-oxf.de`)).toBe(`ü${"a".repeat(55)}.de`);
    // Ein „a“ mehr: gültiges Punycode für „ü“ und 56 „a“, aber kein Label mehr.
    const tooLong = `mail.xn--${"a".repeat(56)}-70f.de`;
    expect(unicodeDomain(tooLong)).toBe(tooLong);
  });

  it("leaves a label that is no A-label as it is (RFC 5891, section 5.3)", () => {
    // Die Labels wie in idn.test.ts: nur ASCII, NFD, Großbuchstabe.
    for (const domain of ["xn--sparkasse-.de", "xn--muller-xyd.de", "xn--mller-2pa.de"])
      expect(unicodeDomain(domain)).toBe(domain);
  });

  it("leaves a domain longer than 253 characters as it is (RFC 1035, section 2.3.4)", () => {
    const fits = `${"xn--mller-kva.".repeat(17)}${"a".repeat(12)}.de`;
    expect(unicodeDomain(fits)).toBe(`${"müller.".repeat(17)}${"a".repeat(12)}.de`);
    expect(unicodeDomain(`a${fits}`)).toBe(`a${fits}`);
  });

  it("gives a domain of any length in NFC, so both spellings of a name compare alike", () => {
    const [long, nfd] = ["a.".repeat(130), "mu\u0308ller.de"];
    expect(unicodeDomain(`${long}${nfd}`)).toBe(`${long}müller.de`);
    expect(withinAny(`${long}${nfd}`, ["müller.de"])).toBe(true);
    expect(lookalikeOf(`${long}${nfd}`, ["müller.de"])).toBeUndefined();
  });
});

describe("withinAny", () => {
  it("compares both forms of a domain, and only a valid A-label counts as its Unicode form", () => {
    expect(withinAny("mail.xn--mller-kva.de", ["müller.de"])).toBe(true);
    expect(withinAny("müller.de", ["xn--mller-kva.de"])).toBe(true);
    expect(withinAny("xn--sparkasse-.de", ["sparkasse.de"])).toBe(false);
    expect(withinAny("xn--muller-xyd.de", ["müller.de"])).toBe(false);
  });
});

describe("registered", () => {
  it("finds the registered name under the longest rule of the Public Suffix List", () => {
    // „example“ steht nicht in der Liste (Regel „*“), „co.uk“ schon, „*.sch.uk“ als Wildcard.
    expect(registered("mail.firma.example")).toEqual({ name: "firma", domain: "firma.example" });
    expect(registered("www.firma.co.uk")).toEqual({ name: "firma", domain: "firma.co.uk" });
    expect(registered("www.schule.kent.sch.uk")).toEqual({
      name: "schule",
      domain: "schule.kent.sch.uk",
    });
    expect(registered("co.uk")).toBeUndefined();
  });

  it("reads the deepest rules of the list to their end", () => {
    // Regeln mit sechs Labels und mit einer Wildcard vor sechs (public_suffix_list.dat):
    // „s3.dualstack.cn-north-1.amazonaws.com.cn“, „*.airflow.cn-north-1.on.amazonwebservices.com.cn“.
    const bucket = "firma.s3.dualstack.cn-north-1.amazonaws.com.cn";
    expect(registered(`www.${bucket}`)).toEqual({ name: "firma", domain: bucket });
    const airflow = "firma.c1.airflow.cn-north-1.on.amazonwebservices.com.cn";
    expect(registered(`www.${airflow}`)).toEqual({ name: "firma", domain: airflow });
  });

  it("takes time in proportion to the number of labels", () => {
    const host = (labels: number) => `${"a.".repeat(labels)}firma.example`;
    const [small, large] = [host(1_000), host(8_000)];
    expect(registered(large)).toEqual({ name: "firma", domain: "firma.example" });
    // Geprüft wird das Wachstum, nicht die Dauer: Achtmal so viele Labels kosten im Verhältnis
    // das Achtfache; die Grenze lässt Raum für Streuung.
    const growth = cpuTime(() => registered(large)) / cpuTime(() => registered(small));
    expect(growth).toBeLessThan(40);
  }, 30_000);
});

describe("lookalikeOf", () => {
  it.each([
    ["weber-haustechnlk.test", OWN],
    ["weberhaustechnik.test", OWN],
    ["weber-haustechnik-de.com", OWN],
    ["weber-haustechnik.com", OWN],
    ["weber-haustechnik-rechnung.de", OWN],
    ["rechnung-weber-haustechnik.de", OWN],
    ["weber-haustechnik.test.example.com", OWN],
    ["wbeer-haustechnik.test", OWN],
    ["weber-haustechnick.test", OWN],
    ["keller-elektrо.de", PARTNER],
    ["keller-elektro.com", PARTNER],
    ["keler-elektro.de", PARTNER],
    ["kellerelektro.de", PARTNER],
  ])("%s resembles %s", (domain, shielded) => {
    expect(lookalikeOf(domain, SHIELDED)).toBe(shielded);
  });

  it("finds homoglyphs, also in their ASCII form", () => {
    // Cyrillic е (U+0435), as it arrives in a header: xn--wber-haustechnik-….
    const cyrillic = new URL("http://wеber-haustechnik.test").hostname;
    expect(cyrillic).toMatch(/^xn--/);
    expect(lookalikeOf(cyrillic, SHIELDED)).toBe(OWN);
    expect(lookalikeOf("wеber-haustechnik.test", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("weber-haustechn1k.test", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("rnueller.de", ["mueller.de"])).toBe("mueller.de");
    expect(lookalikeOf("ꓟayer.de", ["mayer.de"])).toBe("mayer.de");
  });

  it("finds a domain whose xn-- label is no A-label but reads like a shielded one", () => {
    expect(lookalikeOf("xn--weber-haustechnik-.test", SHIELDED)).toBe(OWN);
    // Auch bei einem kurzen Namen.
    expect(lookalikeOf("xn--web-.de", ["web.de"])).toBe("web.de");
    expect(lookalikeOf("xn--web-.de", ["web.de"], ["web.de"])).toBe("web.de");
    expect(lookalikeOf("xn--muller-xyd.de", ["müller.de"])).toBe("müller.de");
    // Kyrillisches е und breites h (mit Node gerechnet).
    expect(lookalikeOf("xn--wber-austechnik-4nm34615f.test", SHIELDED)).toBe(OWN);
    // „weber-haustechnikÄÖÜ“ (mit Node gerechnet) liest sich zu verschieden; wie es steht, enthält es den Namen.
    expect(lookalikeOf("xn--weber-haustechnik-q9a65a7d.test", SHIELDED)).toBe(OWN);
  });

  it("compares how a domain reads, whatever its length and whether its label can be decoded", () => {
    // „wеber-haustechnik“ mit kyrillischem е (mit Node gerechnet) in mehr als 253 Zeichen.
    const cyrillic = "xn--wber-haustechnik-8fn.test";
    expect(lookalikeOf(`${"a.".repeat(130)}${cyrillic}`, SHIELDED)).toBe(OWN);
    // Kein Punycode: Der Teil vor dem Trenner ist nicht ASCII (RFC 3492 §6.2).
    expect(lookalikeOf("xn--müler-.de", ["müller.de"])).toBe("müller.de");
    expect(lookalikeOf("xn--wеb-.de", ["web.de"])).toBe("web.de");
  });

  it("allows two changes from nine letters on, one below", () => {
    expect(lookalikeOf("wbeer-haustechnlk.test", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("hofmann.de", ["hoffmann.de"])).toBe("hoffmann.de");
    expect(lookalikeOf("hofman.de", ["hoffmann.de"])).toBeUndefined();
    expect(lookalikeOf("wbeer-haustechnlkk.test", SHIELDED)).toBeUndefined();
  });

  it("allows two changes at exactly nine letters", () => {
    // „schreiner“ hat neun Zeichen; „shreinr“ ist zwei Löschungen entfernt (c und e), von Hand gezählt.
    expect(lookalikeOf("shreinr.de", ["schreiner.de"])).toBe("schreiner.de");
    // „schreine“ hat acht Zeichen: dieselben zwei Löschungen sind eine zu viel.
    expect(lookalikeOf("shrein.de", ["schreine.de"])).toBeUndefined();
  });

  it("finds a name that only differs by its hyphens, however many", () => {
    // Drei Bindestriche weniger sind drei Änderungen, mehr als die Grenze von zwei.
    const shielded = ["sanitaer-meier-und-soehne.de"];
    expect(lookalikeOf("sanitaermeierundsoehne.de", shielded)).toBe(shielded[0]);
    expect(lookalikeOf("sanitaer-meier-und-soehne.de", ["sanitaermeierundsoehne.de"])).toBe(
      "sanitaermeierundsoehne.de",
    );
  });

  it("counts a changed m as one change, though its skeleton is rn", () => {
    // Ein m gestrichen, eingefügt oder ersetzt ist eine Änderung (Damerau-Levenshtein von Hand),
    // wie das f in „hofmann.de“.
    expect(lookalikeOf("hamer.de", ["hammer.de"])).toBe("hammer.de");
    expect(lookalikeOf("sommmer.de", ["sommer.de"])).toBe("sommer.de");
    expect(lookalikeOf("haxmer.de", ["hammer.de"])).toBe("hammer.de");
    expect(lookalikeOf("hamer.de", ["hammmer.de"])).toBeUndefined();
  });

  it("says nothing about a trusted domain and its subdomains, warns for another one", () => {
    // weber-shandwick.com is a real agency, not Weber Haustechnik (#448).
    const shielded = ["weber.de"];
    const trusted = ["weber-shandwick.com"];
    expect(lookalikeOf("weber-shandwick.com", shielded)).toBe("weber.de");
    expect(lookalikeOf("weber-shandwick.com", shielded, trusted)).toBeUndefined();
    expect(lookalikeOf("news.weber-shandwick.com", shielded, trusted)).toBeUndefined();
    expect(lookalikeOf("weber-shandwick.de", shielded, trusted)).toBe("weber.de");
    expect(lookalikeOf("weber-rechnung.com", shielded, trusted)).toBe("weber.de");
    // In ASCII and in Unicode alike.
    const ascii = new URL("http://müller-bau.de").hostname;
    expect(lookalikeOf(ascii, ["mueller-bau.de"])).toBe("mueller-bau.de");
    expect(lookalikeOf(ascii, ["mueller-bau.de"], ["müller-bau.de"])).toBeUndefined();
  });

  it("says nothing about the shielded domains themselves and their subdomains", () => {
    expect(lookalikeOf(OWN, SHIELDED)).toBeUndefined();
    expect(lookalikeOf("mail.weber-haustechnik.test", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("WEBER-HAUSTECHNIK.TEST.", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("weber-haustechnik.test", ["mail.weber-haustechnik.test"])).toBeUndefined();
  });

  it("knows a shielded domain in its ASCII and its Unicode form", () => {
    const ascii = new URL("http://müller-haustechnik.de").hostname;
    expect(lookalikeOf(ascii, ["müller-haustechnik.de"])).toBeUndefined();
    expect(lookalikeOf("müller-haustechnik.de", [ascii])).toBeUndefined();
    expect(lookalikeOf("muller-haustechnik.de", [ascii])).toBe("müller-haustechnik.de");
  });

  it("leaves short names alone, and other names", () => {
    expect(lookalikeOf("web.de", ["weber.de"])).toBeUndefined();
    expect(lookalikeOf("weber.de", ["web.de"])).toBeUndefined();
    expect(lookalikeOf("gmx.net", ["gmx.de"])).toBeUndefined();
    expect(lookalikeOf("keller-bau.de", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("richter-sanitaer.test", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("gmail.com", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("weberhaus.de", SHIELDED)).toBeUndefined();
  });

  it("takes the name before a two-part ending", () => {
    expect(lookalikeOf("weber-haustechnik.co.uk", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("shop.co.uk", ["shop.de"])).toBeUndefined();
  });

  it("takes the name before an ending where everyone gets an own address", () => {
    // „github.io“ und „me.uk“ vergeben Namen an jeden: „weber-haustechnik.github.io“ ist ein
    // eigener Name, kein Teil von „github.io“.
    expect(lookalikeOf("weber-haustechnik.github.io", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("weber-haustechnik.me.uk", SHIELDED)).toBe(OWN);
    expect(lookalikeOf("weber-haustechnik-login.github.io", ["weber-haustechnik.github.io"])).toBe(
      "weber-haustechnik.github.io",
    );
    expect(
      lookalikeOf("weber-haustechnik.sharepoint.com", ["weber-haustechnlk.sharepoint.com"]),
    ).toBe("weber-haustechnlk.sharepoint.com");
    // Unter „sch.uk“ liegt erst der Kreis, die Schule eine Ebene tiefer.
    expect(lookalikeOf("stmarys-login.kent.sch.uk", ["stmarys.kent.sch.uk"])).toBe(
      "stmarys.kent.sch.uk",
    );
  });

  it("does not take two names under such an ending for one owner", () => {
    expect(
      lookalikeOf("www.weber-haustechnik.github.io", ["weber-haustechnik.github.io"]),
    ).toBeUndefined();
    expect(lookalikeOf("keller-bau.github.io", ["keller-elektro.github.io"])).toBeUndefined();
    expect(lookalikeOf("weber-haustechnik.github.io", ["github.io"])).toBeUndefined();
    // OneDrive eines Mandanten („firma-my.sharepoint.com“) gehört zu „firma.sharepoint.com“.
    expect(lookalikeOf("firma-my.sharepoint.com", ["firma.sharepoint.com"])).toBeUndefined();
    expect(lookalikeOf("firma.sharepoint.com", ["firma-my.sharepoint.com"])).toBeUndefined();
  });

  it("says nothing without a domain or without shielded ones", () => {
    expect(lookalikeOf("", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("localhost", SHIELDED)).toBeUndefined();
    expect(lookalikeOf("weber-haustechnlk.test", [])).toBeUndefined();
  });
});
