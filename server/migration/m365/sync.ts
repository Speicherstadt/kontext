/**
 * One run of a move from Microsoft 365 for one person, with the app the customer's admin allowed
 * (Mail.Read, Contacts.Read, Calendars.Read, User.Read.All as application permissions):
 *
 * - mails per folder with Graph's delta query, so a later run gets only what is new; each new
 *   mail as MIME ($value) into the same folder; Outlook's special folders by their well-known name
 *   (any language), deleted items, junk and the like left out
 * - contacts of the default folder and appointments (single ones and series) on every run; what
 *   is there already is skipped
 *
 * Read only: nothing changes at Microsoft.
 */

import { foldInTurn } from "../../in-turn";
import { addBySize } from "../batch";
import { outlookColor } from "../categories";
import type { TargetFolder } from "../folders";
import type { Importer, MailToImport } from "../importer";
import { createInPages, newCards, newEvents } from "../pim";
import { folderResolver } from "../resolve";
import { addCounts, type FolderState, MOVE_QUOTA_NOTICE, type SyncCounts } from "../syncs";
import { stopAtQuota } from "../upload-quota";
import { GERMAN_TIME, type Graph } from "./graph";
import {
  contactToCard,
  eventToJSCalendar,
  type GraphContact,
  type GraphEvent,
  WELL_KNOWN,
} from "./map";

type GraphFolder = { id: string; displayName: string; childFolderCount?: number };
type GraphMessage = {
  id: string;
  internetMessageId?: string | null;
  isRead?: boolean;
  flag?: { flagStatus?: string } | null;
  categories?: string[];
  receivedDateTime?: string | null;
  "@removed"?: unknown;
};

const MESSAGE_FIELDS = "internetMessageId,isRead,flag,categories,receivedDateTime";
const EVENT_FIELDS =
  "iCalUId,subject,body,bodyPreview,start,end,isAllDay,showAs,location,recurrence,type";

export type M365Run = {
  graph: Graph;
  importer: Importer;
  accountId: string;
  /** The Microsoft 365 mailbox (user principal name). */
  user: string;
  state: Record<string, FolderState>;
  /** Speichert `state` und zählt dazu, was seit dem letzten Aufruf im Konto ankam. */
  save: (counted: Partial<SyncCounts>) => Promise<void>;
};

/** Folder ids of the well-known folders; a missing one (no archive yet) is left out. */
const wellKnownIds = async (graph: Graph, base: string) => {
  const ids = new Map<string, string | null>();
  for (const [name, role] of Object.entries(WELL_KNOWN)) {
    const folder = await graph
      .get<{ id: string }>(`${base}/mailFolders/${name}?$select=id`)
      .catch(() => null);
    if (folder) ids.set(folder.id, role);
  }
  return ids;
};

/** All folders with their target, walking the tree from the top. */
const foldersOf = async (graph: Graph, base: string) => {
  const special = await wellKnownIds(graph, base);
  const result: { id: string; target: TargetFolder }[] = [];
  const walk = async (url: string, parent: TargetFolder | null): Promise<void> => {
    const { items } = await graph.all<GraphFolder>(url);
    for (const folder of items) {
      const role = special.get(folder.id);
      if (role === null) continue; // deleted items, junk, outbox …: not moved, nor below them
      const target: TargetFolder = role
        ? { role, path: [] }
        : parent
          ? { role: parent.role, path: [...parent.path, folder.displayName] }
          : { role: null, path: [folder.displayName] };
      result.push({ id: folder.id, target });
      if (folder.childFolderCount) {
        await walk(`${base}/mailFolders/${folder.id}/childFolders?$top=100`, target);
      }
    }
  };
  await walk(`${base}/mailFolders?$top=100`, null);
  // The inbox first, as with IMAP.
  return result.sort(
    (a, b) => Number(b.target.role === "inbox") - Number(a.target.role === "inbox"),
  );
};

const toKeywords = (message: GraphMessage): Record<string, true> => ({
  ...(message.isRead ? { $seen: true as const } : {}),
  ...(message.flag?.flagStatus === "flagged" ? { $flagged: true as const } : {}),
});

/**
 * Outlook's category colours. Reading them needs MailboxSettings.Read; without it the categories
 * still come, in colours of their own.
 */
const categoryColors = async (graph: Graph, base: string) => {
  const list = await graph
    .all<{ displayName: string; color?: string }>(`${base}/outlook/masterCategories`)
    .then((result) => result.items)
    .catch(() => []);
  return new Map(list.map((entry) => [entry.displayName.toLowerCase(), outlookColor(entry.color)]));
};

