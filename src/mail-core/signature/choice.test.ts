import { describe, expect, it } from "vitest";
import type { Identity } from "@/jmap/types";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import {
  type CompanySignatures,
  defaultSignature,
  NO_COMPANY,
  senderSignatures,
  signaturesOf,
} from "./choice";

const JONAS = "jonas@weber.test";
const identity = (htmlSignature: string, email = JONAS): Identity => ({
  id: email,
  name: "Jonas Weber",
  email,
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature,
});
const short = { id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" };
const twin = { ...short, id: "s2", name: "Kopie" };
const book = (defaults: SignatureBook["defaults"] = {}): SignatureBook => ({
  signatures: [short, twin],
  defaults,
});
const company: CompanySignatures = {
  templates: [
    { id: "main", name: "Lang", html: "<p>[Name]<br>Tel. [Telefon]</p>", text: "[Name]" },
    { id: "c2", name: "Knapp", html: "<p>[E-Mail]</p>", text: "[E-Mail]" },
  ],
  reply: null,
  details: { ...NO_COMPANY.details, phone: "4711" },
};
const of = (html: string, saved = EMPTY_BOOK, firm = NO_COMPANY) =>
  senderSignatures(identity(html), JONAS, saved, firm);

describe("Signaturen eines Absenders", () => {
  it("nach dem Update: die bisherige, für neue Mails und Antworten", () => {
    const { options, newId, replyId } = of("<p>Bisher</p>");
    expect(options).toMatchObject([{ name: JONAS, html: "<p>Bisher</p>", kind: "address" }]);
    expect(newId).toBe(options[0]!.id);
    expect(replyId).toBe(newId);
  });

  it("ohne Signatur bleibt es ohne", () => {
    expect(of("")).toEqual({ options: [], newId: "none", replyId: "none" });
  });

  it("erkennt die gewählte, auch neben einer gleichen", () => {
    expect(of(short.html, book({ [JONAS]: { new: "s2" } })).newId).toBe("s2");
    expect(of(short.html, book()).newId).toBe("s1");
  });

  it("zeigt, was ein anderes Programm hineingeschrieben hat, statt der gemerkten Wahl", () => {
    const { options, newId } = of("<p>Von Thunderbird</p>", book({ [JONAS]: { new: "s1" } }));
    expect(newId).toBe(`address:${JONAS}`);
    expect(options.map(({ id }) => id)).toEqual([`address:${JONAS}`, "s1", "s2"]);
  });

  it("füllt die Vorlagen der Firma und erkennt die übernommene", () => {
    const { options, newId } = of("<p>Jonas Weber<br>Tel. 4711</p>", EMPTY_BOOK, company);
    expect(newId).toBe("main");
    expect(options.map(({ html }) => html)).toEqual([
      "<p>Jonas Weber<br>Tel. 4711</p>",
      `<p>${JONAS}</p>`,
    ]);
  });

  it.each([
    ["eigene Wahl", { reply: "s1" }, "c2", "s1"],
    ["Vorgabe der Firma", {}, "c2", "c2"],
    ["Vorgabe „Keine“", {}, "none", "none"],
    ["ausdrücklich wie bei neuen", { reply: "same" }, "c2", `address:${JONAS}`],
    ["ausdrücklich keine", { reply: "none" }, "c2", "none"],
    ["eine, die es nicht mehr gibt", { reply: "weg" }, null, `address:${JONAS}`],
  ])("für Antworten gilt: %s", (_, defaults, reply, expected) => {
    const saved = book({ [JONAS]: defaults });
    expect(of("<p>Lang</p>", saved, { ...company, reply }).replyId).toBe(expected);
  });
});

describe("beim Schreiben", () => {
  const info = identity("<p>Team</p>", "info@weber.test");
  const jonas = identity("<p>Bisher</p>");

  it("stehen auch die der anderen eigenen Adressen zur Wahl, leere nicht", () => {
    const signatures = signaturesOf(
      [jonas, info],
      ({ email }) => email,
      { signatures: [{ ...short, html: "" }, twin], defaults: {} },
      NO_COMPANY,
      true,
    );
    expect(signatures.of(jonas).options.map(({ name }) => name)).toEqual([
      JONAS,
      "Kopie",
      "info@weber.test",
    ]);
  });

  it("zählen gleiche an mehreren Adressen als eine", () => {
    const alias = identity(jonas.htmlSignature, "jw@weber.test");
    const signatures = signaturesOf(
      [jonas, alias],
      ({ email }) => email,
      EMPTY_BOOK,
      NO_COMPANY,
      true,
    );
    expect(signatures.of(alias)).toMatchObject({
      options: [{ name: "jw@weber.test" }],
      newId: "address:jw@weber.test",
    });
  });

  it("beginnt eine Antwort mit ihrer, eine neue Mail mit der aus der Identität", () => {
    const signatures = signaturesOf(
      [jonas],
      ({ email }) => email,
      book({ [JONAS]: { reply: "s1" } }),
      NO_COMPANY,
      true,
    );
    expect(defaultSignature(signatures, jonas, false)).toBe("<p>Bisher</p>");
    expect(defaultSignature(signatures, jonas, true)).toBe("<p>JW</p>");
  });
});
