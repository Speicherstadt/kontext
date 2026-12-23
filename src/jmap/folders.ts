/**
 * Managing own folders: rename, move, delete, and "Alle als gelesen markieren" (RFC 8621 §2.5
 * Mailbox/set, §4.4 Email/query, §4.6 Email/set). JMAP has no "set by query", so mails are
 * changed page by page; pages stay below Stalwart's `maxObjectsInGet` and `maxObjectsInSet`.
 */

import { emptyFolderPlan, type FolderMail } from "@/lib/empty-folder";
import type { FolderPatch } from "@/lib/folder-drop";
import { MAILBOX_ORDER_PROPERTY } from "@/lib/mailbox-order";
import { assertSetOk, type JmapClient } from "./client";

const PAGE = 250;

/**
 * Hands the mails matching `filter` to `change` a page at a time, until none match any more:
 * `change` must take every mail of its page out of the filter, so each query starts at the top.
 * Returns how many mails it changed.
 */
export const drainEmails = async (
  client: JmapClient,
  accountId: string,
  filter: Record<string, unknown>,
  change: (mails: FolderMail[]) => Record<string, unknown>,
): Promise<number> => {
  // let: Zähler über die Seiten; eine Schleife liest hier klarer als Rekursion.
  let changed = 0;
  // let: die Ids der vorigen Seite, um eine Seite zu erkennen, die sich nicht ändert.
  let previous = "";
  for (;;) {
    const [, got] = await client.request([
      ["Email/query", { accountId, filter, limit: PAGE }, "q"],
      [
        "Email/get",
        {
          accountId,
          "#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
          properties: ["mailboxIds"],
        },
        "g",
      ],
    ]);
    const mails = (got![1] as { list: FolderMail[] }).list;
    if (!mails.length) return changed;
    // Dieselbe Seite noch einmal: die Änderung hat nicht gewirkt (ein Standardordner darin, eine
    // Regel, die Mails zurücklegt). Lieber aufhören, als den Server endlos zu fragen.
    const page = mails.map((mail) => mail.id).join(",");
    if (page === previous) throw new Error("Die Mails im Ordner ändern sich nicht weiter.");
    previous = page;
    assertSetOk(await client.call("Email/set", { accountId, ...change(mails) }), "Email/set");
    changed += mails.length;
  }
};

/** Every unread mail of the folder gets `$seen`, not only the ones the list has loaded. */
export const markMailboxRead = (client: JmapClient, accountId: string, mailboxId: string) =>
  drainEmails(client, accountId, { inMailbox: mailboxId, notKeyword: "$seen" }, (mails) => ({
    update: Object.fromEntries(mails.map((mail) => [mail.id, { "keywords/$seen": true }])),
  }));

/**
 * Ein neuer Name, Elternordner (null: ganz oben) oder Platz für mehrere Ordner; Kreise lehnt der
 * Server ab (RFC 8621 §2). Stalwart speichert `sortOrder` am Ordner, nicht je Person
 * (crates/email/src/mailbox/mod.rs): In info@ gilt die Reihenfolge für alle.
 */
export const updateMailboxes = async (
  client: JmapClient,
  accountId: string,
  update: Record<string, FolderPatch>,
): Promise<void> => {
  assertSetOk(await client.call("Mailbox/set", { accountId, update }), "Mailbox/set");
};

export const updateMailbox = (
  client: JmapClient,
  accountId: string,
  id: string,
  patch: FolderPatch,
): Promise<void> => updateMailboxes(client, accountId, { [id]: patch });

/**
 * Die Reihenfolge der anderen Postfächer (lib/mailbox-order.ts) am eigenen Posteingang. Immer der
 * ganze Namensraum: Hineinpatchen lässt Stalwart erst, wenn es ihn gibt (lib/assignment.ts).
 */
export const setMailboxOrder = async (
  client: JmapClient,
  accountId: string,
  inboxId: string,
  mailboxOrder: string[],
): Promise<void> => {
  const update = { [inboxId]: { [MAILBOX_ORDER_PROPERTY]: { mailboxOrder } } };
  assertSetOk(await client.call("Mailbox/set", { accountId, update }), "Mailbox/set");
};

/**
 * Deletes folders, deepest first: RFC 8621 §2.5 refuses a folder with subfolders
 * (`mailboxHasChild`). Their mails go to the Papierkorb first, so they can be brought back;
 * `onDestroyRemoveEmails` would delete them for good (Stalwart, crates/email/src/mailbox/
 * destroy.rs). A mail that is also in another folder only leaves this one (empty-folder.ts).
 * Without a Papierkorb the server removes the mails with the folder.
 */
export const deleteMailboxes = async (
  client: JmapClient,
  accountId: string,
  deepestFirst: string[],
  trashId: string | undefined,
): Promise<void> => {
  for (const id of deepestFirst) {
    if (trashId) {
      await drainEmails(client, accountId, { inMailbox: id }, (mails) => {
        const { destroy: onlyHere, unlink } = emptyFolderPlan(mails, id);
        const leave = { [`mailboxIds/${id}`]: null };
        return {
          update: Object.fromEntries([
            ...onlyHere.map((mail) => [mail, { ...leave, [`mailboxIds/${trashId}`]: true }]),
            ...unlink.map((mail) => [mail, leave]),
          ]),
        };
      });
    }
    const result = await client.call("Mailbox/set", {
      accountId,
      destroy: [id],
      onDestroyRemoveEmails: !trashId,
    });
    assertSetOk(result, "Mailbox/set");
  }
};
