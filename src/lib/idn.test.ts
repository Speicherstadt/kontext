import { describe, expect, it } from "vitest";
import { decodeALabel, decodePunycode, displayHost } from "./idn";

describe("decodePunycode", () => {
  it("decodes the samples of RFC 3492, section 7.1", () => {
    // (B) Chinese (simplified)
    expect(decodePunycode("ihqwcrb4cv8a8dqg056pqjye")).toBe("他们为什么不说中文");
    // (D) Czech, with basic code points before the last "-"
    expect(decodePunycode("Proprostnemluvesky-uyb24dma41a")).toBe("Pročprostěnemluvíčesky");
    // (I) Russian, with an upper-case digit ("D"): digits are case-insensitive (section 5)
    expect(decodePunycode("b1abfaaepdrnnbgefbaDotcwatmq2g4l")).toBe("почемужеонинеговорятпорусски");
    // (J) Spanish
    expect(decodePunycode("PorqunopuedensimplementehablarenEspaol-fmd56a")).toBe(
      "PorquénopuedensimplementehablarenEspañol",
    );
  });

  it("decodes the other scripts of RFC 3492, section 7.1", () => {
    // (A) Arabisch (Ägypten)
    expect(decodePunycode("egbpdaj6bu4bxfgehfvwxn")).toBe("ليهمابتكلموشعربي؟");
    // (C) Chinesisch (traditionell)
    expect(decodePunycode("ihqwctvzc91f659drss3x8bo0yb")).toBe("他們爲什麽不說中文");
    // (E) Hebräisch
    expect(decodePunycode("4dbcagdahymbxekheh6e0a7fei0b")).toBe("למההםפשוטלאמדבריםעברית");
  });

  it("puts each character where it belongs among the basic ones (RFC 3492, 7.1 L to S)", () => {
    expect(decodePunycode("3B-ww4c5e180e575a65lsy2b")).toBe("3年B組金八先生");
    expect(decodePunycode("-with-SUPER-MONKEYS-pc58ag80a8qai00g7n9n")).toBe(
      "安室奈美恵-with-SUPER-MONKEYS",
    );
    expect(decodePunycode("Hello-Another-Way--fc4qua05auwb3674vfr0b")).toBe(
      "Hello-Another-Way-それぞれの場所",
    );
    expect(decodePunycode("2-u9tlzr9756bt3uc0v")).toBe("ひとつ屋根の下2");
    expect(decodePunycode("MajiKoi5-783gue6qz075azm5e")).toBe("MajiでKoiする5秒前");
    expect(decodePunycode("de-jg4avhby1noc0d")).toBe("パフィーdeルンバ");
    expect(decodePunycode("d9juau41awczczp")).toBe("そのスピードで");
    // (S) nur Basiszeichen: Das letzte „-“ ist der Trenner.
    expect(decodePunycode("-> $1.00 <--")).toBe("-> $1.00 <-");
  });

  it("takes a label of basic code points only, or of none", () => {
    expect(decodePunycode("abc-")).toBe("abc");
    expect(decodePunycode("")).toBe("");
  });

  it("returns null for what is no Punycode", () => {
    expect(decodePunycode("ab!c")).toBeNull();
    expect(decodePunycode("99999999999")).toBeNull();
    // Die Zahl bricht mit dem Label ab (RFC 3492 §6.2: „fail if there was none to consume“).
    expect(decodePunycode("mller-kv")).toBeNull();
    // Von Hand (§6.2, §6.3): „dn32g“ ist das Delta 0x10ff7f, der letzte Codepunkt; „en32g“ ist
    // einer mehr.
    expect(decodePunycode("dn32g")).toBe("\u{10ffff}");
    expect(decodePunycode("en32g")).toBeNull();
    // Basiszeichen sind ASCII (§5).
    expect(decodePunycode("ü-kva")).toBeNull();
  });

  it("fails on overflow (RFC 3492, section 6.4)", () => {
    expect(decodePunycode(`${"9".repeat(400)}a`)).toBeNull();
  });

  it("takes at most the 59 characters a label has room for (RFC 5890, section 2.3.1)", () => {
    // Mit Node gerechnet (`punycode.encode`): „ü“ und 55 „a“ füllen mit „xn--“ die 63 Zeichen.
    expect(decodePunycode(`${"a".repeat(55)}-oxf`)).toBe(`ü${"a".repeat(55)}`);
    // Ein „a“ mehr: gültiges Punycode für „ü“ und 56 „a“, aber kein Label mehr.
    expect(decodePunycode(`${"a".repeat(56)}-70f`)).toBeNull();
    expect(decodePunycode(`${"a".repeat(59)}-`)).toBeNull();
  });
});

