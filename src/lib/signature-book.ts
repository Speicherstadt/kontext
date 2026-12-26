/**
 * Die weiteren Signaturen einer Person und welche je Absenderadresse Standard ist. Sie liegen als
 * eine Datei in ihrem Konto in Stalwart (jmap/signature-book.ts): Die Identität (RFC 8621 §6) hält
 * nur eine, und JMAP Object Metadata sind mit 8 KiB je Namensraum zu klein für ein Logo. Was für
 * neue Mails gilt, steht weiter in der Identität, damit es auch andere Programme sehen. Rein.
 */
import { lookup } from "./lookup";

export type StoredSignature = { id: string; name: string; html: string; text: string };

/** Statt einer Signatur-ID: keine Signatur; für Antworten: dieselbe wie bei neuen Mails. */
export const NO_SIGNATURE = "none";
export const SAME_AS_NEW = "same";

/**
 * `new`: welche in die Identität kam. Es gilt nur, solange dort noch ihr Text steht; ein anderes
 * Programm oder die Firmenverwaltung kann ihn ersetzt haben. Ohne `reply` gilt die Vorgabe der
 * Firma, sonst dieselbe wie bei neuen Mails.
 */
export type SignatureDefaults = { new?: string; reply?: string };

export type SignatureBook = {
  signatures: StoredSignature[];
  /** Je Absenderadresse, klein geschrieben. */
  defaults: Record<string, SignatureDefaults>;
};

export const EMPTY_BOOK: SignatureBook = { signatures: [], defaults: {} };

/**
 * So groß darf die Datei werden: rund 50 Signaturen mit je 100 KB. Stalwart nähme 25 MiB je Datei,
 * aber sie wird mit jeder Änderung ganz geschrieben und vor jeder Antwort gelesen.
 */
export const BOOK_MAX_BYTES = 5_000_000;

const VERSION = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSignature = (value: unknown): value is StoredSignature =>
  isRecord(value) &&
  [value.id, value.name, value.html, value.text].every((field) => typeof field === "string");

const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Der Inhalt der Datei, oder null: Was Kontext nicht ganz versteht, überschreibt es nie. */
export const parseBook = (text: string): SignatureBook | null => {
  const stored = readJson(text);
  if (!isRecord(stored) || stored.version !== VERSION) return null;
  const { signatures, defaults } = stored;
  if (!Array.isArray(signatures) || !signatures.every(isSignature) || !isRecord(defaults))
    return null;
  return { signatures, defaults: defaults as SignatureBook["defaults"] };
};

export const formatBook = (book: SignatureBook): string =>
  JSON.stringify({ version: VERSION, ...book });

export const defaultsOf = (book: SignatureBook, address: string): SignatureDefaults =>
  lookup(book.defaults, address.toLowerCase()) ?? {};

export const withDefaults = (
  book: SignatureBook,
  address: string,
  defaults: SignatureDefaults,
): SignatureBook => ({
  ...book,
  defaults: { ...book.defaults, [address.toLowerCase()]: defaults },
});

/** Legt eine neue an oder ersetzt die mit derselben ID an ihrer Stelle. */
export const withSignature = (book: SignatureBook, signature: StoredSignature): SignatureBook => ({
  ...book,
  signatures: book.signatures.some(({ id }) => id === signature.id)
    ? book.signatures.map((stored) => (stored.id === signature.id ? signature : stored))
    : [...book.signatures, signature],
});

/** Wo die gelöschte Standard war, gibt es danach keine. */
export const removeSignature = (book: SignatureBook, id: string): SignatureBook => ({
  signatures: book.signatures.filter((signature) => signature.id !== id),
  defaults: Object.fromEntries(
    Object.entries(book.defaults).map(([address, defaults]) => [
      address,
      Object.fromEntries(
        Object.entries(defaults).map(([kind, chosen]) => [
          kind,
          chosen === id ? NO_SIGNATURE : chosen,
        ]),
      ),
    ]),
  ),
});

/** Der Name, mit einer Zahl dahinter, wenn es ihn schon gibt. */
export const freeSignatureName = (book: SignatureBook, name: string, number = 1): string => {
  const tried = number === 1 ? name : `${name} (${number})`;
  return book.signatures.some((signature) => signature.name === tried)
    ? freeSignatureName(book, name, number + 1)
    : tried;
};

/** Hebt eine Signatur auf, die in einer Identität gleich ersetzt wird; schon aufgehoben, bleibt es dabei. */
export const keepSignature = (book: SignatureBook, signature: StoredSignature): SignatureBook =>
  book.signatures.some(({ html }) => html === signature.html)
    ? book
    : withSignature(book, { ...signature, name: freeSignatureName(book, signature.name) });
