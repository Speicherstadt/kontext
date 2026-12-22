import { describe, expect, it } from "vitest";
import { spamAiDetails } from "./spam-ai-note";

const verdict = (category: string) =>
  ({
    kind: "verdict",
    category,
    probability: 0.93,
    confidence: 0.9,
    uncertain: false,
    shadow: false,
  }) as const;

describe("spamAiDetails", () => {
  it("nennt Stalwarts Kategorien in Worten", () => {
    expect(spamAiDetails(verdict("phishing"))).toMatch(/^Phishing · 93\s%$/);
  });

  it("nennt jede andere Kategorie, wie sie heißt, ohne Unterstriche", () => {
    expect(spamAiDetails(verdict("eigene_kategorie"))).toMatch(/^eigene kategorie · 93\s%$/);
    // Was jedes Objekt erbt, steht nicht in der Tabelle der Kategorien.
    expect(spamAiDetails(verdict("constructor"))).toMatch(/^constructor · 93\s%$/);
    expect(spamAiDetails(verdict("__proto__"))).toMatch(/^\s+proto\s+· 93\s%$/);
    expect(spamAiDetails(verdict("toString"))).toMatch(/^toString · 93\s%$/);
  });
});
