/**
 * „Jetzt abrufen“ in der Mail-Liste (#569): welche weiteren Postfächer der Knopf abruft, wo er steht
 * und welchen Abruf sein Tooltip nennt. Die Liste selbst kommt aus `useExternalAccounts`.
 */
import type { ExternalAccount } from "@/external-accounts/api";

type Fetchable = Pick<ExternalAccount, "status" | "target" | "folderId" | "lastRunAt">;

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
