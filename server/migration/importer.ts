/**
 * Writing moved data into one Stalwart account with the server's key (needs `impersonate`, see
 * server/company/mailstore.ts): mails with Email/import (RFC 8621 §4.8), contacts with
 * ContactCard/parse and appointments with CalendarEvent/parse, then /set. Blobs go inline with
 * Blob/upload (RFC 9404) where they fit into one request (Stalwart: 10 MB per request).
 */
import type { CategoryStore } from "../categories/store";
import { resolveCategories, type SourceCategory } from "./categories";

type Invocation = [string, Record<string, unknown>, string];
/** One JMAP request to Stalwart with the server's key (company/management.ts `createRequest`). */
type StalwartRequest = (methodCalls: Invocation[], using?: string[]) => Promise<Invocation[]>;
/** Uploads a blob into an account, its blobId (company/management.ts `createUpload`). */
type StalwartUpload = (
  accountId: string,
  data: string | Uint8Array,
  type: string,
) => Promise<string>;

const CORE = "urn:ietf:params:jmap:core";
const BLOB = "urn:ietf:params:jmap:blob";
const MAIL = [CORE, "urn:ietf:params:jmap:mail", BLOB];
const CONTACTS = [
  CORE,
  "urn:ietf:params:jmap:contacts",
  "urn:ietf:params:jmap:contacts:parse",
  BLOB,
];
const CALENDARS = [
  CORE,
  "urn:ietf:params:jmap:calendars",
  "urn:ietf:params:jmap:calendars:parse",
  BLOB,
];

/** Mails up to this size go inline (base64 grows by a third); larger ones are uploaded alone. */
export const INLINE_LIMIT = 6_000_000;
const PAGE = 500;

/**
 * Schlüssel für den Dublettenabgleich, wenn Entwürfe getrennt zählen: Ein Entwurf (`$draft`, das
 * JMAP-Gegenstück zu IMAPs `\Draft`, RFC 8621 §10.4.1) trägt die Message-ID der Mail, die später
 * daraus gesendet wird, ist aber eine andere Mail. In der Form aus RFC 5322 §3.6.4
 * (`dot-atom-text`) hat eine Message-ID kein Leerzeichen; in der alten Form (§4.5.4) nur in
 * Anführungszeichen, außerhalb ist es CFWS und gehört nicht zur ID. Kein Schlüssel einer anderen
 * Mail beginnt also mit `$draft `.
 */
export const draftKey = (messageId: string) => `$draft ${messageId}`;

/** Die Schlüssel einer Mail für `knownMessageIds`: ihre Message-IDs, Entwürfe auf Wunsch getrennt. */
const keysOf = (email: Record<string, unknown>, draftsApart: boolean): string[] => {
  const ids = (email.messageId as string[] | null) ?? [];
  const draft = draftsApart && Boolean((email.keywords as Record<string, true> | null)?.$draft);
  return draft ? ids.map(draftKey) : ids;
};

export type Folder = { id: string; name: string; parentId: string | null; role: string | null };
export type MailToImport = {
  raw: Uint8Array;
  mailboxId: string;
  /** JMAP keywords such as $seen and $flagged. */
  keywords: Record<string, true>;
  receivedAt: string | null;
  /** Categories of the old mailbox, by name; they become keywords of the account's categories. */
  categories?: SourceCategory[];
};
export type Outcome = { imported: number; failed: string[] };
/**
 * Je Mail eines Stapels die neue Email-Id, oder null, wenn Stalwart sie abgelehnt hat; `deferred`:
 * die Mails (als Index), die Stalwart wegen seiner Upload-Grenze nicht angenommen hat – weder
 * importiert noch fehlgeschlagen, sie kommen in einem späteren Lauf wieder.
 */
export type MailOutcome = Outcome & { ids: (string | null)[]; deferred: number[] };

type Response = Record<string, unknown>;

const failures = (result: Response, key: string): string[] =>
  Object.values((result[key] ?? {}) as Record<string, { type: string; description?: string }>).map(
    (error) => error.description ?? error.type,
  );

