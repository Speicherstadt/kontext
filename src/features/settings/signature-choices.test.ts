import { describe, expect, it } from "vitest";
import type { Identity } from "@/jmap/types";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import { type CompanySignatures, NO_COMPANY, senderSignatures } from "@/mail-core/signature/choice";
import { chooseDefaults, defaultFor, hasChoices, usedBy } from "./signature-choices";

const EMAIL = "jonas@weber.test";
const identity = (htmlSignature: string, email = EMAIL): Identity => ({
  id: email,
  name: "Jonas Weber",
  email,
  replyTo: null,
  bcc: null,
  textSignature: "alt",
  htmlSignature,
});
const short = { id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" };
const book: SignatureBook = { signatures: [short], defaults: {} };
const company: CompanySignatures = {
  ...NO_COMPANY,
  templates: [{ id: "main", name: "Firma", html: "<p>[Name]</p>", text: "[Name]" }],
};
const at = (html: string, saved = EMPTY_BOOK, firm = NO_COMPANY) =>
  senderSignatures(identity(html), EMAIL, saved, firm);

describe("Standard je Adresse", () => {
  it("gibt es erst zu wählen, wenn es mehr als eine Signatur gibt", () => {
    expect(hasChoices(at("<p>Bisher</p>"), null)).toBe(false);
    expect(hasChoices(at(""), null)).toBe(false);
    expect(hasChoices(at("<p>Jonas Weber</p>", EMPTY_BOOK, company), null)).toBe(false);
    expect(hasChoices(at("<p>Bisher</p>", book), null)).toBe(true);
    expect(hasChoices(at("<p>JW</p>", book), null)).toBe(true);
    expect(hasChoices(at("", EMPTY_BOOK, company), null)).toBe(true);
    expect(hasChoices(at("<p>Bisher</p>"), "none")).toBe(true);
  });

  it("schreibt für die eigene Signatur der Adresse nichts in die Datei", () => {
    const { change, signature, kept } = chooseDefaults({
      identity: identity("<p>Bisher</p>"),
      current: at("<p>Bisher</p>"),
      picked: "written",
      content: { html: "<p>Neu</p>", text: "Neu" },
      reply: null,
    });
    expect(change(EMPTY_BOOK)).toBe(EMPTY_BOOK);
    expect(signature).toEqual({ htmlSignature: "<p>Neu</p>", textSignature: "Neu" });
    expect(kept).toBe(false);
  });

  it("hebt die bisherige auf, wenn eine andere Standard wird", () => {
    const { change, signature, kept } = chooseDefaults({
      identity: identity("<p>Bisher</p>"),
      current: at("<p>Bisher</p>", book),
      picked: at("<p>Bisher</p>", book).options[1]!,
      content: { html: "", text: "" },
      reply: null,
    });
    expect(change(book)).toMatchObject({
      signatures: [short, { name: EMAIL, html: "<p>Bisher</p>", text: "alt" }],
      defaults: { [EMAIL]: { new: "s1" } },
    });
    expect(signature).toEqual({ htmlSignature: "<p>JW</p>", textSignature: "JW" });
    expect(kept).toBe(true);
  });

  it("merkt sich „Keine“ und die Wahl für Antworten", () => {
    const { change, signature } = chooseDefaults({
      identity: identity("<p>JW</p>"),
      current: at("<p>JW</p>", book),
      picked: null,
      content: { html: "", text: "" },
      reply: "s1",
    });
    expect(change(book)).toEqual({
      signatures: [short],
      defaults: { [EMAIL]: { new: "none", reply: "s1" } },
    });
    expect(signature).toEqual({ htmlSignature: "", textSignature: "" });
  });

  it("nennt die Adressen, die eine Signatur nehmen", () => {
    const all = [identity("<p>JW</p>"), identity("<p>Team</p>", "info@weber.test")];
    const saved = { ...book, defaults: { "info@weber.test": { reply: "s1" } } };
    expect(usedBy(all, "s1", saved, NO_COMPANY).map(({ email }) => email)).toEqual([EMAIL]);
    expect(defaultFor(all, "s1", saved, NO_COMPANY)).toEqual([EMAIL, "info@weber.test"]);
  });
});
