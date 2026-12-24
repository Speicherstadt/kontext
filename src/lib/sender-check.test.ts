import { describe, expect, it } from "vitest";
import { cpuTime } from "./cpu-time";
import {
  aligned,
  fromSender,
  isConfirmed,
  parseSenderCheck,
  parseSpamScore,
  senderWarnings,
  trustableDomain,
  trustedFor,
  warnsAbout,
} from "./sender-check";

// As Stalwart writes them (seen on a local instance, see dev/stalwart.ts).
const unknownDomain =
  "localhost; spf=permerror (localhost: unable to verify SPF record for postmaster@[192.168.178.101]) smtp.helo=[192.168.178.101]; spf=none (localhost: no SPF records found for petra@keller-elektro.test) smtp.mailfrom=petra@keller-elektro.test; iprev=pass policy.iprev=127.0.0.1; dmarc=none header.from=keller-elektro.test policy.dmarc=none";
const dmarcFail =
  "localhost; spf=softfail (localhost: domain of no-reply@gmail.com reports soft fail for 127.0.0.1) smtp.mailfrom=no-reply@gmail.com; iprev=pass policy.iprev=127.0.0.1; dmarc=fail (policy not aligned) header.from=gmail.com policy.dmarc=none";
const allPass =
  "mail.weber.test; dkim=pass header.d=keller-elektro.de header.s=mail header.b=abc; spf=pass (mail.weber.test: domain of petra@keller-elektro.de designates 1.2.3.4 as permitted sender) smtp.mailfrom=petra@keller-elektro.de; dmarc=pass header.from=keller-elektro.de";

