import { describe, expect, it } from "vitest";
import type { ContactCard } from "./jscontact";
import { foldLine, freshCards, isDuplicate, normalizeMembers, splitVCards, toVCard } from "./vcard";

const petra: ContactCard = {
  id: "b",
  uid: "petra-keller",
  addressBookIds: { b: true },
  name: {
    components: [
      { kind: "given", value: "Petra" },
      { kind: "surname", value: "Keller" },
    ],
  },
  organizations: { o: { name: "Keller Elektro GmbH, Bühl", units: [{ name: "Einkauf" }] } },
  titles: { t: { name: "Bauleiterin" } },
  emails: { e: { address: "petra@keller.test", contexts: { work: true } } },
  phones: {
    p: { number: "+49 7223 81234", features: { mobile: true } },
    f: { number: "+49 7223 81235", features: { fax: true }, contexts: { work: true } },
  },
  links: {
    w: { uri: "https://keller.test" },
    "kontext-document-d": { uri: "https://kontext.test/documents/edit/d" },
  },
  anniversaries: { b: { kind: "birth", date: { month: 5, day: 4 } } },
  addresses: {
    a: {
      components: [
        { kind: "name", value: "Industriestraße 4" },
        { kind: "locality", value: "Bühl" },
        { kind: "postcode", value: "77815" },
      ],
    },
  },
  notes: { n: { note: "Wartung; zweimal im Jahr\nimmer dienstags" } },
};

describe("vCard", () => {
  it("splits a file into cards", () => {
    const file =
      "BEGIN:VCARD\nVERSION:3.0\nFN:A\nEND:VCARD\n\nbegin:vcard\r\nVERSION:4.0\r\nFN:B\r\nend:vcard\r\n";
    expect(splitVCards(file)).toEqual([
      "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:A\r\nEND:VCARD\r\n",
      "begin:vcard\r\nVERSION:4.0\r\nFN:B\r\nend:vcard\r\n",
    ]);
    expect(splitVCards("no cards")).toEqual([]);
  });
  it("keeps a card nested in a card (vCard 2.1 AGENT) inside it and skips a stray END", () => {
    const file = [
      "END:VCARD",
      "BEGIN:VCARD",
      "FN:A",
      "AGENT:",
      "BEGIN:VCARD",
      "FN:B",
      "END:VCARD",
      "END:VCARD",
      "BEGIN:VCARD",
      "FN:C",
      "END:VCARD",
    ].join("\n");
    expect(splitVCards(file)).toEqual([
      "BEGIN:VCARD\r\nFN:A\r\nAGENT:\r\nBEGIN:VCARD\r\nFN:B\r\nEND:VCARD\r\nEND:VCARD\r\n",
      "BEGIN:VCARD\r\nFN:C\r\nEND:VCARD\r\n",
    ]);
  });
  it("writes vCard 4.0 with escaped values", () => {
    const text = toVCard(petra);
    expect(text).toContain("BEGIN:VCARD\r\nVERSION:4.0\r\nUID:petra-keller\r\nFN:Petra Keller\r\n");
    expect(text).toContain("N:Keller;Petra;;;\r\n");
    expect(text).toContain("ORG:Keller Elektro GmbH\\, Bühl;Einkauf\r\n");
    expect(text).toContain("TITLE:Bauleiterin\r\n");
    expect(text).toContain("TEL;TYPE=work,fax:+49 7223 81235\r\n");
    expect(text).toContain("URL:https://keller.test\r\n");
    expect(text).not.toContain("documents/edit");
    expect(text).toContain("BDAY:--0504\r\n");
    expect(text).toContain("EMAIL;TYPE=work:petra@keller.test\r\n");
    expect(text).toContain("TEL;TYPE=cell:+49 7223 81234\r\n");
    expect(text).toContain("ADR:;;Industriestraße 4;Bühl;;77815;\r\n");
    expect(text).toContain(`${String.raw`NOTE:Wartung\; zweimal im Jahr\nimmer dienstags`}\r\n`);
    expect(text.endsWith("END:VCARD\r\n")).toBe(true);
  });
  it('writes the context "private" as TYPE=home (RFC 9555)', () => {
    const home = {
      ...petra,
      emails: { e: { address: "petra@privat.test", contexts: { private: true } } },
    };
    expect(toVCard(home)).toContain("EMAIL;TYPE=home:petra@privat.test\r\n");
  });
  it("writes groups with their members", () => {
    const group: ContactCard = {
      id: "g",
      uid: "lieferanten",
      addressBookIds: {},
      kind: "group",
      name: { full: "Lieferanten" },
      members: { "petra-keller": true },
    };
    const text = toVCard(group);
    expect(text).toContain("KIND:group\r\nFN:Lieferanten\r\n");
    expect(text).toContain("MEMBER:urn:uuid:petra-keller\r\n");
    expect(
      normalizeMembers(
        { ...group, members: { "urn:uuid:petra-keller": true } },
        new Set(["petra-keller"]),
      ).members,
    ).toEqual({ "petra-keller": true });
  });
  it("folds long lines at 75 octets", () => {
    const folded = foldLine(`NOTE:${"ä".repeat(60)}`);
    for (const line of folded.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`NOTE:${"ä".repeat(60)}`);
  });
  it("folds after 75 octets, then after 74 plus the leading space (RFC 6350 §3.2)", () => {
    expect(foldLine(`NOTE:${"a".repeat(195)}`)).toBe(
      [`NOTE:${"a".repeat(70)}`, "a".repeat(74), "a".repeat(51)].join("\r\n "),
    );
  });
  it("finds duplicates by uid or by name and mail", () => {
    const copy = { ...petra, id: "x", uid: "other" };
    expect(isDuplicate(copy, [petra])).toBe(true);
    expect(isDuplicate({ ...petra, uid: "petra-keller", emails: {} }, [petra])).toBe(true);
    expect(isDuplicate({ ...copy, emails: { e: { address: "neu@x.test" } } }, [petra])).toBe(false);
  });
});

describe("freshCards", () => {
  const person = (i: number, uid?: string): ContactCard => ({
    id: `c${i}`,
    addressBookIds: { b: true },
    ...(uid && { uid }),
    name: {
      components: [
        { kind: "given", value: `Vorname${i}` },
        { kind: "surname", value: `Nachname${i}` },
      ],
    },
    emails: { e1: { address: `person${i}@kunde.test` } },
  });

  it("leaves out the cards in the book and those earlier in the file", () => {
    const existing = [person(1, "u1"), person(2)];
    const cards = [person(1), { ...person(9), uid: "u1" }, person(2), person(3), person(3)];
    expect(freshCards(cards, existing)).toEqual([person(3)]);
  });

  // A customer list from Excel has thousands of rows, and the CSV preview runs this again on
  // every change of a column; comparing each card with all before it took seconds.
  it("checks a file of 5000 cards against 2000 in the book quickly", () => {
    const existing = Array.from({ length: 2000 }, (_, i) => person(i));
    const cards = Array.from({ length: 5000 }, (_, i) => person(i + 1000));
    const start = performance.now();
    expect(freshCards(cards, existing)).toHaveLength(4000);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
