/**
 * Was die installierte App für die Zeit ohne Netz auf dem Gerät behält (#421): ausgewählte Antworten
 * aus dem Cache der Abfragen. Was hier nicht ausdrücklich steht, kommt nicht auf das Gerät; eine neue
 * Abfrage also auch nicht. Rein: Den Speicher hat offline-store.ts, wem er gehört entscheidet
 * auth/device-copy.ts.
 */
import { contactFields } from "./contact-fields";
import { encryptedPreview, pgpKind } from "./pgp-mail";

export const COPY_VERSION = 1;

/** `days`: so lange ohne Antwort des Servers, und so lange nach dem letzten Öffnen einer Mail. */
export const LIMITS = {
  days: 7,
  mails: 100,
  /** In Zeichen JSON, je Mail, je anderem Eintrag und zusammen. */
  mailSize: 500_000,
  entrySize: 5_000_000,
  totalSize: 25_000_000,
} as const;

const DAY_MS = 86_400_000;

type Kind =
  | "session"
  | "idle"
  | "duty"
  | "principals"
  | "mailboxes"
  | "inbox"
  | "mail"
  | "thread"
  | "addressBooks"
  | "contacts"
  | "calendars"
  | "events";

/** Ein Eintrag im Verzeichnis; sein Inhalt liegt unter `id` daneben. */
export type Meta = {
  id: string;
  key: readonly unknown[];
  kind: Kind;
  account: string | null;
  /** Wann der Server das geantwortet hat. */
  at: number;
  size: number;
  /**
   * Aus jeder Gruppe muss die Liste, zu der es gehört, noch eins nennen (Ordner, Kalender,
   * Adressbuch): eine Mail einen ihrer Ordner, eine Unterhaltung einen Ordner je Mail.
   */
  needs: readonly (readonly string[])[];
  /** Was diese Liste nennt: Konten, lesbare Ordner, Kalender, Adressbücher. */
  ids: readonly string[];
  thread?: string;
};

export type CopyIndex = {
  version: number;
  /** Die Sitzung, unter der alles geladen ist; einer anderen gehört nichts davon. */
  session: string;
  /** Wann der Server zuletzt geantwortet hat. */
  at: number;
  entries: Meta[];
};

/** Ein neuer Stand; ohne Inhalt geht der frühere weg. */
export type Change = { meta: Meta; value: string | null };

type Listed = { id: string; role?: string | null; myRights?: Record<string, unknown> };
type Described = Omit<Meta, "at" | "size" | "ids" | "thread"> & {
  /** Was vom Inhalt bleibt; null: nichts. */
  keep: (data: unknown) => unknown;
  ids?: (data: unknown) => string[];
};

const same = (data: unknown): unknown => data;

const readable = (right: string) => (data: unknown) =>
  (data as Listed[]).filter(({ myRights }) => myRights?.[right] !== false).map(({ id }) => id);

/** Nur Posteingänge: Deren Listen dürfen auf das Gerät, die anderer Ordner nicht. */
const inboxId = (id: string) => `inbox:${id}`;
const folderIds = (data: unknown): string[] => {
  const ids = readable("mayReadItems")(data);
  const inboxes = (data as Listed[]).filter(({ id, role }) => role === "inbox" && ids.includes(id));
  return [...ids, ...inboxes.map(({ id }) => inboxId(id))];
};

/** Der Ordner einer Liste, wenn sie ihn ganz zeigt, nicht gefiltert oder gesucht. */
const wholeFolder = (filter: unknown): string | undefined => {
  if (typeof filter !== "object" || filter === null) return undefined;
  const { mailboxId, ...rest } = filter as Record<string, unknown>;
  return typeof mailboxId === "string" && Object.values(rest).every((value) => value === undefined)
    ? mailboxId
    : undefined;
};

type Page = { emails: unknown[]; total: number };

/** Die erste Seite; `total` passend dazu, damit die Liste ohne Netz nicht nach mehr fragt. */
const firstPage = (data: unknown): unknown => {
  const [page] = (data as { pages: Page[] }).pages;
  return page && { pages: [{ ...page, total: page.emails.length }], pageParams: [0] };
};

type Mail = {
  threadId?: string;
  mailboxIds: Record<string, boolean>;
  preview?: string | null;
  bodyValues?: Record<string, { value: string }>;
  "header:Content-Type"?: string | null;
};

