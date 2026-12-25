/**
 * Wem die Kopie für die Zeit ohne Netz gehört (lib/offline-copy.ts): genau einer Sitzung, und nur,
 * solange sie gilt. Endet sie, geht die Kopie; erreicht das Leeren den Speicher nicht mehr (Fenster
 * zu, Absturz), ist sie trotzdem nicht mehr zu lesen, und der nächste Start leert nach. Jeder Fehler
 * heißt leeren. Ob der Server gerade antwortet, spielt hier keine Rolle: Ein Ausfall leert nichts.
 */
import {
  type Change,
  COPY_VERSION,
  type CopyIndex,
  isExpired,
  type Meta,
  planSave,
} from "@/lib/offline-copy";
import { indexedDbOfflineStore, type OfflineStore } from "@/lib/offline-store";
import { currentSession, keptText, openSignOut } from "./signed-out";

/** Die Sitzung, die der Server für beendet erklärt hat, während das Leeren noch läuft. */
const ended = keptText("kontext.offline.ended");

/** Die Sitzung, der eine Kopie gehören darf; null nach dem Abmelden. */
const validSession = (): string | null => {
  const session = openSignOut() === null ? currentSession.get() : null;
  return session === ended.get() ? null : session;
};

export type Kept = { key: readonly unknown[]; data: unknown; at: number };

const parseEntry = ({ id, key, at }: Meta, values: Map<string, string>): Kept => {
  const value = values.get(id);
  if (value === undefined) throw new Error(`missing ${id}`);
  return { key, at, data: JSON.parse(value) as unknown };
};

export const createDeviceCopy = (store: OfflineStore, now: () => number = Date.now) => {
  const isOurs = (index: CopyIndex): boolean =>
    index.version === COPY_VERSION && index.session === validSession() && !isExpired(index, now());

  /** Leert alles, wem es auch gehört, etwa nach einem 401. */
  const forget = async (): Promise<void> => {
    ended.set(currentSession.get());
    await store.update(() => "clear").catch(() => undefined);
  };

  const orForget = <T>(step: () => Promise<T>): Promise<T | null> =>
    step().catch(async () => {
      await forget();
      return null;
    });

  /** Leert, was nicht zur gültigen Sitzung gehört: beim Abmelden und bei jedem Start. */
  const tidy = async (): Promise<void> => {
    await orForget(() => store.update((index) => (index && !isOurs(index) ? "clear" : "keep")));
  };

  return {
    forget,
    tidy,
    /**
     * Beginnt eine Kopie für die Sitzung, die der Server gerade bestätigt hat, oder führt ihre
     * fort. Gibt sie zurück; null, wenn der Browser sie sich nicht merken kann.
     */
    claim: async (): Promise<string | null> => {
      const session = currentSession.get();
      // Was das Leeren davor nicht mehr schaffte, kommt nicht zurück.
      const leftover = session === ended.get();
      if (leftover && openSignOut() === null) ended.set(null);
      await orForget(() =>
        store.update((index) => {
          if (validSession() === null) return "clear";
          if (index && isOurs(index) && !leftover) return "keep";
          return {
            index: { version: COPY_VERSION, session: validSession()!, at: now(), entries: [] },
            put: [],
            drop: "all",
          };
        }),
      );
      return validSession();
    },
    /** Schreibt nur, solange die Kopie noch `session` gehört; geleert bleibt geleert. */
    save: async (session: string, changes: Change[]): Promise<void> => {
      await orForget(() =>
        store.update((index) =>
          index?.session === session && isOurs(index) ? planSave(index, changes, now()) : "keep",
        ),
      );
    },
    /** Alles, was zur gültigen Sitzung gehört und nicht zu alt ist; sonst null. */
    read: (): Promise<Kept[] | null> =>
      orForget(async () => {
        const copy = await store.read();
        if (!copy) return null;
        if (!isOurs(copy.index)) {
          // Darauf wartet niemand: Gezeigt wird sie so oder so nicht.
          void tidy();
          return null;
        }
        const { entries } = planSave(copy.index, [], now()).index;
        const has = (kind: Meta["kind"]) => entries.some((entry) => entry.kind === kind);
        // Ohne die beiden Fristen wüsste niemand, ob die Zeit ohne Eingabe um ist oder die Sitzung
        // ohne zweite Stufe schon gesperrt.
        if (!has("session") || !has("idle") || !has("duty")) return null;
        return entries.map((entry) => parseEntry(entry, copy.values));
      }),
  };
};

export type DeviceCopy = ReturnType<typeof createDeviceCopy>;

export const deviceCopy = createDeviceCopy(
  indexedDbOfflineStore(() => (typeof indexedDB === "undefined" ? undefined : indexedDB)),
);
