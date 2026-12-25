/**
 * Mails in ein Stalwart-Konto importieren (`Email/import`, RFC 8621 §4.8): kleine Mails in einem
 * Stapel über `Blob/upload` (RFC 9404), eine große Mail allein über den HTTP-Upload.
 */
import type { SourceCategory } from "./categories";

export type Invocation = [string, Record<string, unknown>, string];
/** One JMAP request to Stalwart with the server's key (company/management.ts `createRequest`). */
export type StalwartRequest = (
  methodCalls: Invocation[],
  using?: string[],
) => Promise<Invocation[]>;
/** Uploads a blob into an account, its blobId (company/management.ts `createUpload`). */
export type StalwartUpload = (
  accountId: string,
  data: string | Uint8Array,
  type: string,
) => Promise<string>;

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
 * importiert noch fehlgeschlagen, sie kommen in einem späteren Lauf wieder. `categoriesLeftOut`:
 * Kategorien, die nicht mehr in das Konto passten (categories.ts); die Mails kommen trotzdem.
 */
export type MailOutcome = Outcome & {
  ids: (string | null)[];
  deferred: number[];
  categoriesLeftOut?: string[];
};

export type JmapResponse = Record<string, unknown>;

const CORE = "urn:ietf:params:jmap:core";
const BLOB = "urn:ietf:params:jmap:blob";
export const MAIL_CAPABILITIES = [CORE, "urn:ietf:params:jmap:mail", BLOB];

export const failures = (result: JmapResponse, key: string): string[] =>
  Object.values((result[key] ?? {}) as Record<string, { type: string; description?: string }>).map(
    (error) => error.description ?? error.type,
  );

export const base64 = (data: Uint8Array | string) =>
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
export const importBatch = async (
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
    MAIL_CAPABILITIES,
  )) as [[string, JmapResponse, string]];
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
        MAIL_CAPABILITIES,
      )) as [[string, JmapResponse, string]])
    : [["", {} as JmapResponse, ""]];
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
export const importLarge = async (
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
    MAIL_CAPABILITIES,
  )) as [[string, JmapResponse, string]];
  const created = result.created as Record<string, { id: string }> | undefined;
  return {
    imported: created?.e ? 1 : 0,
    failed: failures(result, "notCreated"),
    ids: [created?.e?.id ?? null],
    deferred: [],
  };
};
