/**
 * Stalwart's management objects (`x:Account`, `x:Role`, `x:Domain`, `x:Authentication`) with the
 * server's own key. Only this file talks to them; the routes decide what is allowed.
 * Methods: crates/jmap-proto/src/request/method.rs; objects: crates/registry/src/schema/structs.rs.
 */
import { chunk } from "../../src/lib/chunk";
import { DEFAULT_CALLS_PER_REQUEST } from "../account-rights";
import { foldInTurn } from "../in-turn";
import type { Domain, Result, Roles, StalwartAccount } from "./accounts";
import { everyAccount } from "./every-account";
import type { IndexQueueEntry } from "./search-index";

const USING = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"];

export type Invocation = [string, Record<string, unknown>, string];

/** The role that marks who may use the Firmenverwaltung; it grants nothing in Stalwart. */
export const COMPANY_ROLE = "Firmenverwaltung (Kontext)";

/** An API key ("API_…") goes as Bearer, "name:password" as Basic. */
export const authorizationFor = (key: string): string =>
  key.startsWith("API_") ? `Bearer ${key}` : `Basic ${Buffer.from(key).toString("base64")}`;

type SetError = { type: string; description?: string; properties?: string[] };
export type SetResult = {
  created?: Record<string, { id: string }>;
  updated?: Record<string, unknown> | null;
  destroyed?: string[] | null;
  notCreated?: Record<string, SetError>;
  notUpdated?: Record<string, SetError>;
  notDestroyed?: Record<string, SetError>;
};

/**
 * A right this Stalwart does not know, so it is older than Kontext asks for: Stalwart refuses it
 * as invalidPatch on `enabledPermissions`, on create with "Invalid key for object property", on
 * update with "Invalid value for object property" (Map::patch in crates/registry/src/types/map.rs,
 * From<PatchError> in crates/jmap-proto/src/error/set.rs of stalwartlabs/stalwart v1.2.3).
 */
const isUnknownRight = (error: SetError): boolean =>
  error.type === "invalidPatch" &&
  (error.properties ?? []).some((path) => path.startsWith("enabledPermissions"));

const UNKNOWN_RIGHT_MESSAGE =
  "Stalwart kennt ein Recht nicht, das Kontext verlangt, und ist damit älter als für diese " +
  "Kontext-Version nötig. Zuerst Stalwart auf die Version heben, die deploy/.env.example als " +
  "STALWART_VERSION nennt (in deploy/.env; Quadlet: Image= in stalwart.container), dann den " +
  "Befehl erneut ausführen (docs/installation-updates.md).";

/** Stalwart's reasons in words for the Firmenverwaltung and the setup command. */
export const describeSetError = (error: SetError): string => {
  if (error.type === "primaryKeyViolation") return "Diese Adresse ist schon vergeben.";
  if (isUnknownRight(error)) return UNKNOWN_RIGHT_MESSAGE;
  if (error.description) return error.description;
  return `Stalwart lehnt die Änderung ab (${error.type}).`;
};

export const firstError = (result: SetResult): string | undefined => {
  const failed = { ...result.notCreated, ...result.notUpdated, ...result.notDestroyed };
  const error = Object.values(failed)[0];
  return error ? describeSetError(error) : undefined;
};

/** Ob Stalwart etwas davon geschrieben hat: Ein `/set` nimmt jedes Objekt für sich an (RFC 8620 §5.3). */
const wroteSome = ({ created, updated, destroyed }: SetResult): boolean =>
  [created, updated, destroyed].some((done) => done && Object.keys(done).length > 0);

/** Die Antwort auf eine Änderung als Wert: der erste Grund von Stalwart, wenn es ablehnt. */
export const resultOf = (result: SetResult): Result<null> => {
  const error = firstError(result);
  if (!error) return { ok: true, value: null };
  return wroteSome(result) ? { ok: false, error, partly: true } : { ok: false, error };
};

/** Ein Schritt nach einem schon geschriebenen: Scheitert er, ist die Änderung zum Teil da. */
export const afterWrite = async (step: Promise<Result<null>>): Promise<Result<null>> => {
  const result = await step.catch((error: Error) => ({ ok: false as const, error: error.message }));
  return result.ok ? result : { ...result, partly: true };
};

/** One JMAP request with the server's key; a method-level error throws with Stalwart's words and `type`. */
export const createRequest = (stalwartUrl: string, key: string) => {
  const authorization = authorizationFor(key);
  return async (methodCalls: Invocation[], using = USING): Promise<Invocation[]> => {
    const response = await fetch(`${stalwartUrl}/jmap/`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization },
      body: JSON.stringify({ using, methodCalls }),
    });
    if (!response.ok) throw new Error(`Stalwart-Verwaltung: ${response.status}`);
    const { methodResponses } = (await response.json()) as { methodResponses: Invocation[] };
    for (const [name, args] of methodResponses) {
      if (name === "error")
        throw Object.assign(new Error(String(args.description ?? args.type)), { type: args.type });
    }
    return methodResponses;
  };
};

export type StalwartRequest = ReturnType<typeof createRequest>;

/** Ein Aufruf je Konto, in so vielen Anfragen nacheinander, wie Stalwart dafür braucht. */
export const requestInPieces = (
  request: StalwartRequest,
  calls: Invocation[],
  using: string[],
): Promise<Invocation[]> =>
  foldInTurn(chunk(calls, DEFAULT_CALLS_PER_REQUEST), [] as Invocation[], async (done, piece) => [
    ...done,
    ...(await request(piece, using)),
  ]);

