/**
 * Der Speicher für den behaltenen Schlüssel (kept-key.ts) in IndexedDB: eine Datenbank mit einem
 * Eintrag. Alle Tabs des Browsers teilen ihn. Ohne IndexedDB (oder wenn der Browser sie verweigert)
 * kommt jede Funktion mit einem Fehler zurück; kept-key.ts bleibt dann beim Neuladen.
 */
import type { KeptRecord, KeptStore } from "./kept-key";

export const KEPT_DB = "kontext-kept-key";
const STORE = "keys";
const ENTRY = "pgp";

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb"));
  });

const open = (factory: IDBFactory): Promise<IDBDatabase> => {
  const request = factory.open(KEPT_DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return done(request);
};

/**
 * Jeder Aufruf öffnet eine eigene Verbindung und schließt sie, sobald seine Transaktion fertig ist
 * (close() wartet auf sie). Die Reihenfolge der Aufrufe bleibt trotzdem: Öffnen-Anfragen derselben
 * Datenbank laufen nacheinander durch die „connection queue“ (Indexed Database API 3.0, 5.1
 * „Opening a database connection“), jede Transaktion entsteht gleich nach ihrem „success“, und
 * schreibende Transaktionen auf denselben Speicher laufen in der Reihenfolge, in der sie angelegt
 * wurden (2.7.2 „Transaction scheduling“). Löschen nach Schreiben bleibt also Löschen.
 */
export const indexedDbKeptStore = (factory: () => IDBFactory | undefined): KeptStore => {
  const db = (): Promise<IDBDatabase> => {
    const indexedDb = factory();
    return indexedDb ? open(indexedDb) : Promise.reject(new Error("no indexeddb"));
  };
  const transaction = async (mode: IDBTransactionMode) => {
    const connection = await db();
    const tx = connection.transaction(STORE, mode);
    connection.close();
    return tx;
  };
  // Erst nach „complete“ ist es auf der Platte: vor dem Wechsel zur Anmeldung zählt das.
  const change = async (act: (store: IDBObjectStore) => void): Promise<void> => {
    const tx = await transaction("readwrite");
    act(tx.objectStore(STORE));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("indexeddb"));
    });
  };
  return {
    read: async () =>
      done((await transaction("readonly")).objectStore(STORE).get(ENTRY)) as Promise<
        KeptRecord | undefined
      >,
    write: (record) => change((store) => store.put(record, ENTRY)),
    remove: () => change((store) => store.delete(ENTRY)),
  };
};

/** Ob der Browser die längeren Stufen überhaupt kann; sonst zeigt die Einstellung sie nicht. */
export const canKeepKeys = (): boolean =>
  typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && Boolean(crypto.subtle);
