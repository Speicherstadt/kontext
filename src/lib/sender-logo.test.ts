import { describe, expect, it } from "vitest";
import { mailSenderKey } from "./photo";
import { logoDomain, logoDomains, logoFinder, MAX_LOGO_DOMAINS } from "./sender-logo";

describe("logoDomain", () => {
  it("ist die registrierte Domain, in ASCII", () => {
    expect(logoDomain("news.firma.de")).toBe("firma.de");
    expect(logoDomain("Mail.Firma.co.uk.")).toBe("firma.co.uk");
    // RFC 5891: „müller“ ist als A-Label „xn--mller-kva“.
    expect(logoDomain("post.müller.de")).toBe("xn--mller-kva.de");
  });

  it("ist nichts bei Mailanbietern, Endungen und Adressen", () => {
    for (const none of [
      "gmail.com",
      "gmx.li",
      "yahoo.co.uk",
      "tuta.com",
      "a1.net",
      "co.uk",
      "github.io",
      "localhost",
      "10.0.0.12",
      "",
    ])
      expect(logoDomain(none), none).toBeUndefined();
  });

  it("kürzt hinten: Was zuerst genannt ist, bleibt", () => {
    const many = Array.from({ length: MAX_LOGO_DOMAINS }, (_, index) => `a${index}.de`);
    const domains = logoDomains(["zeta-partner.de", ...many]);
    expect(domains).toHaveLength(MAX_LOGO_DOMAINS);
    expect(domains).toContain("zeta-partner.de");
  });

  it("nennt jede Domain einmal, in fester Reihenfolge", () => {
    expect(logoDomains(["b.de", "x.a.de", "a.de", "web.de"])).toEqual(["a.de", "b.de"]);
  });
});

describe("logoFinder", () => {
  const find = logoFinder({
    versions: { "keller.de": 7, "partner.de": 8, "fremd.de": 9, "weber-haustechnlk.de": 1 },
    contacts: new Set(["keller.de", "weber-haustechnlk.de"]),
    named: ["mail.partner.de"],
    shielded: ["weber-haustechnik.de"],
    trusted: [],
    colleagues: [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.de" }],
    companyDomains: ["weber-haustechnik.de"],
  });
  /** Das Logo neben einer Mail; ohne `results` bestätigt DMARC den Absender. */
  const logo = (email: string, name = "Petra Keller", results?: string[] | null) => {
    const confirmed = [`mx.test; dmarc=pass header.from=${email.split("@")[1]}`];
    const { sender } = mailSenderKey({ name, email }, results === undefined ? confirmed : results);
    return sender && find(sender);
  };

  it("zeigt das Logo einer bekannten Domain, auch unter einer Subdomain", () => {
    expect(logo("petra@keller.de")).toBe("/api/logos/keller.de?v=7");
    expect(logo("news@post.keller.de")).toBe("/api/logos/keller.de?v=7");
  });

  it("zeigt nichts, wenn die Herkunft nicht bestätigt ist", () => {
    expect(logo("petra@keller.de", "Petra", null)).toBeUndefined();
    expect(
      logo("petra@keller.de", "Petra", ["mx.test; dmarc=fail header.from=keller.de"]),
    ).toBeUndefined();
    expect(
      logo("petra@keller.de", "Petra", ["mx.test; dmarc=none; spf=softfail smtp.mailfrom=x.de"]),
    ).toBeUndefined();
  });

  it("zeigt nichts für eine Domain, die niemand kennt, auch wenn der Server ihr Logo hat", () => {
    expect(logo("info@fremd.de")).toBeUndefined();
  });

  it("lässt sich von Domains, die eine bekannte nur enthalten oder nachahmen, nicht täuschen", () => {
    for (const domain of [
      "keller.de.angreifer.com",
      "xn--kller-kva.de",
      "kеller.de", // mit kyrillischem „е“
      "keller.com",
      "keller-de.com",
    ])
      expect(logo(`petra@${domain}`), domain).toBeUndefined();
    // Bestätigt ist die Domain des Angreifers, nicht die im From.
    const others = [
      "mx.test; dmarc=pass header.from=angreifer.com; dkim=pass header.d=angreifer.com",
    ];
    expect(logo("petra@keller.de", "Petra", others)).toBeUndefined();
  });

  it("nimmt eine eingetragene Subdomain nur für sich und was darunter liegt", () => {
    expect(logo("a@mail.partner.de")).toBe("/api/logos/partner.de?v=8");
    expect(logo("a@shop.partner.de")).toBeUndefined();
  });

  it("zeigt nichts neben einer Warnung, auch wenn die Domain bei einem Kontakt steht", () => {
    expect(logo("rechnung@weber-haustechnlk.de")).toBeUndefined();
    expect(logo("petra@keller.de", "Jonas Weber")).toBeUndefined();
  });
});