/** Uploads a blob into an account (RFC 8620 §6.1); its blobId. */
export const createUpload = (stalwartUrl: string, key: string) => {
  const authorization = authorizationFor(key);
  return async (accountId: string, data: string | Uint8Array, type: string): Promise<string> => {
    const response = await fetch(`${stalwartUrl}/jmap/upload/${encodeURIComponent(accountId)}/`, {
      method: "POST",
      headers: { "content-type": type, authorization },
      body: typeof data === "string" ? data : new Blob([new Uint8Array(data)]),
    });
    // Der Status bleibt am Fehler: 429 heißt Upload-Grenze (migration/importer.ts).
    if (!response.ok)
      throw Object.assign(new Error(`Stalwart-Upload: ${response.status}`), {
        status: response.status,
      });
    return ((await response.json()) as { blobId: string }).blobId;
  };
};

export type StalwartUpload = ReturnType<typeof createUpload>;

/** Downloads a blob of an account as text (RFC 8620 §6.2), e.g. a Sieve script. */
export const createDownload = (stalwartUrl: string, key: string) => {
  const authorization = authorizationFor(key);
  return async (accountId: string, blobId: string): Promise<string> => {
    const response = await fetch(
      `${stalwartUrl}/jmap/download/${encodeURIComponent(accountId)}/${encodeURIComponent(blobId)}/blob`,
      { headers: { authorization } },
    );
    if (!response.ok) throw new Error(`Stalwart-Download: ${response.status}`);
    return response.text();
  };
};

export type StalwartDownload = ReturnType<typeof createDownload>;

export const createManagement = (request: StalwartRequest) => {
  const call = async <T>(method: string, args: Record<string, unknown>): Promise<T> =>
    (await request([[method, args, "0"]]))[0]![1] as T;

  /** Alle Konten oder nur die genannten. */
  const listAccounts = async (ids?: string[]): Promise<StalwartAccount[]> =>
    ids
      ? (await call<{ list: StalwartAccount[] }>("x:Account/get", { ids })).list
      : everyAccount<StalwartAccount>(request);

  const listDomains = async (): Promise<Domain[]> =>
    (await call<{ list: Domain[] }>("x:Domain/get", { ids: null, properties: ["name"] })).list;

  /** The default user roles and the company role, which is created on first use. */
  const loadRoles = async (): Promise<Roles> => {
    const [auth, roles] = await request([
      ["x:Authentication/get", { ids: ["singleton"], properties: ["defaultUserRoleIds"] }, "a"],
      ["x:Role/get", { ids: null, properties: ["description"] }, "r"],
    ]);
    const userRoleIds = Object.keys(
      (auth![1].list as { defaultUserRoleIds: Record<string, true> }[])[0]?.defaultUserRoleIds ??
        {},
    );
    const existing = (roles![1].list as { id: string; description: string }[]).find(
      (role) => role.description === COMPANY_ROLE,
    );
    if (existing) return { userRoleIds, companyRoleId: existing.id };
    const created = await call<SetResult>("x:Role/set", {
      create: { r: { description: COMPANY_ROLE } },
    });
    const id = created.created?.r?.id;
    if (!id) throw new Error(firstError(created) ?? "Rolle nicht angelegt");
    return { userRoleIds, companyRoleId: id };
  };

  /** Whether another directory (LDAP, SQL) checks the passwords instead of Stalwart. */
  const externalDirectory = async (): Promise<boolean> => {
    const { list } = await call<{ list: { directoryId?: string | null }[] }>(
      "x:Authentication/get",
      { ids: ["singleton"], properties: ["directoryId"] },
    );
    return Boolean(list[0]?.directoryId);
  };

  /**
   * Die Domains, deren Passwörter ein Verzeichnis prüft (Firmenkonto, LDAP, SQL). Wirft, wenn es nicht
   * zu erfahren ist: Diese Konten darf second-step-duty/expiry.ts nicht anfassen.
   */
  const directoryDomains = async (): Promise<Set<string>> => {
    const { list } = await call<{ list: { id: string; directoryId?: string | null }[] }>(
      "x:Domain/get",
      { ids: null, properties: ["directoryId"] },
    );
    return new Set(list.flatMap(({ id, directoryId }) => (directoryId ? [id] : [])));
  };

  /** Creates one account; the new id or Stalwart's reason. */
  const createAccount = async (account: Record<string, unknown>): Promise<Result<string>> => {
    const result = await call<SetResult>("x:Account/set", { create: { a: account } });
    const id = result.created?.a?.id;
    return id ? { ok: true, value: id } : { ok: false, error: firstError(result) ?? "Fehler" };
  };

  /** Applies patches to several accounts in one call; all or Stalwart's first reason. */
  const updateAccounts = async (
    patches: Record<string, Record<string, unknown>>,
  ): Promise<Result<null>> => {
    if (!Object.keys(patches).length) return { ok: true, value: null };
    return resultOf(await call<SetResult>("x:Account/set", { update: patches }));
  };

  /**
   * Deletes one account. Without an Enterprise retention (deleted-accounts.ts) Stalwart removes
   * it and its data for good right after (schedule_account_destruction, principal.rs).
   */
  const destroyAccount = async (id: string): Promise<Result<null>> =>
    resultOf(await call<SetResult>("x:Account/set", { destroy: [id] }));

  /**
   * What waits for the search index (search-index.ts); null when the key may not read it
   * (`sysIndexQueueStatusGet`, docs/installation-company-admin.md) or Stalwart is older than 1.0.
   */
  const indexQueue = async (): Promise<IndexQueueEntry[] | null> =>
    call<{ list: IndexQueueEntry[] }>("x:IndexQueueStatus/get", { ids: null })
      .then((result) => result.list ?? [])
      .catch(() => null);

  return {
    listAccounts,
    listDomains,
    loadRoles,
    externalDirectory,
    directoryDomains,
    createAccount,
    updateAccounts,
    destroyAccount,
    indexQueue,
  };
};

export type Management = ReturnType<typeof createManagement>;
