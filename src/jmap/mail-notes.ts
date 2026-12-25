/** Eine interne Notiz an der Mail lesen, schreiben oder löschen (lib/mail-notes.ts). */
import { type MailNote, notePatch, notesOf } from "@/lib/mail-notes";
import type { EmailSummary } from "@/model/jmap";
import { assertSetOk, isJmapError, type JmapClient } from "./client";

const TRIES = 10;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Schreiben zwei gleichzeitig an derselben Mail, lehnt Stalwart eins ganz ab, mit demselben Typ wie
 * ein fehlendes Recht („forbidden“, crates/jmap/src/email/set.rs): dann noch einmal, mit etwas
 * Zufall, damit nicht wieder beide zugleich kommen. Fehlt das Recht wirklich, bleibt der Fehler.
 */
export const setNote = async (
  client: JmapClient,
  accountId: string,
  emailId: string,
  noteId: string,
  note: MailNote | null,
  waitMs = 100,
): Promise<void> => {
  const attempt = async (left: number): Promise<void> => {
    try {
      const update = { [emailId]: notePatch(noteId, note) };
      assertSetOk(await client.call("Email/set", { accountId, update }), "Email/set");
    } catch (error) {
      if (left <= 1 || !isJmapError(error) || error.type !== "forbidden") throw error;
      await pause(waitMs * (0.5 + Math.random()));
      await attempt(left - 1);
    }
  };
  await attempt(TRIES);
};

/** Die Notiz, wie sie jetzt auf dem Server steht; ohne sie undefined. */
export const noteNow = async (
  client: JmapClient,
  accountId: string,
  emailId: string,
  noteId: string,
): Promise<MailNote | undefined> => {
  const { list } = await client.call<{ list: Pick<EmailSummary, "metadata">[] }>("Email/get", {
    accountId,
    ids: [emailId],
    properties: ["metadata"],
  });
  return list.flatMap(notesOf).find((note) => note.id === noteId);
};