/** Von einer verschlüsselten Mail bleibt nur ihre Zeile in der Liste, wie der Server sie nennt. */
const isEncrypted = (mail: Mail): boolean => {
  const type = mail["header:Content-Type"];
  const text = Object.values(mail.bodyValues ?? {})
    .map(({ value }) => value)
    .join("\n");
  return encryptedPreview(mail.preview, type) || pgpKind(type, text) === "encrypted";
};

const openMail = (data: unknown): unknown => {
  const mail = data as Mail | null;
  return mail && !isEncrypted(mail) ? mail : null;
};

/** Ohne Bilder: Sie sind groß, und ohne sie steht der Kontakt mit seinen Initialen da. */
const withoutMedia = (data: unknown): unknown =>
  (data as Record<string, unknown>[]).map(({ media: _media, ...card }) => card);

/** Die Positivliste. */
const allowed = (key: readonly unknown[]): Described | null => {
  const [account, area, ...rest] = key;
  if (typeof account !== "string") return null;
  const [part, second] = rest;
  const entry = (kind: Kind, own: Partial<Described> = {}): Described => ({
    id: JSON.stringify(key),
    key,
    kind,
    account,
    needs: [],
    keep: same,
    ...own,
  });
  if (key.length === 1 && account === "session")
    return entry("session", {
      account: null,
      ids: (data) => Object.keys((data as { accounts: object }).accounts),
    });
  if (key.length === 2 && account === "company" && area === "idle-logout")
    return entry("idle", { account: null });
  // Bis wann die Sitzung ohne zweite Stufe noch gilt (features/second-step-status).
  if (key.length === 1 && account === "second-step") return entry("duty", { account: null });
  if (key.length === 2 && area === "principals") return entry("principals");
  if (key.length === 2 && area === "mailboxes") return entry("mailboxes", { ids: folderIds });
  if (key.length === 2 && area === "calendars")
    return entry("calendars", { ids: readable("mayReadItems") });
  if (key.length === 2 && area === "addressBooks")
    return entry("addressBooks", { ids: readable("mayRead") });
  if (area === "emails" && key.length === 5) {
    const folder = wholeFolder(part);
    // Eine andere Sortierung ersetzt die vorige.
    return folder
      ? entry("inbox", {
          id: JSON.stringify([account, "inbox", folder]),
          needs: [[inboxId(folder)]],
          keep: firstPage,
        })
      : null;
  }
  if (typeof part !== "string") return null;
  // Die neuen Mails der Startseite und der Glocke (notifications/feed.ts).
  if (
    area === "emails" &&
    key.length === 4 &&
    part === "unread-inbox" &&
    typeof second === "string"
  )
    return entry("inbox", { needs: [[inboxId(second)]] });
  if (area === "email" && key.length === 3) return entry("mail", { keep: openMail });
  if (area === "thread" && key.length === 3) return entry("thread");
  if (area === "contacts" && key.length === 3)
    return entry("contacts", { needs: [[part]], keep: withoutMedia });
  if (area === "events" && key.length === 6 && second === "device")
    return entry("events", { id: JSON.stringify([account, "events", part]), needs: [[part]] });
  return null;
};

/** Der Eintrag zu einer Antwort des Servers; null, wenn sie nicht auf das Gerät darf. */
export const changeOf = (key: readonly unknown[], data: unknown, at: number): Change | null => {
  const described = allowed(key);
  if (!described) return null;
  const { keep, ids, ...meta } = described;
  const kept = keep(data);
  const text = kept === null || kept === undefined ? null : JSON.stringify(kept);
  const limit = meta.kind === "mail" ? LIMITS.mailSize : LIMITS.entrySize;
  const value = text !== null && text.length <= limit ? text : null;
  const mail = meta.kind === "mail" && value !== null ? (kept as Mail) : null;
  const thread = meta.kind === "thread" && value !== null ? (kept as Mail[]) : null;
  const folders = ({ mailboxIds }: Mail) => Object.keys(mailboxIds);
  return {
    value,
    meta: {
      ...meta,
      at,
      size: value?.length ?? 0,
      ids: value === null ? [] : (ids?.(data) ?? []),
      ...(mail ? { needs: [folders(mail)], thread: mail.threadId } : {}),
      ...(thread ? { needs: thread.map(folders) } : {}),
    },
  };
};

