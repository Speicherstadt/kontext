/**
 * Wann die offene App nach einer neuen Version sucht: in festem Abstand, wenn jemand zu ihr
 * zurückkommt und wenn die Live-Verbindung nach einem Abbruch wieder steht (der Server hat dann
 * vielleicht für ein Update neu gestartet). Eine Suche ruft nur die Datei des Service Workers ab.
 */
import { createListeners } from "@/lib/store";

const MINUTE = 60 * 1000;
const INTERVAL_MS = 10 * MINUTE;
/** Anlässe kurz hintereinander führen zu einer Suche. */
const MIN_GAP_MS = MINUTE;

const reconnects = createListeners();

/** Die Live-Verbindung steht nach einem Abbruch wieder (features/live/use-live.ts). */
export const liveReconnected = reconnects.notify;

/** Gibt das Aufräumen zurück. */
export const watchForUpdates = (registration: Pick<ServiceWorkerRegistration, "update">) => {
  // let: lebt über die Anlässe hinweg; wann zuletzt gesucht wurde.
  let checkedAt = Number.NEGATIVE_INFINITY;
  // let: lebt über die Anlässe hinweg; die nachzuholende Suche, die jede andere Suche ersetzt.
  let owed: ReturnType<typeof setTimeout> | undefined;

  const gapLeft = () => {
    const passed = Date.now() - checkedAt;
    // Unter null: Die Uhr wurde zurückgestellt; die Sperre hielte sonst, bis sie wieder aufholt.
    return passed < 0 ? 0 : Math.max(0, MIN_GAP_MS - passed);
  };
  const search = () => {
    if (!navigator.onLine) return;
    clearTimeout(owed);
    checkedAt = Date.now();
    void registration.update().catch(() => undefined);
  };
  const check = () => {
    if (gapLeft() === 0) search();
  };
  // Nachgeholt statt verworfen: Die letzte Suche kann vor dem Neustart des Servers gelegen haben.
  const checkAfterReconnect = () => {
    clearTimeout(owed);
    owed = setTimeout(search, gapLeft());
  };
  const checkWhenVisible = () => {
    if (document.visibilityState === "visible") check();
  };

  const interval = setInterval(check, INTERVAL_MS);
  // Ein Fenster neben anderen bleibt sichtbar: Die Rückkehr zu ihm meldet nur `focus`.
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", checkWhenVisible);
  const unsubscribe = reconnects.subscribe(checkAfterReconnect);
  return () => {
    clearInterval(interval);
    clearTimeout(owed);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", checkWhenVisible);
    unsubscribe();
  };
};
