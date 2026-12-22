/**
 * Documents of a shared mailbox (info@, rechnung@): one folder in Dokumente that belongs to the
 * mailbox itself, not to whoever made it first, named after its address (and kept by its id, as
 * members may rename it). Kontext acts there as the
 * mailbox (a token with its own subject, schreibzeug.ts) and keeps the folder shared with the
 * mailbox's people as Stalwart has them: members may change its files, readers only open them.
 * Members see it under "Für mich freigegeben" in Dokumente and beside their own files in Kontext.
 */
import { foldInTurn } from "../in-turn";
import { createCallQueue } from "../phone/call-queue";
import { within } from "../within";
import { createRepeats } from "./repeats";
import { type DocumentShare, isRefusal, type Person, type Schreibzeug } from "./schreibzeug";

export type MailboxRole = "edit" | "view";

/** A shared mailbox and who works in it, by address. */
export type MailboxPeople = {
  id: string;
  email: string;
  people: { email: string; role: MailboxRole }[];
};

/** The company's shared mailboxes (with Stalwart's admin key, see app.ts). */
export type LoadMailboxes = () => Promise<MailboxPeople[]>;

/** The mailbox as a person of Dokumente; its subject never matches one of Kontext's user ids. */
export const mailboxPerson = (mailbox: Pick<MailboxPeople, "id" | "email">): Person => ({
  id: `mailbox:${mailbox.id}`,
  email: mailbox.email,
  name: mailbox.email,
});

export type ShareChange =
  | { kind: "put"; email: string; role: MailboxRole }
  | { kind: "remove"; userId: string };

/** Ob eine Änderung jemandem etwas nimmt: den Ordner oder, wer nur noch liest, das Bearbeiten. */
const takesAway = (current: DocumentShare[]) => {
  const editors = new Set(
    current.filter((share) => share.role === "edit").map((share) => share.email.toLowerCase()),
  );
  return (change: ShareChange) =>
    change.kind === "remove" || (change.role === "view" && editors.has(change.email));
};

/**
 * Was die Freigaben des Ordners genau zu den Personen des Postfachs macht: zuerst die Entfernungen,
 * dann, wer nur noch liest, dann der Rest. Rein.
 */
export const shareChanges = (
  current: DocumentShare[],
  people: MailboxPeople["people"],
): ShareChange[] => {
  const wanted = new Map(people.map((person) => [person.email.toLowerCase(), person.role]));
  const have = new Map(current.map((share) => [share.email.toLowerCase(), share]));
  const takes = takesAway(current);
  const changes = [
    ...current.flatMap((share): ShareChange[] =>
      wanted.has(share.email.toLowerCase()) ? [] : [{ kind: "remove", userId: share.userId }],
    ),
    ...[...wanted].flatMap(([email, role]): ShareChange[] =>
      have.get(email)?.role === role ? [] : [{ kind: "put", email, role }],
    ),
  ];
  return [...changes.filter(takes), ...changes.filter((change) => !takes(change))];
};

/** Where the folders' ids are kept (the database in app.ts), as members may rename the folders. */
export type FolderIds = {
  get: (mailboxId: string) => Promise<string | null>;
  set: (mailboxId: string, folderId: string) => Promise<void>;
};

const warn = (error: Error) => console.warn(`Dokumente: ${error.message}`);

/** So lange wartet ein Abgleich auf Stalwart; danach ist der nächste an der Reihe. */
const LOAD_TIMEOUT_MS = 30_000;

/**
 * Gleicht die Freigaben des Ordners der Reihe nach mit den Personen ab und wirft am Ende den ersten
 * Fehler. Was jemandem etwas nimmt, wird immer versucht, auch wenn anderes scheitert. Antwortet
 * Schreibzeug nicht, entfällt der Rest: Sonst wartete der nächste Abgleich je Freigabe das Zeitlimit
 * ab.
 */
const applyChanges = async (
  schreibzeug: Schreibzeug,
  owner: Person,
  folderId: string,
  people: MailboxPeople["people"],
) => {
  const current = await schreibzeug.shares(owner, folderId);
  const takes = takesAway(current);
  const apply = (change: ShareChange) =>
    change.kind === "remove"
      ? schreibzeug.unshare(owner, folderId, change.userId)
      : schreibzeug.share(owner, folderId, change.email, change.role);
  const { failed } = await foldInTurn(
    shareChanges(current, people),
    { failed: null as Error | null, silent: false },
    async (state, change) => {
      if (state.silent && !takes(change)) return state;
      try {
        await apply(change);
        return state;
      } catch (error) {
        return {
          failed: state.failed ?? (error as Error),
          silent: state.silent || !isRefusal(error),
        };
      }
    },
  );
  if (failed) throw failed;
};