describe("parseSenderCheck", () => {
  it("reads SPF of the envelope sender, not of the HELO name", () => {
    expect(parseSenderCheck([unknownDomain])).toEqual({
      spf: { result: "none", domain: "keller-elektro.test" },
      iprev: { result: "pass" },
      dmarc: { result: "none", domain: "keller-elektro.test" },
    });
  });

  it("reads DKIM, SPF and DMARC with their domains", () => {
    expect(parseSenderCheck([allPass])).toEqual({
      dkim: { result: "pass", domain: "keller-elektro.de" },
      spf: { result: "pass", domain: "keller-elektro.de" },
      dmarc: { result: "pass", domain: "keller-elektro.de" },
    });
  });

  it("takes the last passing DKIM signature, else the first, and the last of the others", () => {
    const dkim = (...results: string[]) => parseSenderCheck([["mx", ...results].join("; ")])?.dkim;
    const [a, b] = ["dkim=fail header.d=a.test", "dkim=permerror header.d=b.test"];
    expect(dkim(a!, b!)).toEqual({ result: "fail", domain: "a.test" });
    expect(dkim(a!, "dkim=pass header.i=@c.test", b!, "dkim=pass header.d=d.test", b!)).toEqual({
      result: "pass",
      domain: "d.test",
    });
    const header =
      "mx; spf=pass smtp.mailfrom=a@a.test; spf=fail smtp.mailfrom=b@b.test; spf=pass smtp.helo=c.test; dmarc=pass header.from=a.test; dmarc=fail header.from=b.test";
    expect(parseSenderCheck([header])).toEqual({
      spf: { result: "fail", domain: "b.test" },
      dmarc: { result: "fail", domain: "b.test" },
    });
  });

  it("takes the first value of a property named twice, and names no method that is missing", () => {
    const check = parseSenderCheck(["mx; dkim=pass Header.d=a.test header.d=b.test =x"]);
    expect(check?.dkim).toEqual({ result: "pass", domain: "a.test" });
    expect(Object.keys(check!)).toEqual(["dkim"]);
    expect(Object.keys(parseSenderCheck(["mx; none"])!)).toEqual([]);
  });

  it("trusts only the topmost header; one below came with the mail", () => {
    const forged = "evil.example; dkim=pass header.d=gmail.com; spf=pass; dmarc=pass";
    expect(parseSenderCheck([dmarcFail, forged])?.dmarc?.result).toBe("fail");
  });

  it("keeps semicolons inside comments", () => {
    const check = parseSenderCheck(["mx; spf=fail (mx: a; b) smtp.mailfrom=x@bad.test"]);
    expect(check?.spf).toEqual({ result: "fail", domain: "bad.test" });
  });

  it("keeps an escaped quote inside a quoted value (RFC 5322 quoted-pair)", () => {
    const header =
      'mx.weber.de; dmarc=none header.from=lieferant.test; spf=pass smtp.mailfrom="a\\";dmarc=pass header.from=x.test;\\"@lieferant.test"';
    expect(parseSenderCheck([header])?.dmarc).toEqual({ result: "none", domain: "lieferant.test" });
  });

  it("reads a quoted value as one, with spaces, parentheses and quoted-pairs in it", () => {
    const header =
      'mx.weber.de; spf=pass smtp.mailfrom="\\"a smtp.mailfrom=b@x.test (c)\\"@lieferant.test"; dmarc=none header.from=lieferant.test';
    expect(parseSenderCheck([header])?.spf).toEqual({ result: "pass", domain: "lieferant.test" });
  });

  it("splits words only at white space of RFC 5322, not at other Unicode spaces", () => {
    const header = "mx.weber.de; dkim=pass header.i=a@lieferant.test\u00a0.x.test";
    expect(parseSenderCheck([header])?.dkim?.domain).toBe("lieferant.test\u00a0.x.test");
  });

  it("keeps the first of a property named twice", () => {
    const header = "mx.weber.de; spf=pass smtp.mailfrom=a@lieferant.test smtp.mailfrom=b@x.test";
    expect(parseSenderCheck([header])?.spf).toEqual({ result: "pass", domain: "lieferant.test" });
  });

  it("confirms DMARC for an IDN sender in either spelling", () => {
    const ascii = new URL("http://müller.test").hostname;
    const check = parseSenderCheck([`mx.weber.de; dmarc=pass header.from=${ascii}`]);
    expect(trustedFor(check, "müller.test", ["müller.test"])).toEqual(["müller.test"]);
  });

  it("has nothing for a mail that did not come in from outside", () => {
    expect(parseSenderCheck(null)).toBeUndefined();
    expect(parseSenderCheck([])).toBeUndefined();
  });

  // Angriff: Die Länge des obersten Headers bestimmt der Absender. Stalwart schreibt ein „dkim=…“ je
  // DKIM-Signature der Mail, auch je kaputter (mail-auth, src/dkim/verify.rs `verify_dkim_` und
  // src/auth_results.rs `set_dkim_results`); eine Mail ohne Header von Stalwart (von innen, aus
  // einem Umzug) bringt den obersten ganz mit. Die Liste liest ihn in jeder Zeile: Braucht er
  // Sekunden, steht das Postfach.
  // Geprüft wird das Wachstum, nicht die Dauer: Achtmal so viele Einträge kosten linear das Acht-
  // bis Sechzehnfache (gemessen), quadratisch über das Hundertfache.
  it.each([
    ["results", "\r\n\tdkim=permerror (signature syntax error);"],
    ["words in one result", " x=y"],
  ])(
    "reads a header with 24,000 %s in linear time, without stalling the mail list",
    (_, part) => {
      const header = (count: number) =>
        `mx.weber.de;${part.repeat(count)};\r\n\tdmarc=fail header.from=bank.test`;
      const [small, large] = [header(3_000), header(24_000)];
      expect(parseSenderCheck([large])?.dmarc).toEqual({ result: "fail", domain: "bank.test" });
      const growth =
        cpuTime(() => parseSenderCheck([large])) / cpuTime(() => parseSenderCheck([small]));
      expect(growth).toBeLessThan(40);
    },
    30_000,
  );
});

describe("parseSpamScore", () => {
  it("reads class and score", () => {
    expect(parseSpamScore("spam, score=17.20")).toEqual({ isSpam: true, score: 17.2 });
    expect(parseSpamScore("ham, score=-1.40, avg_confidence=0.9")).toEqual({
      isSpam: false,
      score: -1.4,
    });
    expect(parseSpamScore(undefined)).toBeUndefined();
  });
});

describe("isConfirmed", () => {
  it("needs DMARC, or SPF or DKIM passing for the sender's domain", () => {
    expect(isConfirmed(parseSenderCheck([allPass])!, "keller-elektro.de")).toBe(true);
    expect(isConfirmed({ spf: { result: "pass", domain: "mail.keller.de" } }, "keller.de")).toBe(
      true,
    );
    expect(isConfirmed({ dkim: { result: "pass", domain: "mailer.example" } }, "keller.de")).toBe(
      false,
    );
    expect(isConfirmed(parseSenderCheck([unknownDomain])!, "keller-elektro.test")).toBe(false);
  });
});

