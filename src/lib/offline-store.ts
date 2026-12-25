/**
 * Der Speicher der Kopie für die Zeit ohne Netz (offline-copy.ts) in IndexedDB: das Verzeichnis und
 * daneben die Inhalte. Jede Änderung prüft und schreibt in einer Transaktion: Hat inzwischen ein
 * anderes Fenster geleert, sieht der Schreibende das leere Verzeichnis und lässt es dabei. Schreibende
 * Transaktionen auf denselben Speicher laufen nacheinander (Indexed Database API 3.0, 2.7.2
 * „Transaction scheduling“).
 */
import type { CopyIndex, SavePlan } from "./offline-copy";

export const OFFLINE_DB = "kontext-offline";
const INDEX = "index";
const VALUES = "values";
const ENTRY = "copy";

/** Was mit dem Stand geschehen soll: neu schreiben, leeren oder so lassen. */
export type Step = SavePlan | "clear" | "keep";

export type OfflineStore = {
  read: () => Promise<{ index: CopyIndex; values: Map<string, string> } | null>;
  /** `decide` läuft in der Transaktion, also ohne zu warten. */
  update: (decide: (index: CopyIndex | null) => Step) => Promise<void>;
};

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb"));
  });

const open = (factory: IDBFactory): Promise<IDBDatabase> => {
  const request = factory.open(OFFLINE_DB, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore(INDEX);
    request.result.createObjectStore(VALUES);
  };
  return done(request);
};

/** Führt den Schritt aus, solange die Transaktion läuft. */
const apply = (tx: IDBTransaction, step: Step) => {
  if (step === "keep") return;
  const index = tx.objectStore(INDEX);
  const values = tx.objectStore(VALUES);
  if (step === "clear") {
    index.clear();
    values.clear();
    return;
  }
  if (step.drop === "all") values.clear();
  else for (const id of step.drop) values.delete(id);
  for (const [id, value] of step.put) values.put(value, id);
  index.put(step.index, ENTRY);
};

export const indexedDbOfflineStore = (factory: () => IDBFactory | undefined): OfflineStore => {
  const begin = async (mode: IDBTransactionMode) => {
    const indexedDb = factory();
    if (!indexedDb) throw new Error("no indexeddb");
    const connection = await open(indexedDb);
    const tx = connection.transaction([INDEX, VALUES], mode);
    // Wartet auf die Transaktion; so hält kein Fenster die Datenbank offen.
    connection.close();
    return tx;
  };
  return {
    read: async () => {
      const tx = await begin("readonly");
      const values = tx.objectStore(VALUES);
      const [index, keys, texts] = await Promise.all([
        done(tx.objectStore(INDEX).get(ENTRY)) as Promise<CopyIndex | undefined>,
        done(values.getAllKeys()),
        done(values.getAll()) as Promise<string[]>,
      ]);
      if (!index) return null;
      return { index, values: new Map(keys.map((key, at) => [String(key), texts[at]!])) };
    },
    update: async (decide) => {
      const tx = await begin("readwrite");
      const request = tx.objectStore(INDEX).get(ENTRY) as IDBRequest<CopyIndex | undefined>;
      return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("indexeddb"));
        request.onsuccess = () => {
          try {
            apply(tx, decide(request.result ?? null));
          } catch (error) {
            reject(error);
            tx.abort();
          }
        };
      });
    },
  };
};
