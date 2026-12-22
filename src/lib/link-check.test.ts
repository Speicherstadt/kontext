import { describe, expect, it } from "vitest";
import { inspectLink, uncheckedLink } from "./link-check";

const warning = (href: string, text = "Rechnung ansehen") => inspectLink(href, text)?.warning;

describe("inspectLink", () => {
  it("shows the target with its host apart, for the status line", () => {
    expect(inspectLink("https://www.sparkasse.de/login?x=1#top", "Anmelden")).toEqual({
      before: "https://",
      host: "www.sparkasse.de",
      after: "/login?x=1#top",
      warning: null,
    });
  });

  it("checks only links to web pages", () => {
    expect(inspectLink("mailto:info@sparkasse.de", "https://evil.example")).toBeNull();
    expect(inspectLink("not a url", "x")).toBeNull();
  });

  it("lets a button on an ordinary domain pass", () => {
    expect(warning("https://portal.weber-haustechnik.test/rechnung/4711")).toBeNull();
  });

  describe("text that shows another address", () => {
    it("warns when the text is an address on another host", () => {
      expect(warning("https://b.example/", "https://a.example")).toEqual({
        kind: "mismatch",
        shown: "a.example",
      });
      expect(warning("https://login.evil.example/", "www.sparkasse.de")).toEqual({
        kind: "mismatch",
        shown: "www.sparkasse.de",
      });
      expect(warning("https://evil.example/", " sparkasse.de/login ")?.kind).toBe("mismatch");
    });

    it("lets the same domain pass, with or without www. and as a subdomain", () => {
      expect(warning("https://sparkasse.de/", "https://www.sparkasse.de")).toBeNull();
      expect(warning("https://banking.sparkasse.de/x", "www.sparkasse.de")).toBeNull();
      expect(warning("http://SPARKASSE.de./", "https://Sparkasse.DE")).toBeNull();
      expect(warning("https://xn--mller-kva.de/", "müller.de")).toBeNull();
    });

    it("lets two subdomains of the same registered domain pass", () => {
      expect(warning("https://shop.firma.de/", "news.firma.de")).toBeNull();
      expect(warning("https://login.firma.co.uk/", "www.firma.co.uk")).toBeNull();
    });

    it("keeps letting pass what passed by host, also where the estimate stops one level too deep", () => {
      // "gov" counts as a second level, so "www.gov.uk" is taken as registered under "www";
      // the British government writes its site "GOV.UK" and links to https://www.gov.uk/.
      expect(warning("https://www.gov.uk/", "GOV.UK")).toBeNull();
      expect(warning("https://gov.uk/", "www.gov.uk")).toBeNull();
      expect(warning("https://service.gov.uk/", "www.gov.uk")).toBeNull();
    });

    it("does not take a domain that only ends alike for a subdomain", () => {
      expect(warning("https://evilsparkasse.de/", "sparkasse.de")?.kind).toBe("mismatch");
    });

    it("warns about another registered domain that looks related", () => {
      for (const [href, text] of [
        ["https://firma.de.evil.example/", "firma.de"],
        ["https://evilfirma.de/", "firma.de"],
        ["https://firma.com/", "firma.de"],
        ["https://evil.co.uk/", "firma.co.uk"],
        ["http://10.0.3.4/", "http://192.168.3.4"],
      ])
        expect(warning(href!, text)?.kind).toBe("mismatch");
    });

    it("takes no empty host as one above every other", () => {
      // Der Parser lässt „http://./“ zu; nach dem Punkt am Ende bleibt kein Host übrig.
      expect(warning("http://a../", "http://./")?.kind).toBe("mismatch");
    });

    it("takes two hosts without a registered domain for two sites", () => {
      // Ein Host aus einem Label hat keine registrierte Domain; „keine“ auf beiden Seiten ist nicht dieselbe.
      expect(warning("http://localhost/", "http://intranet/")).toEqual({
        kind: "mismatch",
        shown: "intranet",
      });
    });

    it("warns about another site under an ending where everyone gets an own address", () => {
      // Unter diesen Endungen legt jeder selbst eine Adresse an (wie im privaten Teil der Public
      // Suffix List); zwei Namen darunter gehören verschiedenen Leuten.
      for (const ending of [
        ...["github.io", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "netlify.app"],
        ...["vercel.app", "herokuapp.com", "blogspot.com", "azurewebsites.net", "myshopify.com"],
        ...["sharepoint.com", "me.uk", "ltd.uk", "plc.uk", "sch.uk"],
      ])
        expect(warning(`https://evil.${ending}/`, `bank.${ending}`)?.kind, ending).toBe("mismatch");
      expect(warning("https://evil-my.sharepoint.com/", "firma-my.sharepoint.com")?.kind).toBe(
        "mismatch",
      );
      // Unter „sch.uk“ liegt erst der Kreis, die Schule eine Ebene tiefer („*.sch.uk“ in der PSL).
      expect(warning("https://evil.kent.sch.uk/", "stmarys.kent.sch.uk")?.kind).toBe("mismatch");
    });

    it("warns when the text is only such an ending: it shows no owner", () => {
      for (const ending of [
        ...["github.io", "pages.dev", "workers.dev", "web.app", "firebaseapp.com", "netlify.app"],
        ...["vercel.app", "herokuapp.com", "blogspot.com", "azurewebsites.net", "myshopify.com"],
        ...["sharepoint.com", "me.uk", "ltd.uk", "plc.uk", "sch.uk", "kent.sch.uk"],
      ])
        expect(warning(`https://evil.${ending}/`, ending)?.kind, ending).toBe("mismatch");
      expect(warning("https://evil.github.io/", "https://www.github.io/")?.kind).toBe("mismatch");
      // „sch.uk“ allein zeigt auch keine Schule eine Ebene tiefer.
      expect(warning("https://evil.kent.sch.uk/", "sch.uk")?.kind).toBe("mismatch");
    });

    it("lets a site under such an ending pass as itself, with www. and its subdomains", () => {
      expect(warning("https://firma.github.io/", "www.firma.github.io")).toBeNull();
      expect(warning("https://www.firma.github.io/", "firma.github.io")).toBeNull();
      expect(warning("https://docs.firma.github.io/", "www.firma.github.io")).toBeNull();
      expect(warning("https://firma.sharepoint.com/sites/x", "firma.sharepoint.com")).toBeNull();
      expect(warning("https://login.bank.me.uk/", "www.bank.me.uk")).toBeNull();
      expect(warning("https://github.io/", "www.github.io")).toBeNull();
      expect(warning("https://www.github.io/", "github.io")).toBeNull();
      // OneDrive eines Mandanten liegt unter „<mandant>-my.sharepoint.com“.
      expect(
        warning("https://firma-my.sharepoint.com/personal/a", "firma.sharepoint.com"),
      ).toBeNull();
      expect(warning("https://firma.sharepoint.com/sites/x", "firma-my.sharepoint.com")).toBeNull();
      expect(warning("https://www.stmarys.kent.sch.uk/", "stmarys.kent.sch.uk")).toBeNull();
    });

    it("reads the text as shown, without invisible characters", () => {
      // A zero-width space (U+200B) or a right-to-left override (U+202E) is format, no text.
      expect(warning("https://evil.example/", "www.rheinbank.example\u200b")?.kind).toBe(
        "mismatch",
      );
      expect(warning("https://evil.example/", "\u202eelpmaxe.knabniehr")?.kind).toBe("mismatch");
    });

    it("liest den Text ohne Zeichen, von denen nichts zu sehen ist", () => {
      // Default_Ignorable_Code_Point (DerivedCoreProperties.txt) reicht über `Cf` hinaus; leer sind
      // außerdem U+2800 BRAILLE PATTERN BLANK, U+1D159 und U+007F.
      for (const code of [
        ...[0xfe0f, 0x34f, 0x17b4, 0x180b, 0x3164, 0x115f, 0xffa0, 0xe0100],
        ...[0x2800, 0x1d159, 0x7f],
      ])
        for (const text of [
          `a.example${String.fromCodePoint(code)}`,
          `a${String.fromCodePoint(code)}.example`,
        ])
          expect(warning("https://b.example/", text), code.toString(16)).toEqual({
            kind: "mismatch",
            shown: "a.example",
          });
    });

    it("lässt gewöhnliche Linktexte mit solchen Zeichen gelten", () => {
      for (const text of [
        // Emoji mit U+FE0F und U+200D, Tasten mit U+20E3.
        ...["❤️ Danke", "👩‍💻 Support", "1️⃣ Anmelden", "▶️ Video", "⚠️", "☎️ 030/123456"],
        // Füllung des Vorschautexts in Newslettern: U+034F, U+200C, U+00AD, U+2007, U+FEFF.
        ...[
          "Im Browser ansehen\u034f\u200c\u00ad\u2007\ufeff ",
          "\u034f\u200c \u034f\u200c",
          "\u00ad",
        ],
        ...["Haus\u00adtechnik", "Rechnung.pdf\ufe0f", "Version 1.2\u034f", "\u2800", "\ufffc"],
        // Arabisch, Hebräisch, Persisch: Marken, Einbettungen, Isolate, ZWNJ.
        ...["اضغط هنا\u200f", "\u2067לחץ כאן\u2069", "می\u200cخواهم", "\u202bمرحبا\u202c"],
        ...["\u2068אבי\u2069 שיתף קובץ", "Microsoft\u200f.", "\u200f12\u200f/3\u200f/2024"],
        ...["\u202d030 123456\u202c", "חשבונית\u200f.pdf", "Invoice\u200f.pdf"],
        // Die eigene Adresse, wie sie in solchen Mails steht.
        ...["\u200ewww.portal.example\u200e", "\u2066portal.example\u2069"],
        ...["\u202aportal.example\u202c", "\u200fhttps://portal.example/a\u200f"],
      ])
        expect(warning("https://portal.example/a", text), JSON.stringify(text)).toBeNull();
    });

    it("reads a dot or colon that only looks like one as such", () => {
      // NFKC (UAX #15) makes U+2024 ONE DOT LEADER, U+FF0E and U+FF1A plain "." and ":"; U+3002
      // and U+FF61 are label separators in UTS #46 (2.3). The text reads "paypal.com" all the same.
      for (const text of [
        "paypal․com",
        "https://paypal․com",
        "paypal．com",
        "paypal。com",
        "paypal｡com",
        "https：//paypal.com",
      ])
        expect(warning("https://evil.example/", text)).toEqual({
          kind: "mismatch",
          shown: "paypal.com",
        });
    });

    it("warns about text that shows credentials before the real host", () => {
      expect(
        warning(
          "https://konto-pruefung.example/",
          "https://www.rheinbank.example@konto-pruefung.example/",
        ),
      ).toEqual({ kind: "credentials" });
    });

    it("does not read ordinary text, a mail address or a file name as an address", () => {
      expect(warning("https://evil.example/", "Jetzt ansehen")).toBeNull();
      expect(warning("https://evil.example/", "info@sparkasse.de")).toBeNull();
      expect(warning("https://evil.example/", "Rechnung.pdf")).toBeNull();
      expect(warning("https://evil.example/", "Version 1.2")).toBeNull();
    });

    it("does not read Japanese or Chinese sentences as an address", () => {
      // Between Japanese or Chinese characters "。" (and "．" in technical writing) ends a
      // sentence; the text has no spaces, but it is no domain.
      for (const text of [
        "ご購入ありがとうございます。注文内容はこちら",
        "感谢您的订阅。点击查看详情",
        "お申し込みを受け付けました．詳細はこちら",
      ])
        expect(warning("https://shop.example/bestellung", text)).toBeNull();
    });
  });

  it("warns about an IP address as host, however it is written (WHATWG URL)", () => {
    expect(warning("http://192.168.1.20/login")).toEqual({ kind: "ip" });
    expect(warning("http://0x7f.1/")).toEqual({ kind: "ip" });
    expect(warning("http://[2001:db8::1]/")).toEqual({ kind: "ip" });
  });

  it("warns about credentials before the host (RFC 3986, 3.2.1) and shows them", () => {
    expect(inspectLink("https://www.sparkasse.de@example.net/", "Anmelden")).toEqual({
      before: "https://www.sparkasse.de@",
      host: "example.net",
      after: "/",
      warning: { kind: "credentials" },
    });
  });

  it("does not show a password in clear text (RFC 3986, 3.2.1)", () => {
    expect(inspectLink("https://kunde:geheim@evil.example/", "Login")?.before).toBe(
      "https://kunde:•••@",
    );
  });

  it("warns about a host that mixes scripts and shows its ASCII form", () => {
    expect(inspectLink("https://pаypal.com/", "PayPal")).toEqual({
      before: "https://",
      host: "xn--pypal-4ve.com",
      after: "/",
      warning: { kind: "script" },
    });
  });

  it("warns about a host with a character outside the identifier profile (UTS #39, 5.2)", () => {
    // U+2215 DIVISION SLASH and U+2044 FRACTION SLASH are valid in UTS #46 (NV8), so the URL
    // parser takes them; in Unicode the host would read as "www.sparkasse.de" with a path.
    expect(inspectLink("https://www.sparkasse.de∕login.evil.net/", "Anmelden")).toEqual({
      before: "https://",
      host: "www.sparkasse.xn--delogin-df0d.evil.net",
      after: "/",
      warning: { kind: "script" },
    });
    expect(warning("https://example.com⁄evil.net/")).toEqual({ kind: "script" });
  });

  it("shows a safe IDN in Unicode", () => {
    expect(inspectLink("https://xn--mller-kva.de/", "Müller")).toMatchObject({
      host: "müller.de",
      warning: null,
    });
  });

  it("warns about a host with a label longer than a label may be and shows its ASCII form", () => {
    // RFC 1035, 2.3.4: ein Label hat höchstens 63 Zeichen; dieses hat samt „xn--“ eins mehr.
    const host = `xn--${"a".repeat(56)}-70f.de`;
    expect(inspectLink(`https://${host}/`, "Anmelden")).toEqual({
      before: "https://",
      host,
      after: "/",
      warning: { kind: "script" },
    });
  });
});

