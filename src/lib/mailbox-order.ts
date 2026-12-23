/**
 * In welcher Reihenfolge jemand die anderen Postfächer sieht (info@, rechnung@ …), als Konto-IDs.
 * JMAP kennt für Konten keine Reihenfolge (RFC 8620 §2), deshalb steht sie als private JMAP Object
 * Metadata (draft-ietf-jmap-metadata) am eigenen Posteingang: Private Werte sieht nur, wer sie
 * geschrieben hat, auch wenn der Posteingang freigegeben ist (Stalwart,
 * crates/common/src/storage/metadata/viewer.rs). Pure.
 */
import type { Mailbox } from "@/model/jmap";
import { ASSIGNMENT_NAMESPACE as NAMESPACE } from "./assignment";
import { findRole } from "./mailboxes";

/** Die Eigenschaft für Mailbox/get und den Patch in Mailbox/set. */
export const MAILBOX_ORDER_PROPERTY = `privateMetadata/${NAMESPACE}` as const;

/** Die gewählte Reihenfolge aus den Ordnern des eigenen Postfachs; leer, solange nichts umsortiert ist. */
export const mailboxOrderOf = (own: Mailbox[]): string[] => {
  const stored = findRole(own, "inbox")?.privateMetadata?.[NAMESPACE]?.mailboxOrder;
  return Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : [];
};

/** Die Ordner mit dieser Reihenfolge am Posteingang, für den Cache, bevor der Server antwortet. */
export const withMailboxOrder = (own: Mailbox[], order: string[]): Mailbox[] => {
  const inbox = findRole(own, "inbox");
  return own.map((box) =>
    box === inbox
      ? {
          ...box,
          privateMetadata: { ...box.privateMetadata, [NAMESPACE]: { mailboxOrder: order } },
        }
      : box,
  );
};
