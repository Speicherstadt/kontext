/**
 * Welche Signaturen zu einem Absender gehören und welche davon Standard ist: die eigenen
 * (lib/signature-book.ts), die Vorlagen der Firma mit den Angaben der Person und was sonst in der
 * Identität steht. Rein.
 */
import type { Identity } from "@/jmap/types";
import { textToHtml } from "@/lib/html";
import {
  defaultsOf,
  NO_SIGNATURE,
  SAME_AS_NEW,
  type SignatureBook,
  type StoredSignature,
} from "@/lib/signature-book";
import { fillHtml, fillText, type SignatureDetails } from "../../../server/company/signature";

/** Die Vorlagen der Firma und die eigenen Angaben dafür (/api/signature-details/templates). */
export type CompanySignatures = {
  templates: StoredSignature[];
  /** Vorgabe für Antworten: eine Vorlage, „none“, oder null für dieselbe wie bei neuen Mails. */
  reply: string | null;
  details: SignatureDetails;
};

export const NO_COMPANY: CompanySignatures = {
  templates: [],
  reply: null,
  details: { phone: "", mobile: "", position: "", department: "" },
};

/** `address`: steht nur in der Identität; so ist es bei jedem, der keine weitere angelegt hat. */
export type SignatureOption = StoredSignature & { kind: "address" | "own" | "company" };

export type SenderSignatures = {
  options: SignatureOption[];
  /** Was in der Identität steht, als ID einer Option oder „none“. */
  newId: string;
  /** Was für Antworten und Weiterleitungen gilt, genauso. */
  replyId: string;
};

/** The sender's signature as HTML, as the composer puts it below the text. */
export const signatureOf = (identity: Identity | undefined): string =>
  identity?.htmlSignature || (identity?.textSignature ? textToHtml(identity.textSignature) : "");

/** Die Vorlagen der Firma, ausgefüllt für diesen Absender. */
export const companyOptions = (
  { templates, details }: CompanySignatures,
  { name, email }: Identity,
): SignatureOption[] => {
  const values = { ...details, name, email };
  return templates.map((template) => ({
    ...template,
    html: fillHtml(template.html, values),
    text: fillText(template.text, values),
    kind: "company",
  }));
};

/** `address`: wessen Standards gelten; ein weiteres Postfach (Gmail) folgt der eigenen Adresse. */
export const senderSignatures = (
  identity: Identity,
  address: string,
  book: SignatureBook,
  company: CompanySignatures,
): SenderSignatures => {
  const html = signatureOf(identity);
  const defaults = defaultsOf(book, address);
  const stored: SignatureOption[] = [
    ...book.signatures.map((signature) => ({ ...signature, kind: "own" as const })),
    ...companyOptions(company, identity),
  ];
  const same = stored.filter((option) => option.html === html);
  const match = same.find(({ id }) => id === defaults.new) ?? same[0];
  const own: SignatureOption[] =
    html && !match
      ? [
          {
            // Steht als Wahl in der Mail; die Adresse selbst ginge damit an die Empfänger.
            id: `address:${identity.id}`,
            name: address,
            html,
            text: identity.textSignature,
            kind: "address",
          },
        ]
      : [];
  const options = [...own, ...stored];
  const newId = html ? (match ?? own[0]!).id : NO_SIGNATURE;
  const reply = defaults.reply ?? company.reply ?? SAME_AS_NEW;
  const known = reply === NO_SIGNATURE || stored.some(({ id }) => id === reply);
  return { options, newId, replyId: known ? reply : newId };
};

/** Was Kontext beim Schreiben über die Signaturen der Absender wissen muss. */
export type Signatures = {
  /** Erst dann steht fest, was in eine Antwort oder einen Entwurf kommt. */
  ready: boolean;
  of: (identity: Identity) => SenderSignatures;
  /** Jede, die in einer eigenen Mail stehen kann, als HTML. */
  known: string[];
};

/** Zwei Adressen mit derselben Signatur sind eine Wahl; leere stehen nicht zur Wahl. */
const withoutTwins = (options: SignatureOption[]) =>
  options.filter(
    (option, index) =>
      option.html &&
      !options
        .slice(0, index)
        .some(
          ({ id, html }) => id === option.id || (option.kind === "address" && html === option.html),
        ),
  );

/** Zur Auswahl steht auch, was andere eigene Adressen als Signatur haben. */
export const signaturesOf = (
  identities: Identity[],
  addressOf: (identity: Identity) => string,
  book: SignatureBook,
  company: CompanySignatures,
  ready: boolean,
): Signatures => {
  const all = identities.map((identity) => ({
    identity,
    ...senderSignatures(identity, addressOf(identity), book, company),
  }));
  const addresses = all.flatMap(({ options }) => options.filter(({ kind }) => kind === "address"));
  const resolve = (identity: Identity) =>
    all.find((one) => one.identity.id === identity.id) ??
    senderSignatures(identity, addressOf(identity), book, company);
  return {
    ready,
    known: [...new Set(all.flatMap(({ options }) => options.map(({ html }) => html)))],
    of: (identity) => {
      const { options, newId, replyId } = resolve(identity);
      return { options: withoutTwins([...options, ...addresses]), newId, replyId };
    },
  };
};

/** Die Signatur, mit der eine Mail von `identity` beginnt; leer für keine. */
export const defaultSignature = (
  { of }: Signatures,
  identity: Identity | undefined,
  reply: boolean,
): string => {
  if (!identity) return "";
  const { options, newId, replyId } = of(identity);
  // Für neue Mails gilt die Identität selbst, auch solange die übrigen noch laden.
  if (!reply || replyId === newId) return signatureOf(identity);
  return options.find(({ id }) => id === replyId)?.html ?? "";
};
