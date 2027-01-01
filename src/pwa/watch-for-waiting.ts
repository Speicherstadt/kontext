/**
 * Meldet jede neue Version, die installiert ist und wartet, auch nach einem gescheiterten Install.
 *
 * workbox-window hört nach dem ersten Update, das es für fremd hält (jedes ab 60 s nach dem
 * Registrieren, sonst das zweite), nicht mehr auf `updatefound`. Scheitert gerade dessen Install,
 * etwa an einer 502 beim Neustart des Servers, meldet es keine spätere Version mehr
 * (workbox-window 7.4 Workbox.ts, `_onUpdateFound`).
 */
type Callbacks = {
  onWaiting: () => void;
  /** Eine neue Version hat diesen Tab übernommen, etwa nach „Neu laden“ in einem anderen. */
  onTakenOver: () => void;
};

/**
 * Jeder Worker wartet nach dem Install kurz, auch einer, den nichts aufhält (der erste, oder nach
 * Strg+Umschalt+R im einzigen Tab). Gemeldet wird nur, wer danach noch wartet, wie in workbox-window
 * (Workbox.ts, `WAITING_TIMEOUT_DURATION`).
 */
export const SETTLE_MS = 200;

/** Gibt das Aufräumen zurück. */
export const watchForWaiting = (
  registration: ServiceWorkerRegistration,
  container: ServiceWorkerContainer,
  { onWaiting, onTakenOver }: Callbacks,
) => {
  const cleanup = new AbortController();
  const { signal } = cleanup;
  const report = () => {
    if (signal.aborted || !registration.waiting || !registration.active) return;
    onWaiting();
  };
  // Einen Tab mit Controller übernimmt sie erst nach „Neu laden“. Einen ohne (nach
  // Strg+Umschalt+R) auch, wenn der letzte andere Tab zugeht: Er lüde ohne Klick neu.
  // Ohne Wartezeit: In einem verborgenen Tab laufen Zeitgeber später oder gar nicht.
  const observeTakeover = () => {
    if (container.controller) {
      container.addEventListener("controllerchange", onTakenOver, { once: true, signal });
    }
  };
  const observeInstall = () => {
    observeTakeover();
    registration.installing?.addEventListener(
      "statechange",
      () => void setTimeout(report, SETTLE_MS),
      { signal },
    );
  };
  registration.addEventListener("updatefound", observeInstall, { signal });
  observeInstall();
  report();
  return () => cleanup.abort();
};
