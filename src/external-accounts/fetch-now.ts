/**
 * „Jetzt abrufen“ in der Mail-Liste (#569): welche weiteren Postfächer der Knopf abruft, wo er steht
 * und welchen Abruf sein Tooltip nennt. Die Liste selbst kommt aus `useExternalAccounts`.
 */
import type { ExternalAccount } from "@/external-accounts/api";

type Fetchable = Pick<
  ExternalAccount,
  "email" | "status" | "target" | "folderId" | "lastRunAt" | "lastError"
>;

/**
 * Was sich abrufen lässt: alles außer einer fehlgeschlagenen Anmeldung, die der Server ablehnt. Ein
 * Konto, das gerade abruft, zählt mit; der Server stellt es nicht doppelt in die Schlange.
 */
export const fetchable = <T extends Fetchable>(accounts: T[]): T[] =>
  accounts.filter((account) => account.status !== "login-failed");

/**
 * Ob der Knopf steht: im Posteingang (ohne `folderId`), sobald etwas abrufbar ist; in einem Ordner nur,
 * wenn ein abrufbares Konto dorthin abholt. Abgerufen werden immer alle.
 */
export const showsFetchNow = (accounts: Fetchable[], folderId?: string) =>
  fetchable(accounts).some(
    (account) =>
      folderId === undefined || (account.target === "folder" && account.folderId === folderId),
  );

/** Der neueste Abruf der abrufbaren Konten (ISO), sonst null. */
export const lastFetch = (accounts: Fetchable[]): string | null =>
  fetchable(accounts).reduce<string | null>(
    (last, { lastRunAt }) => (lastRunAt && (!last || lastRunAt > last) ? lastRunAt : last),
    null,
  );

/**
 * Ein abrufbares Konto, zu dessen letztem Abruf der Server etwas zu sagen hatte (ein Fehler oder
 * Übersprungenes); er setzt `lastError` bei jedem Abruf neu.
 */
export const fetchNote = <T extends Fetchable>(accounts: T[]): T | undefined =>
  fetchable(accounts).find((account) => account.lastError);

/**
 * Ruft alle abrufbaren Konten ab und meldet einen Fehler nur, wenn keins angenommen wurde. Wird ein
 * Konto im Hintergrund `login-failed`, solange die Liste im Browser noch alt ist, lehnt der Server
 * nur dieses ab; die anderen rufen trotzdem ab, und die Liste zeigt danach den neuen Stand.
 */
export const fetchAll = async <T extends Fetchable & { id: string }>(
  accounts: T[],
  fetchOne: (id: string) => Promise<unknown>,
): Promise<void> => {
  const results = await Promise.allSettled(fetchable(accounts).map(({ id }) => fetchOne(id)));
  const reasons = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );
  if (reasons.length > 0 && reasons.length === results.length) throw reasons[0];
};