const base64 = (data: Uint8Array | string) =>
  Buffer.from(typeof data === "string" ? new TextEncoder().encode(data) : data).toString("base64");

/**
 * Stalwart lehnt einen Upload an der Grenze mit 429 ab (crates/jmap/src/blob/upload.rs,
 * `LimitEvent::BlobQuota` → `RequestError::over_blob_quota`); createUpload behält den Status.
 */
const overQuota = (error: unknown) => (error as { status?: number }).status === 429;

const importArgs = (mail: MailToImport, blobId: string) => ({
  blobId,
  mailboxIds: { [mail.mailboxId]: true },
  keywords: mail.keywords,
  ...(mail.receivedAt ? { receivedAt: mail.receivedAt } : {}),
});

/**
 * Kleine Mails in einem Rutsch. Hochladen und Importieren getrennt: Ein Blob, den Stalwart nicht
 * angenommen hat, ließe über seine Referenz das ganze Email/import scheitern („blobId reference …
 * not found“), die Mails davor eingeschlossen.
 */
const importBatch = async (
  request: StalwartRequest,
  accountId: string,
  mails: MailToImport[],
): Promise<MailOutcome> => {
  const [[, uploaded]] = (await request(
    [
      [
        "Blob/upload",
        {
          accountId,
          create: Object.fromEntries(
            mails.map((mail, i) => [
              `b${i}`,
              { data: [{ "data:asBase64": base64(mail.raw) }], type: "message/rfc822" },
            ]),
          ),
        },
        "u",
      ],
    ],
    MAIL,
  )) as [[string, Response, string]];
  const blobs = (uploaded.created ?? {}) as Record<string, { id: string }>;
  const notUploaded = (uploaded.notCreated ?? {}) as Record<string, { type: string }>;
  const deferred = mails.flatMap((_, i) => (notUploaded[`b${i}`]?.type === "overQuota" ? [i] : []));
  const ready = mails.flatMap((mail, i) => {
    const blob = blobs[`b${i}`];
    return blob ? [[`e${i}`, importArgs(mail, blob.id)] as const] : [];
  });
  const [[, result]] = ready.length
    ? ((await request(
        [["Email/import", { accountId, emails: Object.fromEntries(ready) }, "i"]],
        MAIL,
      )) as [[string, Response, string]])
    : [["", {} as Response, ""]];
  const created = (result.created ?? {}) as Record<string, { id: string }>;
  return {
    imported: Object.keys(created).length,
    failed: [
      ...Object.entries(notUploaded)
        .filter(([, error]) => error.type !== "overQuota")
        .map(([, error]) => (error as { description?: string }).description ?? error.type),
      ...failures(result, "notCreated"),
    ],
    ids: mails.map((_, i) => created[`e${i}`]?.id ?? null),
    deferred,
  };
};

/** Eine große Mail allein über den Upload; an der Upload-Grenze zurückgestellt. */
const importLarge = async (
  request: StalwartRequest,
  upload: StalwartUpload,
  accountId: string,
  mail: MailToImport,
): Promise<MailOutcome> => {
  const blobId = await upload(accountId, mail.raw, "message/rfc822").catch((error: unknown) => ({
    error,
  }));
  if (typeof blobId !== "string")
    return overQuota(blobId.error)
      ? { imported: 0, failed: [], ids: [null], deferred: [0] }
      : { imported: 0, failed: ["Mail zu groß zum Hochladen"], ids: [null], deferred: [] };
  const [[, result]] = (await request(
    [["Email/import", { accountId, emails: { e: importArgs(mail, blobId) } }, "0"]],
    MAIL,
  )) as [[string, Response, string]];
  const created = result.created as Record<string, { id: string }> | undefined;
  return {
    imported: created?.e ? 1 : 0,
    failed: failures(result, "notCreated"),
    ids: [created?.e?.id ?? null],
    deferred: [],
  };
};

