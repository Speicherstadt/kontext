import { describe, expect, it } from "vitest";
import {
  defaultsOf,
  EMPTY_BOOK,
  formatBook,
  freeSignatureName,
  keepSignature,
  parseBook,
  removeSignature,
  type SignatureBook,
  withDefaults,
  withSignature,
} from "./signature-book";

const short = { id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" };
const english = { id: "s2", name: "Englisch", html: "<p>Regards</p>", text: "Regards" };
const book: SignatureBook = {
  signatures: [short, english],
  defaults: { "jonas@weber.test": { new: "s1", reply: "s2" }, "info@weber.test": { reply: "s1" } },
};

describe("Signaturen in der Datei", () => {
  it("kommen heraus, wie sie hineingingen", () => {
    expect(parseBook(formatBook(book))).toEqual(book);
  });

  it.each([
    "",
    "{",
    "[]",
    "null",
    '{"version":2,"signatures":[],"defaults":{}}',
    '{"version":1,"signatures":[{"id":"s1"}],"defaults":{}}',
    '{"version":1,"signatures":[]}',
  ])("nimmt nichts an, was es nicht versteht: %s", (text) => {
    expect(parseBook(text)).toBeNull();
  });

  it("ersetzt eine an ihrer Stelle und hängt neue an", () => {
    const changed = withSignature(book, { ...short, name: "Ganz kurz" });
    expect(changed.signatures.map(({ name }) => name)).toEqual(["Ganz kurz", "Englisch"]);
    const more = withSignature(book, { ...short, id: "s3", name: "Drei" });
    expect(more.signatures.map(({ name }) => name)).toEqual(["Kurz", "Englisch", "Drei"]);
  });

  it("löscht nur die eine; wo sie Standard war, ist danach keine", () => {
    expect(removeSignature(book, "s1")).toEqual({
      signatures: [english],
      defaults: {
        "jonas@weber.test": { new: "none", reply: "s2" },
        "info@weber.test": { reply: "none" },
      },
    });
  });

  it("findet die Standards ohne auf Groß- und Kleinschreibung zu achten", () => {
    const changed = withDefaults(EMPTY_BOOK, "Jonas@Weber.test", { reply: "none" });
    expect(defaultsOf(changed, "jonas@weber.test")).toEqual({ reply: "none" });
    expect(defaultsOf(changed, "constructor")).toEqual({});
  });

  it("zählt gleiche Namen weiter", () => {
    expect(freeSignatureName(book, "Neu")).toBe("Neu");
    const twice = withSignature(book, { ...short, id: "s3", name: "Kurz (2)" });
    expect(freeSignatureName(twice, "Kurz")).toBe("Kurz (3)");
  });

  it("hebt eine auf, aber keine zweimal", () => {
    expect(keepSignature(book, { ...short, id: "s9", name: "Andere" })).toBe(book);
    const kept = keepSignature(book, { ...short, id: "s9", html: "<p>neu</p>" });
    expect(kept.signatures.at(-1)).toMatchObject({ id: "s9", name: "Kurz (2)" });
  });
});