export const createMailboxFolders = ({
  schreibzeug,
  load,
  forget,
  ids,
  timeoutMs = LOAD_TIMEOUT_MS,
  repeatAfterMs,
}: {
  schreibzeug: Schreibzeug;
  load: LoadMailboxes;
  /** Danach liest `load` wieder aus Stalwart statt aus dem Zwischenspeicher. */
  forget?: () => void;
  ids: FolderIds;
  timeoutMs?: number;
  /** Abstände der Wiederholungen eines Abgleichs nach einer Änderung (repeats.ts). */
  repeatAfterMs?: readonly number[];
}) => {
  /** Mailbox id → its folder's id; asked once, also when several ask at the same time. */
  const folders = new Map<string, Promise<string>>();

  // By the kept id; by its name only the first time (a folder from before ids were kept).
  const findOrCreate = async (mailbox: MailboxPeople): Promise<string> => {
    const kept = await ids.get(mailbox.id);
    if (kept) return kept;
    const owner = mailboxPerson(mailbox);
    const { children } = await schreibzeug.list(owner, null);
    const found = children.find((node) => node.kind === "folder" && node.name === mailbox.email);
    const folder = found ?? (await schreibzeug.createFolder(owner, null, mailbox.email));
    await ids.set(mailbox.id, folder.id);
    return folder.id;
  };

  const folderOf = (mailbox: MailboxPeople): Promise<string> => {
    const known = folders.get(mailbox.id);
    if (known) return known;
    const asked = findOrCreate(mailbox);
    folders.set(mailbox.id, asked);
    // Asked again next time when Schreibzeug was not there.
    asked.catch(() => folders.delete(mailbox.id));
    return asked;
  };

  /**
   * Der Stand aus Stalwart. Kommt er erst nach dem Zeitlimit, gibt dieser Abgleich seinen Platz
   * frei, und ein neuer folgt, sobald die Antwort da ist.
   */
  const read = async (mailboxId: string) => {
    const asked = load();
    try {
      return await within(asked, timeoutMs, "Stalwart antwortet nicht.");
    } catch (error) {
      void asked.then(
        () => sync(mailboxId).catch(warn),
        () => undefined,
      );
      throw error;
    }
  };

  /** Gleicht den Ordner mit dem Stand von jetzt ab; null, wenn es das Postfach nicht gibt. */
  const syncNow = async (mailboxId: string) => {
    const mailbox = (await read(mailboxId)).find((each) => each.id === mailboxId);
    if (!mailbox) return null;
    const owner = mailboxPerson(mailbox);
    const folderId = await folderOf(mailbox);
    await applyChanges(schreibzeug, owner, folderId, mailbox.people);
    return { mailbox, folderId };
  };

  const inTurn = createCallQueue();
  /** Je Postfach der Abgleich, der noch nicht begonnen hat. */
  const waiting = new Map<string, ReturnType<typeof syncNow>>();

  /**
   * Ein Abgleich je Postfach zur Zeit, sonst schriebe ein früher begonnener einen älteren Stand
   * über den neueren. Wer wartet, teilt sich den nächsten: Er liest erst, wenn er an der Reihe ist.
   */
  const sync = (mailboxId: string): ReturnType<typeof syncNow> => {
    const joined = waiting.get(mailboxId);
    if (joined) return joined;
    const next = inTurn(mailboxId, () => {
      waiting.delete(mailboxId);
      return syncNow(mailboxId);
    });
    waiting.set(mailboxId, next);
    return next;
  };

  const repeating = createRepeats(warn, repeatAfterMs);

  const inMailbox = (mailbox: MailboxPeople, email: string) =>
    mailbox.people.some((person) => person.email.toLowerCase() === email.toLowerCase());

  return {
    /** The folders of the mailboxes the person works in, made and shared as they stand now. */
    foldersFor: async (email: string) => {
      const mailboxes = (await load()).filter((mailbox) => inMailbox(mailbox, email));
      const synced = await Promise.all(mailboxes.map((mailbox) => sync(mailbox.id)));
      return synced.flatMap((found) =>
        found && inMailbox(found.mailbox, email)
          ? [{ accountId: found.mailbox.id, email: found.mailbox.email, folderId: found.folderId }]
          : [],
      );
    },
    /** The people of these mailboxes, of those the person works in themselves. */
    peopleOf: async (email: string, accountIds: string[]): Promise<string[]> =>
      (await load())
        .filter((mailbox) => accountIds.includes(mailbox.id) && inMailbox(mailbox, email))
        .flatMap((mailbox) => mailbox.people.map((person) => person.email.toLowerCase())),
    /**
     * The mailboxes the person is a member of, as persons of Dokumente, to share files the mailbox
     * owns; who only reads a mailbox shares none of its files.
     */
    ownersFor: async (email: string): Promise<Person[]> =>
      (await load())
        .filter((mailbox) =>
          mailbox.people.some(
            (person) =>
              person.email.toLowerCase() === email.toLowerCase() && person.role === "edit",
          ),
        )
        .map(mailboxPerson),
    /**
     * After the Firmenverwaltung changed who works in a mailbox. Scheitert der Abgleich, läuft er im
     * Hintergrund noch einige Male. Hat Stalwart auf die Änderung nicht geantwortet (`answered`),
     * laufen alle: Es kann sie später noch ausführen.
     */
    changed: async (mailboxId: string, answered = true) => {
      const syncFresh = () => {
        forget?.();
        return sync(mailboxId);
      };
      await repeating(mailboxId, syncFresh, !answered);
    },
  };
};

export type MailboxFolders = ReturnType<typeof createMailboxFolders>;
