/**
 * Kontext spricht mit „Sie“ an (DESIGN.md, „Texte und Testdaten“). Meldet jeden Text in
 * messages/de.json, der wieder duzt: am Fürwort oder an der Befehlsform („Wähle …“).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PRONOUN = /(?<!\p{L})(?:du|dich|dir|dein\p{L}*|euch|euer|eure\p{L}*)(?!\p{L})/iu;
// Nur Formen, die kein Hauptwort sind: „Frage“, „Suche“ oder „Stelle“ stehen zu Recht in den Texten.
const COMMAND =
  /(?<!\p{L})(?:entsperre|frag|gib|hol|importiere|klicke|kopiere|lege?|lies|melde|nimm|nutze|öffne|prüfe|schalte|schau|schicke|schreibe?|setze|sieh|tippe|trage?|übernimm|versuche? es|vergleiche|wähle|warte)(?!\p{L})/iu;

/** Ohne Zitate: „Schreib Frau Keller …“ ist ein Beispiel, was jemand dem Assistenten sagt. */
const withoutQuotes = (text: string) => text.replace(/„[^“]*“/g, "");

const addressesInformally = (text: string) =>
  PRONOUN.test(text) || COMMAND.test(withoutQuotes(text));

describe("Anrede in messages/de.json", () => {
  it("ist überall „Sie“", () => {
    const texts: Record<string, string> = JSON.parse(readFileSync("messages/de.json", "utf8"));
    const offenders = Object.entries(texts)
      .filter(([, text]) => addressesInformally(text))
      .map(([key, text]) => `${key}: ${text}`);
    expect(offenders).toEqual([]);
  });

  it.each([
    "Du hast zugesagt.",
    "Mit deinem Schlüssel",
    "Wie sicher Mails zu euch unterwegs sind",
    "Wähle links eine Aufgabe aus",
    "Der Passkey hat nicht geantwortet. Versuch es noch einmal.",
    "Nicht gesendet. Prüfe die Empfänger.",
  ])("meldet „%s“", (text) => {
    expect(addressesInformally(text)).toBe(true);
  });

  it.each([
    "Haben Sie Ihr Passwort vergessen?",
    "Schreiben Sie die erste.",
    "Frage an den Assistenten",
    "Zum Beispiel „Schreib Frau Keller eine Antwort“.",
  ])("lässt „%s“ zu", (text) => {
    expect(addressesInformally(text)).toBe(false);
  });
});