/** Eine geholte Nachricht mit ihrer Message-ID, falls sie eine hat. */
type Fetched = { mail: MailToImport; messageId: string | null };

const addFetched = addBySize<Fetched>(({ mail }) => mail.raw.length);

/**
 * Importiert einen Stapel. Sofort zählt, was der nächste Lauf an der Message-ID als vorhanden
 * erkennt und überspringt. Zurück kommt, was erst mit dem Delta-Link des Ordners zählt: Bricht der
 * Lauf vorher ab, bekommt der nächste Fehlschläge und Mails ohne Message-ID noch einmal.
 */
const importBatch = async (
  { importer, accountId, save }: M365Run,
  batch: Fetched[],
): Promise<SyncCounts> => {
  const outcome = await importer.importMails(
    accountId,
    batch.map(({ mail }) => mail),
  );
  const unnamed = batch.filter(({ messageId }, i) => !messageId && outcome.ids[i]).length;
  const { categoriesLeftOut } = outcome;
  await save({
    imported: outcome.imported - unnamed,
    ...(categoriesLeftOut ? { categoriesLeftOut } : {}),
  });
  // An der Upload-Grenze hält es an, bevor der Delta-Link des Ordners gespeichert ist: Der
  // nächste Lauf fragt diese Mails wieder ab.
  stopAtQuota(outcome, MOVE_QUOTA_NOTICE);
  const failed = batch.length - outcome.imported - outcome.deferred.length;
  return { imported: unnamed, added: 0, failed };
};

const syncMails = async (run: M365Run, base: string) => {
  const { graph, importer, accountId, state, save } = run;
  const colors = await categoryColors(graph, base);
  const known = await importer.knownMessageIds(accountId);
  const resolve = folderResolver(importer, accountId, await importer.folders(accountId));
  const flush = async (later: SyncCounts, batch: Fetched[]) =>
    batch.length ? addCounts(later, await importBatch(run, batch)) : later;
  for (const { id, target } of await foldersOf(graph, base)) {
    const start =
      state[id]?.deltaLink ?? `${base}/mailFolders/${id}/messages/delta?$select=${MESSAGE_FIELDS}`;
    const { items, deltaLink } = await graph.all<GraphMessage>(start, "odata.maxpagesize=100");
    const mailboxId = await resolve(target);
    const left = await foldInTurn<GraphMessage, { waiting: Fetched[]; later: SyncCounts }>(
      items,
      { waiting: [], later: { imported: 0, added: 0, failed: 0 } },
      async (held, message) => {
        if (message["@removed"]) return held;
        const messageId = message.internetMessageId?.replace(/^<|>$/g, "") || null;
        if (messageId && known.has(messageId)) return held;
        const raw = await graph.mime(run.user, message.id);
        if (messageId) known.set(messageId, "");
        const mail = {
          raw,
          mailboxId,
          keywords: toKeywords(message),
          categories: (message.categories ?? []).map((name) => ({
            name,
            color: colors.get(name.toLowerCase()),
          })),
          receivedAt: message.receivedDateTime?.replace(/\.\d+Z$/, "Z") ?? null,
        };
        const { send, waiting } = addFetched(held.waiting, { mail, messageId });
        return { waiting, later: await foldInTurn(send, held.later, flush) };
      },
    );
    const later = await flush(left.later, left.waiting);
    if (deltaLink) state[id] = { deltaLink };
    await save(later);
  }
};

export const runM365 = async (run: M365Run): Promise<void> => {
  const { graph, importer, accountId, save } = run;
  const base = `/users/${encodeURIComponent(run.user)}`;
  await syncMails(run, base);

  // Nach jedem Stapel gezählt: Was angelegt ist, überspringt der nächste Lauf.
  const { items: graphContacts } = await graph.all<GraphContact>(`${base}/contacts?$top=100`);
  const cards = await newCards(importer, accountId, graphContacts.map(contactToCard));
  await createInPages(
    (page) => importer.contacts.create(accountId, page),
    cards.fresh,
    ({ imported }) => save({ contacts: imported }),
  );

  const { items: graphEvents } = await graph.all<GraphEvent>(
    `${base}/events?$top=100&$select=${EVENT_FIELDS}`,
    GERMAN_TIME,
  );
  const events = await newEvents(
    importer,
    accountId,
    graphEvents
      .filter((event) => event.iCalUId)
      .map((event) => ({ event: eventToJSCalendar(event, "Europe/Berlin"), uid: event.iCalUId! })),
  );
  await createInPages(
    (page) => importer.events.create(accountId, page),
    events.fresh,
    ({ imported }) => save({ events: imported }),
  );
  await save({ contacts: 0, events: 0 });
};
