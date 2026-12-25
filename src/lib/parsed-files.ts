/**
 * Die Dateien einer Mail, die hier entschlüsselt und mit postal-mime zerlegt wurde. Den Zeichensatz
 * eines Textanhangs lässt postal-mime weg; ohne ihn kämen die Umlaute nach dem Weiterleiten falsch
 * an (`charsetOf`), darum steht er hier aus den Kopfzeilen des Teils. Pure.
 */
import type { Attachment } from "postal-mime";
import { charsetOf } from "./mail-structure";
import type { MimeAttachment } from "./mime";

/** Die Kopfzeilen jedes Teils, umbrochene in einer Zeile. */
const partHeads = (entity: string): string[] =>
  entity
    .replace(/\r?\n/g, "\n")
    .split(/^--.*$/m)
    .map((part) => (part.replace(/^\n/, "").split("\n\n")[0] ?? "").replace(/\n[ \t]+/g, " "));

const headerIn = (head: string, name: string): string =>
  head.split("\n").find((line) => line.toLowerCase().startsWith(`${name}:`)) ?? "";

/**
 * Was jeder Text unter den Dateien als Zeichensatz nennt, in der Reihenfolge der Mail. Datei ist er wie
 * bei postal-mime (isInlineTextNode, src/postal-mime.ts), auch ohne Namen: als Anhang gekennzeichnet
 * oder weder text/plain noch text/html.
 */
const textCharsets = (entity: string): (string | undefined)[] =>
  partHeads(entity).flatMap((head) => {
    const type = headerIn(head, "content-type").replace(/^content-type:\s*/i, "") || "text/plain";
    const attached = /^content-disposition:\s*attachment\b/i.test(
      headerIn(head, "content-disposition"),
    );
    if (!/^text\//i.test(type) || (!attached && /^text\/(plain|html)\b/i.test(type))) return [];
    return [type.match(/;\s*charset\s*=\s*"?([^\s";]+)/i)?.[1]];
  });

const bytesOf = (content: Attachment["content"]) =>
  typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);

const isText = ({ mimeType }: Attachment) => /^text\//i.test(mimeType);

export const parsedFiles = (entity: string, attachments: Attachment[]): MimeAttachment[] => {
  const texts = attachments.filter(isText);
  const charsets = textCharsets(entity);
  // Zählt postal-mime anders, gehört vielleicht keiner zur richtigen Datei: dann lieber keiner.
  const known = charsets.length === texts.length ? charsets : [];
  return attachments.map((file) => ({
    name: file.filename ?? "Anhang",
    type: file.mimeType,
    bytes: bytesOf(file.content),
    ...charsetOf({
      type: file.mimeType,
      // Einen Termin schreibt postal-mime in UTF-8 um.
      charset: file.mimeType === "text/calendar" ? "utf-8" : known[texts.indexOf(file)],
    }),
  }));
};
