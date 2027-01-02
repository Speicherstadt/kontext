/**
 * The service worker from the app's side: registered once, asked for a new version now and then
 * (watch-for-updates.ts); a new version is offered as "Neu laden", never swapped in by itself.
 * Also says when the device is offline, and opens what a clicked notification is about.
 */

import { useRegisterSW } from "virtual:pwa-register/react";
import { useNavigate } from "@tanstack/react-router";
import { RefreshCw, WifiOff } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { flushDrafts } from "@/lib/draft-flush";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";
import { activateUpdate, browserUpdateDeps } from "./activate-update";
import { watchForUpdates } from "./watch-for-updates";
import { watchForWaiting } from "./watch-for-waiting";

/** „Neu laden“ in einem anderen Tab lädt auch diesen neu: Seine offenen Mails werden vorher gespeichert. */
const reloadWithDrafts = () => void flushDrafts().finally(() => window.location.reload());

const subscribeOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

export const useOnline = (): boolean =>
  useSyncExternalStore(subscribeOnline, () => navigator.onLine);

/** The worker asks the app to open a page (a clicked notification). */
const useWorkerNavigation = () => {
  const navigate = useNavigate();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "navigate" && typeof event.data.url === "string") {
        void navigate({ href: event.data.url });
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);
};

const Banner = ({ children }: { children: React.ReactNode }) => (
  <div
    role="status"
    className="enter-notice pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-border bg-bg px-4 py-3 text-[14px] shadow-lg"
  >
    {children}
  </div>
);

/** `inApp`: die Seite trägt den Rahmen der App, also auch deren Hinweis ohne Netz. */
export const PwaStatus = ({ inApp = true }: { inApp?: boolean }) => {
  const online = useOnline();
  const reading = readingOffline.use();
  // In der App steht es dann oben, mit dem Stand (features/offline/offline-bar.tsx).
  const offline = reading ? !inApp : !online;
  useWorkerNavigation();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
  } = useRegisterSW({
    // Only the built app has a worker (devOptions off in vite.config.ts), so dev reloads stay plain.
    immediate: true,
    onRegisteredSW: (_url, registered) => setRegistration(registered),
    // Das Neuladen übernimmt watchForWaiting, auch für Versionen, die vite-plugin-pwa nicht bemerkt.
    // Ohne eigene Funktion lüde es hier selbst, ohne zu speichern
    // (vite-plugin-pwa 2.0.0 src/client/build/register.ts, showSkipWaitingPrompt).
    onNeedReload: () => undefined,
  });
  useEffect(() => (registration ? watchForUpdates(registration) : undefined), [registration]);
  useEffect(
    () =>
      registration
        ? watchForWaiting(registration, navigator.serviceWorker, {
            onWaiting: () => setNeedRefresh(true),
            onTakenOver: reloadWithDrafts,
          })
        : undefined,
    [registration, setNeedRefresh],
  );

  if (!offline && !needRefresh) return null;
  return (
    <div className="over-screens-status pointer-events-none fixed inset-x-3 bottom-[calc(5rem+var(--keyboard-height,0px))] z-50 flex flex-col items-center gap-2 md:bottom-[calc(1rem+var(--keyboard-height,0px))]">
      {offline ? (
        <Banner>
          <WifiOff size={16} className="shrink-0 text-muted" />
          <span className="flex-1">{m.pwa_offline()}</span>
        </Banner>
      ) : null}
      {needRefresh ? (
        <Banner>
          <RefreshCw size={16} className="shrink-0 text-accent" />
          <span className="flex-1">{m.pwa_update()}</span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void activateUpdate(browserUpdateDeps())}
          >
            {m.pwa_reload()}
          </Button>
        </Banner>
      ) : null}
    </div>
  );
};
