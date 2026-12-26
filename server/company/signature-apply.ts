/**
 * Schreibt die Firmen-Signatur in die Absenderadressen eines Kontos. Eine eigene Signatur, die dabei
 * ersetzt wird, kommt vorher zu den weiteren der Person (src/lib/signature-book.ts); geht das nicht,
 * bleibt sie stehen.
 */
import {
  defaultsOf,
  keepSignature,
  NO_SIGNATURE,
  type SignatureBook,
} from "../../src/lib/signature-book";
import type { Identity, Mailstore } from "./mailstore";
import {
  fillHtml,
  NO_DETAILS,
  type SignatureDetails,
  type SignatureTemplate,
  signatureHtml,
  signaturePatches,
} from "./signature";

type Store = Pick<
  Mailstore,
  "listIdentities" | "updateIdentities" | "signatureBook" | "changeSignatureBook"
>;

const filledFrom = <T extends SignatureTemplate>(
  templates: T[],
  { name, email, ...identity }: Identity,
  details: SignatureDetails,
): T | undefined => {
  const html = signatureHtml(identity);
  // Von einer Vorlage ohne Angaben bleibt oft nichts; leer heißt nicht, dass gerade sie hier gilt.
  if (!html) return undefined;
  return templates.find(
    (template) => fillHtml(template.html, { ...details, name, email }) === html,
  );
};

const keepAll =
  (own: Identity[]) =>
  (book: SignatureBook): SignatureBook =>
    own.reduce(
      (kept, identity) =>
        keepSignature(kept, {
          id: crypto.randomUUID(),
          name: identity.email,
          html: signatureHtml(identity),
          text: identity.textSignature ?? "",
        }),
      book,
    );

/** false, wenn Stalwart etwas davon ablehnt. */
const keep = async (mailstore: Store, accountId: string, own: Identity[]): Promise<boolean> => {
  if (!own.length) return true;
  try {
    await mailstore.changeSignatureBook(accountId, keepAll(own));
    return true;
  } catch (error) {
    console.warn(`Signaturen von ${accountId} nicht gesichert: ${(error as Error).message}`);
    return false;
  }
};

/** null, wenn sich die Datei nicht lesen lässt. */
const readBook = (mailstore: Store, accountId: string): Promise<SignatureBook | null> =>
  mailstore.signatureBook(accountId).catch((error: Error) => {
    console.warn(`Signaturen von ${accountId} nicht gelesen: ${error.message}`);
    return null;
  });

/** In jede Adresse; `known`: Vorlagen, deren Text in einer Identität keine eigene Signatur ist. */
export const applySignature = async (
  mailstore: Store,
  accountId: string,
  template: SignatureTemplate,
  { details = NO_DETAILS, known = [] }: { details?: SignatureDetails; known?: SignatureTemplate[] },
): Promise<boolean> => {
  const identities = await mailstore.listIdentities(accountId);
  const own = identities.filter(
    (identity) => signatureHtml(identity) && !filledFrom([template, ...known], identity, details),
  );
  if (!(await keep(mailstore, accountId, own))) return false;
  const patches = signaturePatches(template, identities, details);
  return (await mailstore.updateIdentities(accountId, patches)).ok;
};

/**
 * Nach neuen Angaben: Wo eine Vorlage steht, kommt dieselbe neu ausgefüllt hinein, sonst die erste.
 * Wer eine eigene der weiteren Signaturen oder „Keine“ gewählt hat, behält das.
 */
export const refreshSignature = async (
  mailstore: Store,
  accountId: string,
  templates: SignatureTemplate[],
  { before, details }: { before: SignatureDetails; details: SignatureDetails },
): Promise<boolean> => {
  const [first] = templates;
  if (!first) return false;
  const identities = await mailstore.listIdentities(accountId);
  const filled = identities.map((identity) => ({
    identity,
    template: filledFrom(templates, identity, before),
  }));
  const others = filled.filter(({ template }) => !template).map(({ identity }) => identity);
  const book = others.length ? await readBook(mailstore, accountId) : null;
  // Ohne die Datei steht nicht fest, was die Person gewählt hat: Dann bleibt es, wie es ist.
  const replaced = others.filter((identity) => {
    const html = signatureHtml(identity);
    return (
      book &&
      (html
        ? !book.signatures.some((signature) => signature.html === html)
        : defaultsOf(book, identity.email).new !== NO_SIGNATURE)
    );
  });
  const own = replaced.filter((identity) => signatureHtml(identity));
  if (!(await keep(mailstore, accountId, own))) return false;
  const patches = filled.flatMap(({ identity, template }) =>
    template || replaced.includes(identity)
      ? Object.entries(signaturePatches(template ?? first, [identity], details))
      : [],
  );
  if (!patches.length) return false;
  return (await mailstore.updateIdentities(accountId, Object.fromEntries(patches))).ok;
};