/**
 * Was vom Gerät zurückkommt. Die Kopie kann von einer früheren Version der App stammen; Kontakte
 * werden darum gelesen wie eine Antwort des Servers.
 */
export const fromCopy = (key: readonly unknown[], data: unknown): unknown =>
  allowed(key)?.kind === "contacts" ? (data as object[]).map(contactFields) : data;

/** In welcher Liste steht, was es davon noch gibt. */
const LISTED_IN: Partial<Record<Kind, Kind>> = {
  inbox: "mailboxes",
  mail: "mailboxes",
  thread: "mailboxes",
  events: "calendars",
  contacts: "addressBooks",
};

/** Ohne, was der Person nicht mehr geteilt ist oder es nicht mehr gibt. */
const stillShared = (entries: Meta[]): Meta[] => {
  const accounts = entries.find(({ kind }) => kind === "session")?.ids ?? [];
  const listed = ({ account, kind, needs }: Meta): boolean => {
    const list = LISTED_IN[kind];
    if (!list) return true;
    const ids = entries.find((entry) => entry.kind === list && entry.account === account)?.ids;
    return needs.every((group) => group.some((id) => ids?.includes(id)));
  };
  return entries.filter(
    (entry) => (entry.account === null || accounts.includes(entry.account)) && listed(entry),
  );
};

/** Ohne Mails, die zu lange niemand geöffnet hat oder die zu viele sind, samt Unterhaltung. */
const withinLimits = (entries: Meta[], now: number): Meta[] => {
  const isMail = ({ kind }: Meta) => kind === "mail";
  const isThread = ({ kind }: Meta) => kind === "thread";
  const rest = entries.filter((entry) => !isMail(entry) && !isThread(entry));
  const recent = entries
    .filter((entry) => isMail(entry) && now - entry.at <= LIMITS.days * DAY_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, LIMITS.mails);
  const threads = entries.filter(isThread);
  const threadOf = (mail: Meta) =>
    threads.find(({ account, key }) => account === mail.account && key[2] === mail.thread);
  // Jede Mail mit ihrer Unterhaltung, die neueste zuerst.
  const mails = recent.map((mail) => [mail, threadOf(mail)].filter((entry) => entry !== undefined));
  return fitting([...rest.map((entry) => [entry]), ...mails]);
};

/** Die Gruppen der Reihe nach, jede ganz oder gar nicht, solange der Platz reicht. */
const fitting = (groups: Meta[][]): Meta[] => [
  ...groups.reduce(
    ({ kept, size }, group) => {
      const added = group.filter((entry) => !kept.has(entry));
      const next = added.reduce((sum, entry) => sum + entry.size, size);
      return next > LIMITS.totalSize
        ? { kept, size }
        : { kept: new Set([...kept, ...added]), size: next };
    },
    { kept: new Set<Meta>(), size: 0 },
  ).kept,
];

export type SavePlan = { index: CopyIndex; put: [string, string][]; drop: string[] | "all" };

/** Das neue Verzeichnis und was dafür zu schreiben und zu löschen ist. */
export const planSave = (index: CopyIndex, changes: Change[], now: number): SavePlan => {
  const changed = new Map(changes.map((change) => [change.meta.id, change]));
  const candidates = [
    ...index.entries.filter(({ id }) => !changed.has(id)),
    ...[...changed.values()].flatMap(({ meta, value }) => (value === null ? [] : [meta])),
  ];
  const entries = withinLimits(stillShared(candidates), now);
  const ids = new Set(entries.map(({ id }) => id));
  return {
    index: { ...index, entries, at: Math.max(index.at, ...changes.map(({ meta }) => meta.at)) },
    put: [...changed.values()].flatMap(({ meta: { id }, value }): [string, string][] =>
      value !== null && ids.has(id) ? [[id, value]] : [],
    ),
    drop: index.entries.flatMap(({ id }) => (ids.has(id) ? [] : [id])),
  };
};

/** Zu lange kein Kontakt zum Server; auch, wenn die Uhr deutlich vor dem letzten Kontakt steht. */
export const isExpired = ({ at }: CopyIndex, now: number): boolean =>
  now - at > LIMITS.days * DAY_MS || at - now > DAY_MS;