describe("decodeALabel", () => {
  it("decodes an A-label, in either case (RFC 5890, section 2.3.2.1)", () => {
    expect(decodeALabel("xn--mller-kva")).toBe("müller");
    expect(decodeALabel("XN--MLLER-KVA")).toBe("müller");
    expect(decodeALabel("xn--strae-oqa")).toBe("straße");
    expect(decodeALabel("xn--i-7iq")).toBe("i❤");
  });

  it("returns null for a label that does not encode to itself again (RFC 5891, section 5.3)", () => {
    // Nur ASCII: „sparkasse“ bleibt beim Kodieren „sparkasse“, ohne „xn--“.
    expect(decodeALabel("xn--sparkasse-")).toBeNull();
    expect(decodeALabel("xn--")).toBeNull();
    // Mit Node gerechnet (`punycode.encode`): „müller“ in NFD, „mÜller“, „ｗeber-haustechnik“ mit
    // breitem w; als IDN geschrieben haben alle drei ein anderes Label (UTS #46, Mapping).
    expect(decodeALabel("xn--muller-xyd")).toBeNull();
    expect(decodeALabel("xn--mller-2pa")).toBeNull();
    expect(decodeALabel("xn--eber-haustechnik-sm91g")).toBeNull();
    // „a。b“: Der Punkt trennt Labels (UTS #46 §2.3), steht also in keinem.
    expect(decodeALabel("xn--ab-r13a")).toBeNull();
    // Ohne Basiszeichen steht kein Trenner (RFC 3492 §6.3): „日本語“ ist „wgv71a119e“.
    expect(decodeALabel("xn---wgv71a119e")).toBeNull();
  });

  it("returns null for a label that begins with a combining mark (RFC 5891, section 4.2.3.2)", () => {
    // Mit Node gerechnet: „weber“ mit einem Akut davor.
    expect(decodeALabel("xn--weber-5ed")).toBeNull();
  });

  it("allows the middle dot only between two l (RFC 5892, appendix A.3)", () => {
    expect(decodeALabel("xn--parallel-koa")).toBe("paral·lel");
    // „a·b“, „l·“, „a·l“ und „·l“ (mit Node gerechnet): Vor und nach dem Punkt steht ein l.
    for (const label of ["xn--ab-0ea", "xn--l-gda", "xn--al-0ea", "xn--l-fda"])
      expect(decodeALabel(label)).toBeNull();
  });
});

