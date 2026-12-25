/** Was beim Speichern einer Adresse und beim Ändern einer Signatur in Identität und Datei kommt. Rein. */
import type { Identity } from "@/jmap/types";
import {
  defaultsOf,
  keepSignature,
  NO_SIGNATURE,
  type SignatureBook,
  withDefaults,
} from "@/lib/signature-book";
import {
  type CompanySignatures,
  type SenderSignatures,
  type SignatureOption,
  senderSignatures,
} from "@/mail-core/signature/choice";

type Content = { html: string; text: string };
export type SignatureFields = { htmlSignature: string; textSignature: string };

const fields = ({ html, text }: Content): SignatureFields => ({
  htmlSignature: html,
  textSignature: text,
});

/**
 * Ob es an einer Adresse etwas zu wählen gibt. Wer nur eine Signatur hat, sieht wie bisher allein
 * ihr Feld; auch die der Firma lässt sich dort ändern.
 */
export const hasChoices = (
  { options, newId }: SenderSignatures,
  reply: string | null | undefined,
): boolean => {
  const filled = options.filter(({ html }) => html);
  return (
    Boolean(reply) ||
    filled.length > 1 ||
    filled.some(({ kind }) => kind === "own") ||
    (filled.length === 1 && newId === NO_SIGNATURE)
  );
};

type AddressChoice = {
  identity: Identity;
  /** Was bisher gilt. */
  current: SenderSignatures;
  /** Die gewählte Option für neue Mails; null für „Keine“, `written`: das Feld der Adresse. */
  picked: SignatureOption | null | "written";
  content: Content;
  /** Nur wenn jemand die Wahl für Antworten geändert hat. */
  reply: string | null;
};

/**
 * Der Standard einer Adresse: für neue Mails der Text in der Identität, sonst in der Datei. Eine
 * Signatur, die nur in der Identität stand, kommt vorher zu den weiteren; `kept` sagt es.
 */
export const chooseDefaults = ({ identity, current, picked, content, reply }: AddressChoice) => {
  const { email } = identity;
  const written = picked === "written";
  const replaced = current.options.find(({ kind, html }) => kind === "address" && html);
  // Wie sie zuletzt im Feld stand, auch noch nicht gespeichert.
  const kept = !written && replaced ? { ...replaced, ...(content.html ? content : {}) } : null;
  const chosen = written ? undefined : (picked?.id ?? NO_SIGNATURE);
  const change = (book: SignatureBook): SignatureBook => {
    const stored = kept
      ? keepSignature(book, { ...kept, id: crypto.randomUUID(), name: email })
      : book;
    const before = defaultsOf(book, email);
    const next = { new: chosen ?? before.new, reply: reply ?? before.reply };
    return next.new === before.new && next.reply === before.reply
      ? stored
      : withDefaults(stored, email, next);
  };
  return {
    change,
    kept: kept !== null,
    signature: written ? fields(content) : fields(picked ?? { html: "", text: "" }),
  };
};

/** Die Adressen, die `id` für neue Mails nehmen: In ihrer Identität steht der Text selbst. */
export const usedBy = (
  identities: Identity[],
  id: string,
  book: SignatureBook,
  company: CompanySignatures,
): Identity[] =>
  identities.filter(
    (identity) => senderSignatures(identity, identity.email, book, company).newId === id,
  );

/** Alle Adressen, für die eine Signatur Standard ist, auch nur für Antworten. */
export const defaultFor = (
  identities: Identity[],
  id: string,
  book: SignatureBook,
  company: CompanySignatures,
): string[] =>
  identities
    .filter((identity) => {
      const { newId } = senderSignatures(identity, identity.email, book, company);
      return newId === id || defaultsOf(book, identity.email).reply === id;
    })
    .map(({ email }) => email);

export const contentOf = fields;
