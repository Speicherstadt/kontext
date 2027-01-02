/**
 * Kontext spricht mit „Sie“ an, Namen für Eigenes stehen in der Ich-Form (DESIGN.md, „Anrede“).
 * Meldet in messages/de.json jeden Text, der duzt (am Fürwort oder an der Befehlsform „Wähle …“),
 * und in beiden Sprachen jeden, der Ich-Form und Anrede mischt, und jeden Leertext mit Anrede.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PRONOUN = /(?<!\p{L})(?:du|dich|dir|dein\p{L}*|euch|euer|eure\p{L}*)(?!\p{L})/iu;
// Nur Formen, die kein Hauptwort sind: „Frage“, „Suche“ oder „Stelle“ stehen zu Recht in den Texten.
const COMMAND =
  /(?<!\p{L})(?:entsperre|frag|gib|hol|importiere|klicke|kopiere|lege?|lies|melde|nimm|nutze|öffne|prüfe|schalte|schau|schicke|schreibe?|setze|sieh|tippe|trage?|übernimm|versuche? es|vergleiche|wähle|warte)(?!\p{L})/iu;

/** Ohne Zitate: „Schreib Frau Keller …“ ist ein Beispiel, was jemand dem Assistenten sagt. */
const withoutQuotes = (text: string) => text.replace(/„[^“]*“|“[^”]*”/g, "");

const addressesInformally = (text: string) =>
  PRONOUN.test(text) || COMMAND.test(withoutQuotes(text));

const LANGUAGES = ["de", "en"] as const;
type Language = (typeof LANGUAGES)[number];

const FIRST_PERSON = {
  de: /(?<!\p{L})(?:ich|mir|mich|mein(?:e[mnrs]?)?)(?!\p{L})/iu,
  // Das große „I“ allein: Ein kleines steht in „i.e.“.
  en: /(?<!\p{L})(?:[Mm]y|[Mm]e|[Mm]ine|[Mm]yself|I)(?!\p{L})/u,
};
const ADDRESS = {
  de: /(?<!\p{L})(?:Sie|Ihnen|Ihr(?:e[mnrs]?)?)(?!\p{L})/u,
  en: /(?<!\p{L})(?:you|yours?|yourself)(?!\p{L})/iu,
};
/** „Schreiben Sie …“ am Satzanfang: eine Aufforderung, und die siezt. */
const REQUEST = /(?<=^|[.!?] )(?:Bitte )?\p{L}+en Sie(?!\p{L})/gu;

/** Eine Beschriftung in Anführungszeichen zählt nicht: „Mein Board“ darf neben „Ihre Boards“ stehen. */
const mixes = (language: Language, text: string) =>
  FIRST_PERSON[language].test(withoutQuotes(text)) && ADDRESS[language].test(withoutQuotes(text));

const emptyTextAddresses = (language: Language, text: string) =>
  ADDRESS[language].test(withoutQuotes(text).replace(REQUEST, ""));

/** Die Vorlage schreibt die Person selbst: „Ihre Nachricht“ meint, wer die Notiz bekommt. */
const TEMPLATE = "settings_vacation_message_placeholder";

const offendersIn = (language: Language, isWrong: (text: string, key: string) => boolean) => {
  const texts: Record<string, string> = JSON.parse(
    readFileSync(`messages/${language}.json`, "utf8"),
  );
  return Object.entries(texts)
    .filter(([key, text]) => isWrong(text, key))
    .map(([key, text]) => `${key}: ${text}`);
};

describe("Anrede in messages/de.json", () => {
  it("ist überall „Sie“", () => {
    expect(offendersIn("de", addressesInformally)).toEqual([]);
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

describe.each(LANGUAGES)("Ich-Form und Anrede in messages/%s.json", (language) => {
  it("stehen nie im selben Text", () => {
    expect(offendersIn(language, (text, key) => key !== TEMPLATE && mixes(language, text))).toEqual(
      [],
    );
  });

  it("fehlen einem Leertext, denn er steht unter „Mir zugewiesen“ oder „Meine …“", () => {
    expect(
      offendersIn(
        language,
        (text, key) => key.endsWith("_empty") && emptyTextAddresses(language, text),
      ),
    ).toEqual([]);
  });
});

describe("Prüfung auf Ich-Form und Anrede", () => {
  it.each([
    ["de", "Ihre Boards erscheinen dort: Mein Board und jedes gemeinsame Postfach."],
    ["en", "Your boards show up there: My board and every shared mailbox."],
  ] as const)("meldet %s „%s“ als gemischt", (language, text) => {
    expect(mixes(language, text)).toBe(true);
  });

  it.each([
    ["de", "Mir zugewiesen"],
    ["de", "Ihre Boards erscheinen dort: „Mein Board“ und jedes gemeinsame Postfach."],
    ["en", "Your boards show up there: “My board” and every shared mailbox."],
    ["en", "Assigned to you, i.e. open"],
  ] as const)("lässt %s „%s“ zu", (language, text) => {
    expect(mixes(language, text)).toBe(false);
  });

  it.each([
    ["de", "Keine offenen Mails für Sie.", true],
    ["de", "Keine Aufgaben. Neue legen Sie oben an.", true],
    ["en", "No open mails for you.", true],
    ["de", "Keine offenen Mails.", false],
    ["de", "Noch keine Nachrichten. Schreiben Sie die erste.", false],
    ["en", "No tasks. Create new ones above.", false],
  ] as const)("Leertext %s „%s“ spricht an: %s", (language, text, addresses) => {
    expect(emptyTextAddresses(language, text)).toBe(addresses);
  });
});

it("Die Beschreibung der installierten App (vite.config.ts) siezt", () => {
  const description = /description: "([^"]+)"/.exec(readFileSync("vite.config.ts", "utf8"))?.[1];
  expect(description).toContain("Kalender");
  expect(addressesInformally(description ?? "")).toBe(false);
});
