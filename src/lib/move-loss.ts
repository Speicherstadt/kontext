/**
 * Was Mails beim Verschieben in ein anderes Postfach verlieren, wenn dem Zielordner `maySetMetadata`
 * fehlt: Stalwart nimmt gemeinsame Metadaten seit 1.4.0 nur mit diesem Recht in die Kopie mit
 * (crates/jmap/src/email/copy.rs; CHANGELOG 1.4.0, „Metadata“), und das Original ist danach gelöscht.
 */
import type { EmailSummary } from "@/model/jmap";
import { assignmentOf } from "./assignment";
import { notesOf } from "./mail-notes";

/** `count` von `total` Mails sind betroffen. */
export type MoveLoss = { notes: boolean; assignment: boolean; count: number; total: number };

type WithMetadata = Pick<EmailSummary, "metadata">;

const hasNotes = (mail: WithMetadata) => notesOf(mail).length > 0;

const hasAssignment = (mail: WithMetadata) => {
  const { assignee, done } = assignmentOf(mail);
  return assignee !== null || done;
};

/** Interne Notizen und Zuweisungen dieser Mails; null, wenn es keine gibt. */
export const moveLoss = (mails: WithMetadata[]): MoveLoss | null => {
  const affected = mails.filter((mail) => hasNotes(mail) || hasAssignment(mail));
  if (!affected.length) return null;
  return {
    notes: affected.some(hasNotes),
    assignment: affected.some(hasAssignment),
    count: affected.length,
    total: mails.length,
  };
};
