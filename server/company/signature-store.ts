/**
 * Die Vorlagen der Firmen-Signatur in Kontexts SQLite. Die für neue Mails steht allein unter dem
 * Schlüssel, den es schon vor mehreren Vorlagen gab: So findet sie auch eine ältere Version. „Für
 * alle übernehmen“ hält den Stand fest, der bei allen gilt; bis dahin sieht niemand eine Änderung.
 */
import { NO_SIGNATURE, type StoredSignature } from "../../src/lib/signature-book";
import type { SignatureTemplate } from "./signature";

/** Die erste Vorlage gilt für neue Mails; `reply`: eine ID, „none“, oder null für dieselbe. */
export type SignatureTemplates = { templates: StoredSignature[]; reply: string | null };

export type SignatureTemplateStore = {
  signatures: () => Promise<SignatureTemplates>;
  saveSignatures: (signatures: SignatureTemplates) => Promise<void>;
  /** Was zuletzt für alle übernommen ist; vor dem ersten Mal das Gespeicherte. */
  publishedSignatures: () => Promise<SignatureTemplates>;
  publishSignatures: () => Promise<void>;
};

const MAIN = "signature";
const REST = "signatureTemplates";
const PUBLISHED = "signaturePublished";

/** Alles außer Text und HTML der ersten Vorlage. */
type Rest = { id: string; name: string; more: StoredSignature[]; reply: string | null };
const NO_REST: Rest = { id: "main", name: "", more: [], reply: null };

export const createSignatureTemplateStore = (
  read: (key: string) => Promise<string | null>,
  write: (key: string, value: string) => Promise<void>,
): SignatureTemplateStore => {
  const json = async <T>(key: string): Promise<T | null> => {
    const value = await read(key);
    return value ? (JSON.parse(value) as T) : null;
  };
  const signatures = async (): Promise<SignatureTemplates> => {
    const main = await json<SignatureTemplate>(MAIN);
    if (!main) return { templates: [], reply: null };
    const { id, name, more, reply } = (await json<Rest>(REST)) ?? NO_REST;
    const templates = [{ id, name, html: main.html, text: main.text }, ...more];
    const known = reply === NO_SIGNATURE || templates.some((template) => template.id === reply);
    return { templates, reply: known ? reply : null };
  };
  return {
    signatures,
    saveSignatures: async ({ templates: [main, ...more], reply }) => {
      if (!main) return;
      const before = await signatures();
      if (before.templates.length && !(await read(PUBLISHED)))
        await write(PUBLISHED, JSON.stringify(before));
      const { id, name, html, text } = main;
      await write(REST, JSON.stringify({ id, name, more, reply } satisfies Rest));
      await write(MAIN, JSON.stringify({ html, text }));
    },
    publishedSignatures: async () => (await json<SignatureTemplates>(PUBLISHED)) ?? signatures(),
    publishSignatures: async () => write(PUBLISHED, JSON.stringify(await signatures())),
  };
};
