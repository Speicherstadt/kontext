/**
 * Hält die Kopie auf dem Gerät aktuell (#421): Jede Antwort des Servers, die lib/offline-copy.ts
 * erlaubt, wird gesammelt geschrieben. Und bringt sie zurück in den Cache der Abfragen, wenn das Netz
 * fehlt.
 */
import type { Query, QueryClient } from "@tanstack/react-query";
import type { DeviceCopy, Kept } from "@/auth/device-copy";
import { changeOf, fromCopy } from "@/lib/offline-copy";
import { readingOffline } from "@/lib/reading-offline";

/** So lange sammelt es; beim Start antworten viele Abfragen kurz nacheinander. */
const COLLECT_MS = 1_000;

/** Gibt das Ende zurück. */
export const keepOnDevice = (
  queryClient: QueryClient,
  session: string,
  copy: Pick<DeviceCopy, "save">,
): (() => void) => {
  const waiting = new Map<string, Query>();
  // let: lebt über alle Antworten; der geplante nächste Schreibvorgang.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    const changes = [...waiting.values()].flatMap(({ queryKey, state }) => {
      const change = changeOf(queryKey, state.data, state.dataUpdatedAt);
      return change ? [change] : [];
    });
    waiting.clear();
    if (changes.length) void copy.save(session, changes);
  };
  const onHidden = () => {
    if (document.visibilityState === "hidden") write();
  };
  const collect = (query: Query) => {
    // Was vom Gerät kommt, liegt dort schon.
    if (readingOffline.get()) return;
    waiting.set(query.queryHash, query);
    timer ??= setTimeout(write, COLLECT_MS);
  };
  const cache = queryClient.getQueryCache();
  // Der Speicher braucht einen Moment; was in dem schon ankam, kommt vielleicht nicht noch einmal.
  for (const query of cache.getAll()) if (query.state.status === "success") collect(query);
  const unsubscribe = cache.subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success") collect(event.query);
  });
  window.addEventListener("pagehide", write);
  document.addEventListener("visibilitychange", onHidden);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("pagehide", write);
    document.removeEventListener("visibilitychange", onHidden);
  };
};

/**
 * Legt die Kopie unter die geladenen Daten: Was die Seite schon hat, ist neuer. Es bleibt, bis die
 * Seite neu lädt, auch wenn es gerade keine Ansicht zeigt; ohne Netz käme es nicht wieder.
 */
export const showKept = (queryClient: QueryClient, entries: Kept[]): void => {
  for (const { key, data, at } of entries) {
    if (queryClient.getQueryData(key) !== undefined) continue;
    queryClient
      .getQueryCache()
      .build(queryClient, { queryKey: key, gcTime: Number.POSITIVE_INFINITY })
      .setData(fromCopy(key, data), { updatedAt: at, manual: true });
  }
};