describe("inspectLink: Länge des Hosts", () => {
  it("warns about a host longer than 253 characters (RFC 1035, section 2.3.4)", () => {
    const host = `${"xn--mller-kva.".repeat(18)}de`;
    expect(inspectLink(`https://${host}/`, "Anmelden")).toEqual({
      before: "https://",
      host,
      after: "/",
      warning: { kind: "script" },
    });
  });
});

describe("uncheckedLink", () => {
  it("zeigt das Ziel mit dem Host, wie der Browser ihn liest, und gilt als auffällig", () => {
    expect(uncheckedLink("https://kunde:geheim@xn--mller-kva.de:8443/a?b=1#c")).toEqual({
      before: "https://kunde:•••@",
      host: "xn--mller-kva.de",
      after: ":8443/a?b=1#c",
      warning: { kind: "unchecked" },
    });
  });

  it("zeigt die ganze Adresse, wenn sie keine Webseite nennt", () => {
    expect(uncheckedLink("kein Ziel")).toEqual({
      before: "",
      host: "kein Ziel",
      after: "",
      warning: { kind: "unchecked" },
    });
  });

  it("meldet nichts für eine Mail-Adresse oder Telefonnummer", () => {
    for (const href of ["mailto:anna@weber-haustechnik.test", "MAILTO:a@b.example", "tel:+4930123"])
      expect(uncheckedLink(href)).toBeNull();
  });
});