describe("aligned (relaxed, RFC 9989 §4.4.1, §4.4.2)", () => {
  it("takes two domains under the same registered domain", () => {
    expect(
      isConfirmed({ spf: { result: "pass", domain: "bounce.firma.de" } }, "news.firma.de"),
    ).toBe(true);
    expect(
      isConfirmed({ dkim: { result: "pass", domain: "mail.firma.co.uk" } }, "firma.co.uk"),
    ).toBe(true);
    expect(aligned("FIRMA.de", "news.firma.de")).toBe(true);
  });

  it("keeps other registered domains apart", () => {
    expect(aligned("firma.de", "firma-de.com")).toBe(false);
    expect(aligned("firma.co.uk", "andere.co.uk")).toBe(false);
    expect(aligned("bank.github.io", "evil.github.io")).toBe(false);
    // Eine Endung ist keine Organisation: „co.uk“ richtet „firma.co.uk“ nicht aus.
    expect(aligned("co.uk", "firma.co.uk")).toBe(false);
    expect(aligned("de", "firma.de")).toBe(false);
  });

  it("takes no address literal or overlong text for a domain", () => {
    expect(aligned("[10.0.3.4]", "[192.168.3.4]")).toBe(false);
    const long = `${"a.".repeat(200)}firma.de`;
    expect(aligned(long, "firma.de")).toBe(false);
    expect(aligned(undefined, "firma.de")).toBe(false);
  });

  it("takes nothing that only becomes a domain when cut once more for one", () => {
    // Angriff: Der Absender schreibt die Domain im From selbst. Nach einem zweiten Punkt am Ende
    // bliebe „bank.de.“ stehen, und alles unter „de.“ gälte als eine Organisation.
    expect(aligned("evil.de..", "bank.de..")).toBe(false);
    expect(aligned("evil.de.\t.", "bank.de.\t.")).toBe(false);
    expect(isConfirmed({ spf: { result: "pass", domain: "evil.de.." } }, "bank.de..")).toBe(false);
    // Ein Punkt am Ende ist dieselbe Domain (RFC 1034 §3.1).
    expect(aligned("bounce.firma.de.", "news.firma.de")).toBe(true);
  });

  it("takes no IPv4 address without brackets for a domain", () => {
    // Keine Endung besteht nur aus Ziffern (RFC 3696 §2); „3.44“ ist keine registrierte Domain.
    expect(aligned("192.168.3.44", "10.0.3.44")).toBe(false);
    expect(aligned("firma.12", "bounce.firma.12")).toBe(false);
  });

  it("stays linear for a header of a megabyte", () => {
    const huge = `${"x.".repeat(500_000)}firma.de`;
    const start = performance.now();
    expect(aligned(huge, huge.slice(2))).toBe(false);
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe("fromSender", () => {
  it("takes a confirmed mail and one nobody checked, never a failed check", () => {
    expect(fromSender("petra@keller-elektro.de", [allPass])).toBe(true);
    expect(fromSender("anna@weber-haustechnik.test", null)).toBe(true);
    expect(fromSender("chef@gmail.com", [dmarcFail])).toBe(false);
    expect(fromSender("petra@keller-elektro.test", [unknownDomain])).toBe(false);
  });

  // DMARC zählt nur SPF der MAIL-FROM-Identität (RFC 9989 §4.4.2, wie schon RFC 7489). Nur ein
  // Ergebnis für HELO steht im Kopf, wenn bei Stalwart die Prüfung von MAIL FROM abgeschaltet ist
  // (`spfFromVerify`); dann bestätigte ein „EHLO bank.de“ von einem Rechner, den der SPF-Eintrag von
  // bank.de deckt, den Absender, und Bilder, Autocrypt und S/MIME kämen frei.
  it("is not confirmed by SPF for the HELO name alone", () => {
    const helo =
      "mx.weber.de; spf=pass (mx.weber.de: domain of postmaster@bank.de designates 203.0.113.7 as permitted sender) smtp.helo=bank.de; dmarc=none header.from=bank.de";
    expect(parseSenderCheck([helo])?.spf).toBeUndefined();
    expect(fromSender("service@bank.de", [helo])).toBe(false);
    // Daneben ein MAIL FROM, das nicht ausgerichtet ist: Auch da hilft der HELO-Name nicht.
    const both =
      "mx.weber.de; spf=pass smtp.helo=bank.de; spf=pass smtp.mailfrom=x@evil.test; dmarc=none header.from=bank.de";
    expect(fromSender("service@bank.de", [both])).toBe(false);
  });

  it("is not confirmed by SPF for an empty MAIL FROM (bounce)", () => {
    // Stalwart prüft bei „MAIL FROM:<>“ postmaster@<HELO> (RFC 7208 §2.4), schreibt aber
    // „smtp.mailfrom=<>“ (crates/smtp/src/inbound/data.rs, mail-auth 0.17.1 src/auth_results.rs
    // `set_spf_result`). Das ist keine Domain; ob es ausgerichtet ist, sagt Stalwarts DMARC.
    const bounce =
      "mx.weber.de; spf=pass (mx.weber.de: domain of postmaster@bank.de designates 203.0.113.7 as permitted sender) smtp.mailfrom=<>; dmarc=none header.from=bank.de";
    expect(fromSender("mailer-daemon@bank.de", [bounce])).toBe(false);
  });

  it("is confirmed by SPF for an aligned MAIL FROM next to a HELO result", () => {
    const both =
      "mx.weber.de; spf=none smtp.helo=mx.provider.test; spf=pass smtp.mailfrom=bounce@news.firma.de; dmarc=none header.from=firma.de";
    expect(parseSenderCheck([both])?.spf).toEqual({ result: "pass", domain: "news.firma.de" });
    expect(fromSender("info@firma.de", [both])).toBe(true);
  });
});

describe("senderWarnings", () => {
  const ownDomains = ["weber-haustechnik.test"];
  const shielded = [...ownDomains, "braun-steuer.de"];
  const colleagues = [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.test" }];
  const companyDomains = ownDomains;
  const from = (email: string) => ({ name: null, email });

  it("says nothing about an ordinary mail", () => {
    expect(
      senderWarnings({
        check: parseSenderCheck([unknownDomain]),
        from: from("petra@keller-elektro.test"),
        replyTo: null,
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([]);
  });

  it("warns when DMARC failed", () => {
    expect(
      senderWarnings({
        check: parseSenderCheck([dmarcFail]),
        from: from("no-reply@gmail.com"),
        replyTo: null,
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([{ kind: "notConfirmed", domain: "gmail.com" }]);
  });

  it("warns on a hard SPF fail only without a passing DKIM signature", () => {
    const spfFail = { spf: { result: "fail", domain: "bank.test" } };
    const args = {
      from: from("info@bank.test"),
      replyTo: null,
      ownDomains,
      shielded,
      colleagues,
      companyDomains,
    };
    expect(senderWarnings({ ...args, check: spfFail })).toHaveLength(1);
    expect(
      senderWarnings({
        ...args,
        check: { ...spfFail, dkim: { result: "pass", domain: "bank.test" } },
      }),
    ).toEqual([]);
    expect(
      senderWarnings({ ...args, check: { spf: { result: "softfail", domain: "bank.test" } } }),
    ).toEqual([]);
  });

  it("warns when a mail from outside poses as the own company", () => {
    expect(
      senderWarnings({
        check: parseSenderCheck([unknownDomain]),
        from: from("jonas@weber-haustechnik.test"),
        replyTo: null,
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([{ kind: "ownDomain", domain: "weber-haustechnik.test" }]);
  });

  it("warns when answers go to another domain, not to a sibling address", () => {
    const args = {
      check: parseSenderCheck([allPass]),
      from: from("petra@keller-elektro.de"),
      shielded,
      colleagues,
      companyDomains,
    };
    expect(
      senderWarnings({ ...args, replyTo: [from("buchhaltung@keller-elektro.de")], ownDomains }),
    ).toEqual([]);
    expect(
      senderWarnings({ ...args, replyTo: [from("petra@konto-neu.example")], ownDomains }),
    ).toEqual([
      { kind: "replyTo", replyTo: "petra@konto-neu.example", from: "petra@keller-elektro.de" },
    ]);
  });

  it("takes Reply-To under the sender's registered domain as the same organization", () => {
    const args = { check: parseSenderCheck([allPass]), shielded, colleagues, companyDomains };
    expect(
      senderWarnings({
        ...args,
        from: from("news@news.keller-elektro.de"),
        replyTo: [from("buchhaltung@rechnung.keller-elektro.de")],
        ownDomains,
      }),
    ).toEqual([]);
    expect(
      senderWarnings({
        ...args,
        from: from("info@keller.co.uk"),
        replyTo: [from("konto@andere.co.uk")],
        ownDomains,
      }),
    ).toEqual([{ kind: "replyTo", replyTo: "konto@andere.co.uk", from: "info@keller.co.uk" }]);
  });

  it("does not warn about a Reply-To to the sender's own domain, also when it is no domain", () => {
    const args = { check: parseSenderCheck([allPass]), shielded, colleagues, companyDomains };
    for (const email of ["root@localhost", "a@[10.0.0.1]"])
      expect(
        senderWarnings({ ...args, from: from(email), replyTo: [from(email)], ownDomains }),
      ).toEqual([]);
  });

  it("does not judge mail that did not come in from outside", () => {
    expect(
      senderWarnings({
        check: undefined,
        from: from("jonas@weber-haustechnik.test"),
        replyTo: [from("x@other.test")],
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([]);
  });

  it("warns about a sender from a domain that looks like an own or a partner's", () => {
    const fake = "kanzlei@braun-steuег.de"; // Cyrillic е and г
    const ascii = `rechnung@${new URL("http://braun-steuег.de").hostname}`;
    for (const check of [parseSenderCheck([allPass]), undefined])
      expect(
        senderWarnings({
          check,
          from: from(ascii),
          replyTo: null,
          ownDomains,
          shielded,
          colleagues,
          companyDomains,
        }),
      ).toEqual([{ kind: "lookalike", domain: ascii.split("@")[1], resembles: "braun-steuer.de" }]);
    expect(
      senderWarnings({
        check: undefined,
        from: from(fake),
        replyTo: null,
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([{ kind: "lookalike", domain: ascii.split("@")[1], resembles: "braun-steuer.de" }]);
  });

  it("warns about answers to a lookalike domain, once per domain", () => {
    expect(
      senderWarnings({
        check: parseSenderCheck([allPass]),
        from: from("petra@keller-elektro.de"),
        replyTo: [from("petra@braun-steuer-de.com"), from("kanzlei@braun-steuer-de.com")],
        ownDomains,
        shielded,
        colleagues,
        companyDomains,
      }),
    ).toEqual([
      { kind: "lookalike", domain: "braun-steuer-de.com", resembles: "braun-steuer.de" },
      {
        kind: "replyTo",
        replyTo: "petra@braun-steuer-de.com",
        from: "petra@keller-elektro.de",
      },
    ]);
  });

  it("warns when a colleague's name comes from a foreign address, checked or not", () => {
    const args = { replyTo: null, ownDomains, shielded, colleagues, companyDomains };
    const ceo = from("jw.chef@freemail.example");
    for (const check of [parseSenderCheck([allPass]), undefined])
      expect(senderWarnings({ ...args, check, from: { ...ceo, name: "Weber, Jonas" } })).toEqual([
        { kind: "colleagueName", colleague: "Jonas Weber", address: "jw.chef@freemail.example" },
      ]);
    expect(
      senderWarnings({
        ...args,
        check: undefined,
        from: { name: "Jonas Weber", email: "jonas@weber-haustechnik.test" },
      }),
    ).toEqual([]);
  });
});

describe("trusted domains (#448)", () => {
  const ownDomains = ["weber.de"];
  const shielded = ownDomains;
  const trusted = ["weber-shandwick.com"];
  const colleagues = [{ name: "Jonas Weber", email: "jonas@weber.de" }];
  const companyDomains = ownDomains;
  const from = (email: string) => ({ name: null, email });
  const passed = (domain: string) =>
    parseSenderCheck([
      `mx.weber.de; dkim=pass header.d=${domain}; spf=pass smtp.mailfrom=news@${domain}; dmarc=pass header.from=${domain}`,
    ]);
  const failed = (domain: string) =>
    parseSenderCheck([
      `mx.weber.de; spf=fail smtp.mailfrom=news@${domain}; dmarc=fail header.from=${domain}`,
    ]);
  const lookalike = (domain: string) => ({ kind: "lookalike", domain, resembles: "weber.de" });

  it("count only for the confirmed sender's own domain", () => {
    const both = ["weber-shandwick.com", "schmitt.test"];
    expect(trustedFor(passed("weber-shandwick.com"), "weber-shandwick.com", both)).toEqual([
      "weber-shandwick.com",
    ]);
    // DMARC passed for another domain than the sender's: not confirmed for it.
    const other = parseSenderCheck(["mx.weber.de; dmarc=pass header.from=angreifer.test"]);
    expect(trustedFor(other, "weber-shandwick.com", both)).toEqual([]);
  });

  it("do not count for a Reply-To under a trusted domain when the sender is another", () => {
    expect(
      senderWarnings({
        check: passed("lieferant.test"),
        from: from("info@lieferant.test"),
        replyTo: [from("konto@weber-shandwick.com")],
        ownDomains,
        shielded,
        trusted,
        colleagues,
        companyDomains,
      }),
    ).toContainEqual(lookalike("weber-shandwick.com"));
  });

  it("count only for a confirmed sender", () => {
    expect(
      trustedFor(passed("news.weber-shandwick.com"), "news.weber-shandwick.com", trusted),
    ).toEqual(trusted);
    expect(trustedFor(failed("weber-shandwick.com"), "weber-shandwick.com", trusted)).toEqual([]);
    expect(trustedFor(undefined, "weber-shandwick.com", trusted)).toEqual([]);
  });

  it("take the lookalike warning away from a confirmed sender, and only that one", () => {
    const args = { replyTo: null, ownDomains, shielded, trusted, colleagues, companyDomains };
    for (const domain of ["weber-shandwick.com", "news.weber-shandwick.com"])
      expect(
        senderWarnings({ ...args, check: passed(domain), from: from(`info@${domain}`) }),
      ).toEqual([]);
    // Not confirmed: anybody could write under the trusted domain.
    expect(
      senderWarnings({
        ...args,
        check: failed("weber-shandwick.com"),
        from: from("info@weber-shandwick.com"),
      }),
    ).toEqual([
      lookalike("weber-shandwick.com"),
      { kind: "notConfirmed", domain: "weber-shandwick.com" },
    ]);
    // Imported or from inside: nobody checked it.
    expect(
      senderWarnings({ ...args, check: undefined, from: from("info@weber-shandwick.com") }),
    ).toEqual([lookalike("weber-shandwick.com")]);
    // Another domain that resembles weber.de still warns, confirmed or not.
    expect(
      senderWarnings({
        ...args,
        check: passed("weber-rechnung.com"),
        from: from("x@weber-rechnung.com"),
      }),
    ).toEqual([lookalike("weber-rechnung.com")]);
  });

  it("leave the other warnings as they are", () => {
    expect(
      senderWarnings({
        check: passed("weber-shandwick.com"),
        from: from("info@weber-shandwick.com"),
        replyTo: [from("konto@weber-rechnung.com")],
        ownDomains,
        shielded,
        trusted,
        colleagues,
        companyDomains,
      }),
    ).toEqual([
      lookalike("weber-rechnung.com"),
      { kind: "replyTo", replyTo: "konto@weber-rechnung.com", from: "info@weber-shandwick.com" },
    ]);
  });

  it("leave „Name passt nicht“ for a colleague's name from a trusted domain (#431)", () => {
    expect(
      senderWarnings({
        check: passed("weber-shandwick.com"),
        from: { name: "Jonas Weber", email: "info@weber-shandwick.com" },
        replyTo: null,
        ownDomains,
        shielded,
        trusted,
        colleagues,
        companyDomains,
      }),
    ).toEqual([
      { kind: "colleagueName", colleague: "Jonas Weber", address: "info@weber-shandwick.com" },
    ]);
  });

  it("can be entered from the warning about the confirmed sender's domain, exactly as it is", () => {
    const sender = from("info@news.weber-shandwick.com");
    const warning = { domain: "news.weber-shandwick.com", resembles: "weber.de" };
    // Die genaue Domain, nicht die registrierte (Entscheidung des Maintainers in #475).
    expect(trustableDomain(passed("news.weber-shandwick.com"), sender, warning)).toBe(
      "news.weber-shandwick.com",
    );
    // Not confirmed: the entry would not help.
    expect(trustableDomain(failed("news.weber-shandwick.com"), sender, warning)).toBeUndefined();
    expect(trustableDomain(undefined, sender, warning)).toBeUndefined();
    // A warning about the Reply-To: its domain is not the one confirmed.
    const replyTo = { domain: "weber-rechnung.com", resembles: "weber.de" };
    expect(trustableDomain(passed("news.weber-shandwick.com"), sender, replyTo)).toBeUndefined();
  });
});

describe("Public Suffix List und dmarc=fail-Veto (Sicherheitsreview #519)", () => {
  const header = (dmarc: string, fromDomain: string, mailfrom: string) =>
    `mx.weber.test; spf=pass (mx.weber.test: domain of a@${mailfrom} designates 203.0.113.7 as permitted sender) smtp.mailfrom=a@${mailfrom}; dmarc=${dmarc} header.from=${fromDomain} policy.dmarc=none`;

  // Aus der Public Suffix List: uk.com, eu.org, duckdns.org, dedyn.io (privater Teil), asso.fr, waw.pl (ICANN-Teil).
  const siblings = [
    ["zahlung.uk.com", "lieferant.uk.com"],
    ["evil.asso.fr", "verein.asso.fr"],
    ["evil.waw.pl", "firma.waw.pl"],
    ["evil.eu.org", "bank.eu.org"],
    ["evil.duckdns.org", "bank.duckdns.org"],
    ["evil.dedyn.io", "bank.dedyn.io"],
  ] as const;

  it.each(siblings)("%s bestätigt %s nicht, wenn DMARC fehlschlug", (mine, theirs) => {
    const failedDmarc = header("fail (policy not aligned)", theirs, mine);
    expect(fromSender(`chef@${theirs}`, [failedDmarc])).toBe(false);
  });

  it.each(siblings)("%s bestätigt %s nicht ohne DMARC-Record", (mine, theirs) => {
    expect(fromSender(`chef@${theirs}`, [header("none", theirs, mine)])).toBe(false);
  });

  it.each(siblings)("Reply-To unter %s warnt bei Absender unter %s", (mine, theirs) => {
    const warnings = senderWarnings({
      check: parseSenderCheck([header("pass", theirs, theirs)]),
      from: { name: null, email: `rechnung@${theirs}` },
      replyTo: [{ name: null, email: `rechnung@${mine}` }],
      ownDomains: [],
      shielded: [],
      colleagues: [],
      companyDomains: [],
    });
    expect(warnings).toEqual([
      { kind: "replyTo", replyTo: `rechnung@${mine}`, from: `rechnung@${theirs}` },
    ]);
  });

  it("dmarc=fail hebt auch bei Geschwister-Subdomains derselben Firma die Bestätigung auf", () => {
    expect(
      fromSender("news@news.firma.de", [header("fail", "news.firma.de", "bounce.firma.de")]),
    ).toBe(false);
  });

  it("beachtet PSL-Ausnahmen (!www.ck unter *.ck)", () => {
    expect(aligned("mail.www.ck", "www.ck")).toBe(true);
    expect(aligned("evil.ck", "other.ck")).toBe(false);
  });
});

describe("warnsAbout", () => {
  const address = "petra@konto-wechsel.example";

  it.each([
    { kind: "replyTo", replyTo: "Petra@Konto-Wechsel.example", from: "petra@keller-elektro.test" },
    { kind: "lookalike", domain: "konto-wechsel.example", resembles: "kontowechsel.example" },
  ] as const)("„$kind“ betrifft die genannte Adresse, keine andere", (warning) => {
    expect(warnsAbout(warning, address)).toBe(true);
    expect(warnsAbout(warning, "petra@keller-elektro.test")).toBe(false);
  });

  it.each([
    { kind: "colleagueName", colleague: "Jonas Weber", address },
    { kind: "ownDomain", domain: "konto-wechsel.example" },
    { kind: "notConfirmed", domain: "konto-wechsel.example" },
  ] as const)("„$kind“ gilt dem Absender, keiner Zieladresse", (warning) => {
    expect(warnsAbout(warning, address)).toBe(false);
  });
});
