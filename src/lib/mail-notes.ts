/**
 * Interne Notizen an einer Mail im gemeinsamen Postfach: an der Mail selbst, als gemeinsame JMAP
 * Object Metadata wie die Zuweisung (assignment.ts). Jede Notiz hat ihren eigenen Namensraum: Stalwart
 * schreibt in einen erst hinein, wenn es ihn gibt, und zwei erste Notizen in einem gemeinsamen
 * überschreiben sich (an 1.3.2 nachgestellt). So kann keine die andere und keine die Zuweisung treffen.
 *
 * `by` steht darin, wie die App es schrieb. Stalwart hält nicht fest, von wem ein Wert stammt; wer im
 * Postfach schreiben darf, könnte ihn mit einem anderen Programm ändern. Pure.
 */
import { z } from "@/lib/zod";
import type { EmailSummary } from "@/model/jmap";
import { ASSIGNMENT_NAMESPACE } from "./assignment";

const SUFFIX = `.notes.${ASSIGNMENT_NAMESPACE}`;

/**
 * Zeichen je Notiz. Stalwart nimmt 8 KiB je Namensraum (crates/types/src/metadata/limits.rs); ein
 * Zeichen braucht höchstens 3 Byte. Alle Metadaten einer Mail: 64 KiB in 128 Namensräumen.
 */
export const NOTE_MAX = 2000;

export type MailNote = {
  id: string;
  /** Principal-Id der Person. */
  by: string;
  at: string;
  edited?: string;
  text: string;
};

const time = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const stored = z.object({
  by: z.string(),
  at: time,
  edited: time.optional(),
  text: z.string().min(1),
});

type WithMetadata = Pick<EmailSummary, "metadata">;

/** Die Notizen einer Mail, die älteste zuerst. */
export const notesOf = (email: WithMetadata): MailNote[] =>
  Object.entries(email.metadata ?? {})
    .flatMap(([namespace, value]) => {
      if (!namespace.endsWith(SUFFIX)) return [];
      const note = stored.safeParse(value);
      return note.success ? [{ id: namespace.slice(0, -SUFFIX.length), ...note.data }] : [];
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

/** Eine Kennung, die als Teil eines Namensraums gilt: Kleinbuchstaben und Ziffern, höchstens 63. */
export const newNoteId = (): string => `n${crypto.randomUUID().replaceAll("-", "")}`;

// Ein weicher Umbruch aus PowerPoint oder Word (\v) und ein Seitenwechsel (\f) sind Umbrüche; die
// übrigen Steuerzeichen lehnt Stalwart in Metadaten ab (crates/types/src/metadata/json.rs).
const BREAKS = /[\v\f]/g;
const isAllowed = (char: string) => /[\t\n\r]/.test(char) || !/\p{Cc}/u.test(char);

export const noteText = (text: string): string =>
  [...text.replace(BREAKS, "\n")].filter(isAllowed).join("").trim().slice(0, NOTE_MAX);

const storedOf = ({ by, at, edited, text }: MailNote) => ({
  by,
  at,
  ...(edited ? { edited } : {}),
  text,
});

/** Der Email/set-Patch, der die Notiz schreibt; null löscht sie. */
export const notePatch = (id: string, note: MailNote | null): Record<string, unknown> => ({
  [`metadata/${id}${SUFFIX}`]: note && storedOf(note),
});

/** Die Mail mit der Notiz, für die Listen im Zwischenspeicher. */
export const withNote = <T extends WithMetadata>(
  email: T,
  id: string,
  note: MailNote | null,
): T => {
  const { [`${id}${SUFFIX}`]: _, ...others } = email.metadata ?? {};
  return { ...email, metadata: note ? { ...others, [`${id}${SUFFIX}`]: storedOf(note) } : others };
};