export const createImporter = (
  request: StalwartRequest,
  upload: StalwartUpload,
  /** Without it, categories of the old mailbox are left out. */
  categoryStore?: CategoryStore,
) => {
  /** The batch's categories as keywords; categories the account lacks are added first. */
  const withCategories = async (
    accountId: string,
    mails: MailToImport[],
  ): Promise<MailToImport[]> => {
    const wanted = mails.flatMap((mail) => mail.categories ?? []);
    if (!categoryStore || !wanted.length) return mails;
    const existing = (await categoryStore.list([accountId]))[accountId] ?? [];
    const { categories, keywords } = resolveCategories(existing, wanted);
    if (categories.length !== existing.length) await categoryStore.save(accountId, categories);
    return mails.map((mail) => ({
      ...mail,
      keywords: {
        ...mail.keywords,
        ...Object.fromEntries(
          (mail.categories ?? []).flatMap((category) => {
            const keyword = keywords.get(category.name.trim().toLowerCase());
            return keyword ? [[keyword, true as const]] : [];
          }),
        ),
      },
    }));
  };

  /** Some properties (and the id) of all objects a query finds, page by page. */
  const collect = async (
    accountId: string,
    method: "Email" | "ContactCard" | "CalendarEvent",
    properties: string[],
    using: string[],
    filter?: Record<string, unknown>,
  ): Promise<Record<string, unknown>[]> => {
    const values: Record<string, unknown>[] = [];
    for (let position = 0; ; position += PAGE) {
      const [query, get] = await request(
        [
          [
            `${method}/query`,
            { accountId, position, limit: PAGE, ...(filter ? { filter } : {}) },
            "q",
          ],
          [
            `${method}/get`,
            {
              accountId,
              "#ids": { resultOf: "q", name: `${method}/query`, path: "/ids" },
              properties,
            },
            "g",
          ],
        ],
        using,
      );
      const list = (get![1].list ?? []) as Record<string, unknown>[];
      values.push(...list);
      if ((query![1].ids as string[]).length < PAGE) return values;
    }
  };

  /**
   * Message-ID → email id of the mails already in the account, against duplicates; with `after`
   * only those received since then (RFC 8621 §4.4.1), for a few new mails instead of the whole
   * account. A Message-ID search would need Stalwart's header index, which is off by default.
   * `draftsApart`: Entwürfe unter `draftKey`, damit eine gesendete Mail nicht als ihr Entwurf gilt.
   */
  const knownMessageIds = async (accountId: string, after?: Date, draftsApart = false) => {
    const known = new Map<string, string>();
    const filter = after ? { after: after.toISOString().replace(/\.\d{3}Z$/, "Z") } : undefined;
    const properties = draftsApart ? ["messageId", "keywords"] : ["messageId"];
    for (const email of await collect(accountId, "Email", properties, MAIL, filter)) {
      for (const key of keysOf(email, draftsApart)) known.set(key, email.id as string);
    }
    return known;
  };

  /** Puts mails that are already there into one more folder (a second Gmail label). */
  const addToFolders = async (accountId: string, folderOf: Record<string, string>) => {
    const ids = Object.keys(folderOf);
    if (!ids.length) return;
    await request(
      [
        [
          "Email/set",
          {
            accountId,
            update: Object.fromEntries(
              ids.map((id) => [id, { [`mailboxIds/${folderOf[id]}`]: true }]),
            ),
          },
          "0",
        ],
      ],
      MAIL,
    );
  };

  const folders = async (accountId: string): Promise<Folder[]> => {
    const [[, result]] = (await request(
      [["Mailbox/get", { accountId, properties: ["name", "parentId", "role"] }, "0"]],
      MAIL,
    )) as [[string, Response, string]];
    return result.list as Folder[];
  };

  const createFolder = async (
    accountId: string,
    name: string,
    parentId: string | null,
    role: string | null = null,
  ): Promise<string> => {
    const [[, result]] = (await request(
      [
        [
          "Mailbox/set",
          { accountId, create: { f: { name, parentId, ...(role ? { role } : {}) } } },
          "0",
        ],
      ],
      MAIL,
    )) as [[string, Response, string]];
    const id = (result.created as Record<string, { id: string }> | undefined)?.f?.id;
    if (!id) throw new Error(`Ordner ${name}: ${failures(result, "notCreated")[0] ?? "Fehler"}`);
    return id;
  };

  /** One batch of small mails in one request; a large mail alone through the upload. */
  const importMails = async (accountId: string, given: MailToImport[]): Promise<MailOutcome> => {
    const mails = await withCategories(accountId, given);
    if (mails.length === 1 && mails[0]!.raw.length > INLINE_LIMIT)
      return importLarge(request, upload, accountId, mails[0]!);
    return importBatch(request, accountId, mails);
  };

  /** Parses files (vCard or iCalendar) in Stalwart; per file the parsed objects. */
  const parse = async (
    accountId: string,
    method: "ContactCard/parse" | "CalendarEvent/parse",
    type: string,
    texts: string[],
    using: string[],
  ): Promise<unknown[][]> => {
    const [uploaded, parsed] = await request(
      [
        [
          "Blob/upload",
          {
            accountId,
            create: Object.fromEntries(
              texts.map((text, i) => [`b${i}`, { data: [{ "data:asText": text }], type }]),
            ),
          },
          "u",
        ],
        [method, { accountId, blobIds: texts.map((_, i) => `#b${i}`) }, "p"],
      ],
      using,
    );
    const blobs = (uploaded![1].created ?? {}) as Record<string, { id: string }>;
    const results = (parsed![1].parsed ?? {}) as Record<string, unknown>;
    return texts.map((_, i) => {
      const value = results[blobs[`b${i}`]?.id ?? ""];
      return value === undefined ? [] : Array.isArray(value) ? value : [value];
    });
  };

  const defaultId = async (accountId: string, method: string, using: string[]) => {
    const [[, result]] = (await request(
      [[method, { accountId, properties: ["isDefault"] }, "0"]],
      using,
    )) as [[string, Response, string]];
    const list = result.list as { id: string; isDefault?: boolean }[];
    const found = list.find((item) => item.isDefault) ?? list[0];
    if (!found) throw new Error(`${method}: nichts gefunden`);
    return found.id;
  };

  const create = async (
    accountId: string,
    method: "ContactCard/set" | "CalendarEvent/set",
    objects: Record<string, unknown>[],
    using: string[],
  ): Promise<Outcome> => {
    if (!objects.length) return { imported: 0, failed: [] };
    const [[, result]] = (await request(
      [
        [
          method,
          { accountId, create: Object.fromEntries(objects.map((o, i) => [`c${i}`, o])) },
          "0",
        ],
      ],
      using,
    )) as [[string, Response, string]];
    return {
      imported: Object.keys(result.created ?? {}).length,
      failed: failures(result, "notCreated"),
    };
  };

  return {
    knownMessageIds,
    addToFolders,
    folders,
    createFolder,
    importMails,
    contacts: {
      known: (accountId: string) => collect(accountId, "ContactCard", ["name", "emails"], CONTACTS),
      parse: (accountId: string, texts: string[]) =>
        parse(accountId, "ContactCard/parse", "text/vcard", texts, CONTACTS),
      defaultBook: (accountId: string) => defaultId(accountId, "AddressBook/get", CONTACTS),
      create: (accountId: string, cards: Record<string, unknown>[]) =>
        create(accountId, "ContactCard/set", cards, CONTACTS),
    },
    events: {
      knownUids: async (accountId: string) =>
        new Set(
          (await collect(accountId, "CalendarEvent", ["uid"], CALENDARS)).map(
            (e) => e.uid as string,
          ),
        ),
      parse: (accountId: string, texts: string[]) =>
        parse(accountId, "CalendarEvent/parse", "text/calendar", texts, CALENDARS),
      defaultCalendar: (accountId: string) => defaultId(accountId, "Calendar/get", CALENDARS),
      create: (accountId: string, events: Record<string, unknown>[]) =>
        create(accountId, "CalendarEvent/set", events, CALENDARS),
    },
  };
};

export type Importer = ReturnType<typeof createImporter>;