describe("displayHost", () => {
  it("leaves an ASCII host as it is", () => {
    expect(displayHost("www.sparkasse.de")).toEqual({ host: "www.sparkasse.de", safe: true });
  });

  it("shows a label of one script in Unicode", () => {
    expect(displayHost("xn--mller-kva.de")).toEqual({ host: "müller.de", safe: true });
    expect(displayHost("xn--80abap1arsf.xn--p1ai")).toEqual({ host: "сбербанк.рф", safe: true });
    expect(displayHost("xn--wgv71a119e.jp")).toEqual({ host: "日本語.jp", safe: true });
  });

  it("allows Latin with Japanese or Korean (UTS #39, Highly Restrictive)", () => {
    expect(displayHost("xn--abc-o73b4fvb9j.jp").safe).toBe(true);
    expect(displayHost("xn--abc-lt8l948gbwt.kr").safe).toBe(true);
  });

  it("keeps the ASCII form for a label that mixes Latin with Cyrillic or Greek", () => {
    // "pаypal" with a Cyrillic "а"; "παypal" with Greek letters.
    expect(displayHost("xn--pypal-4ve.com")).toEqual({ host: "xn--pypal-4ve.com", safe: false });
    expect(displayHost("xn--ypal-zld3g.com").safe).toBe(false);
  });

  it("keeps the ASCII form for a label of Cyrillic letters that all look Latin", () => {
    // "аррӏе.com" (Zheng 2017), whole-script confusable after Chromium's idn_spoof_checker.cc.
    expect(displayHost("xn--80ak6aa92e.com")).toEqual({
      host: "xn--80ak6aa92e.com",
      safe: false,
    });
    expect(displayHost("xn--80aaijx7azlfa.de").safe).toBe(false);
  });

  it("allows such a label under a TLD of its script or one listed for it", () => {
    expect(displayHost("xn--80ak6aa92e.ru").safe).toBe(true);
    expect(displayHost("xn--80ak6aa92e.xn--p1ai").safe).toBe(true);
    // Greek letters that look Latin, but not all of them do: "αβγ".
    expect(displayHost("xn--mxacd.com").safe).toBe(true);
  });

  it("knows the other scripts and the words Chromium lists", () => {
    // kWholeScriptConfusables: Thai "บพเแ" and Ethiopic "ሀሠሰ" look Latin, outside .th and .et.
    expect(displayHost("xn--r3ci6he.com").safe).toBe(false);
    expect(displayHost("xn--r3ci6he.th").safe).toBe(true);
    expect(displayHost("xn--9wd8d2b.com").safe).toBe(false);
    // kAllowedWholeScriptConfusableWords: "парк" is a word, not a spoof.
    expect(displayHost("xn--80aunf.com")).toEqual({ host: "парк.com", safe: true });
  });

  it("allows no TLD for a script whose list has none, not even the empty one of a trailing dot", () => {
    // Malayalam "ടഠ" looks Latin; Chromium allowlists no ccTLD for the Indic scripts.
    expect(displayHost("xn--lwcc.com").safe).toBe(false);
    expect(displayHost("xn--lwcc.com.").safe).toBe(false);
  });

  it("keeps the ASCII form for a Katakana middle dot outside Japanese (Chromium)", () => {
    // "www・paypal.com": U+30FB is XID_Continue, but reads as a dot between Latin letters.
    expect(displayHost("xn--wwwpaypal-dl5h.com").safe).toBe(false);
  });

  it("keeps the ASCII form for a character Unicode does not allow in identifiers (UTS #39, 3.1)", () => {
    // Chromium's profile is Identifier_Status=Allowed (SetAllowedUnicodeSet in
    // idn_spoof_checker.cc). "pɑypal" (U+0251 LATIN SMALL LETTER ALPHA), "ᴘᴀʏᴘᴀʟ" (small
    // capitals) and "paypaǀ" (U+01C0 LATIN LETTER DENTAL CLICK) are all Latin and XID_Continue,
    // but none of them is Allowed.
    expect(displayHost("xn--pypal-0jc.com")).toEqual({ host: "xn--pypal-0jc.com", safe: false });
    expect(displayHost("xn--cpa6a307mba1jc.com").safe).toBe(false);
    expect(displayHost("xn--paypa-9tb.com").safe).toBe(false);
  });

  it("keeps the ASCII form for a Katakana that reads as a slash outside Japanese (Chromium)", () => {
    // "www.sparkasse.deノlogin.evil.net" would read as a path on www.sparkasse.de.
    expect(displayHost("www.sparkasse.xn--delogin-u04f.evil.net").safe).toBe(false);
    // Between Japanese characters "ノ" is a letter: "アノハ.jp".
    expect(displayHost("xn--cckued.jp")).toEqual({ host: "アノハ.jp", safe: true });
  });

  it("keeps the ASCII form for broken Punycode", () => {
    expect(displayHost("xn--ab!c.de")).toEqual({ host: "xn--ab!c.de", safe: false });
  });

  it("keeps the ASCII form for a label longer than a label may be (RFC 1035, section 2.3.4)", () => {
    // 63 Zeichen samt „xn--“ sind ein Label, eins mehr nicht.
    const fits = `xn--${"a".repeat(55)}-oxf`;
    const tooLong = `xn--${"a".repeat(56)}-70f`;
    expect(displayHost(`${fits}.de`)).toEqual({ host: `ü${"a".repeat(55)}.de`, safe: true });
    expect(displayHost(`${tooLong}.de`)).toEqual({ host: `${tooLong}.de`, safe: false });
    expect(displayHost(`www.${tooLong.toUpperCase()}.de`)).toEqual({
      host: `www.${tooLong.toUpperCase()}.de`,
      safe: false,
    });
  });

  it("keeps the ASCII form for a label that is no A-label (RFC 5891, section 5.3)", () => {
    for (const host of ["xn--sparkasse-.de", "www.xn--sparkasse-.de", "xn--muller-xyd.de"])
      expect(displayHost(host)).toEqual({ host, safe: false });
  });

  it("decodes a host of at most 253 characters (RFC 1035, section 2.3.4)", () => {
    // 17 Labels zu 14 Zeichen samt Punkt und „aaaaaaaaaaaa.de“ sind 253; ein „a“ mehr ist zu lang.
    const fits = `${"xn--mller-kva.".repeat(17)}${"a".repeat(12)}.de`;
    expect(displayHost(fits)).toEqual({
      host: `${"müller.".repeat(17)}${"a".repeat(12)}.de`,
      safe: true,
    });
    // Der Punkt am Ende gehört nicht zur Länge.
    expect(displayHost(`${fits}.`).safe).toBe(true);
    expect(displayHost(`a${fits}`)).toEqual({ host: `a${fits}`, safe: false });
    const plain = `${"a.".repeat(126)}de`;
    expect(displayHost(plain)).toEqual({ host: plain, safe: false });
  });
});
