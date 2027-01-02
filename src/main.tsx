// First: the language choice must be known before any module formats a date.
import "@/lib/locale";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createHashHistory,
  createRouter,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { showKeptIdentity } from "@/app-identity/shown";
import { forgetAccountData } from "@/auth/account-data";
import { AuthProvider, askSession, catchUpSignOut, createAppClient } from "@/auth/auth";
import { deviceCopy } from "@/auth/device-copy";
import { markSignedOut, onTabsNews, openSignOut, takeSignedOut, tellTabs } from "@/auth/signed-out";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { dropDeletions, flushDeletions } from "@/features/calendar/pending-delete";
import { signOutFrame } from "@/features/documents/frame-store";
import { forgetKept, lockKept } from "@/features/pgp/kept-unlocked";
import { goToSetup } from "@/features/second-step/go-to-setup";
import type { JmapClient, Session } from "@/jmap/client";
import { flushDrafts } from "@/lib/draft-flush";
import { hideAndLeave } from "@/lib/hide-and-leave";
import { offlineRefusal, readingOffline } from "@/lib/reading-offline";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { withinLimit } from "@/lib/within-limit";
import { askSessionAtStart, createDevice, startFromDevice } from "@/offline/device";
import { getLocale } from "@/paraglide/runtime";
import { isInstalled } from "@/pwa/install";
import { PageError } from "@/shell/page-error";
import { slideScreens } from "@/shell/screen-motion";
import { opensApp, opensStart, StartScreen } from "@/shell/start-screen";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

/** The route's path; the demo's lives after the "#" (see the router below). */
const routePath = () =>
  import.meta.env.MODE === "demo" ? window.location.hash.slice(1) || "/" : window.location.pathname;

// index.html says German; screen readers and hyphenation follow the language in use.
document.documentElement.lang = getLocale();
showKeptIdentity();

// The app's shape at once, not a blank while the session is checked (start-screen.tsx); the
// sign-in and the public pages keep the plain background.
const root = createRoot(document.getElementById("root")!);
if (opensApp(routePath())) root.render(<StartScreen tiles={opensStart(routePath())} />);

// The demo answers /jmap and /api in the page (src/demo); before the first request. Written out,
// not as a shared constant: Vite replaces it, so other builds leave the demo out entirely.
if (import.meta.env.MODE === "demo") await import("@/demo/install");

/** Nur die installierte App behält etwas für die Zeit ohne Netz (src/offline), kein Browser-Tab. */
const keepsCopy = import.meta.env.MODE !== "demo" && isInstalled();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Ohne Netz bleibt stehen, was vom Gerät kommt, statt daran zu scheitern, es neu zu laden.
      staleTime: () => (readingOffline.get() ? Number.POSITIVE_INFINITY : 30_000),
      refetchOnMount: () => !readingOffline.get(),
      retry: (failures) => !readingOffline.get() && failures < 1,
      refetchOnWindowFocus: false,
      // Sonst wartet eine Abfrage ohne Netz still, und die Ansicht lädt endlos.
      ...(keepsCopy ? { networkMode: "always" as const } : {}),
    },
    ...(keepsCopy ? { mutations: { networkMode: "always" as const } } : {}),
  },
  // Vor jedem anderen Schritt der Änderung: So zeigt auch keine Ansicht sie schon als geschehen.
  mutationCache: new MutationCache({
    onMutate: () => {
      if (readingOffline.get()) throw offlineRefusal();
    },
  }),
});

/**
 * Ende der Anmeldung: Die Seite lädt neu, damit nichts vom Konto im Arbeitsspeicher bleibt, auch
 * nicht, was erst jetzt fertig wird. Vorher weg mit dem Inhalt: Ein Dokument im Rahmen könnte sonst
 * nachfragen und das Neuladen aufhalten. Ohne Sitzung führt der Router zur Anmeldung.
 */
const leaveApp = () => {
  dropDeletions();
  root.unmount();
  window.location.reload();
};

/** So lange darf der Speicher des Browsers das Ende der Sitzung aufhalten. */
const FORGET_LIMIT_MS = 5_000;

const leaveSignedOut = () => {
  markSignedOut();
  // Erst abräumen: Danach schreibt keine Ansicht mehr etwas zurück.
  root.unmount();
  void withinLimit(forgetAccountData, FORGET_LIMIT_MS).then(leaveApp);
};

/**
 * Die Sitzung endete auf dem Server (anderswo abgemeldet, abgelaufen): zurück zur Anmeldung. Ein
 * „bis zur Abmeldung“ entsperrt gelassener Schlüssel geht mit (kept-unlocked.ts).
 */
const onUnauthorized = () => {
  const forgotten = withinLimit(deviceCopy.forget, FORGET_LIMIT_MS);
  if (routePath().startsWith("/login")) return;
  tellTabs("session-ended");
  void Promise.all([forgotten, withinLimit(forgetKept, FORGET_LIMIT_MS)]).then(leaveApp);
};

/** Erst Schreibzeug in seinem Frame, solange es noch da ist; dann der behaltene Schlüssel. */
const beforeSignOut = async () => {
  // Schon jetzt, falls jemand den Tab gleich schließt; was bis zum Ende der Sitzung noch dazukommt,
  // räumt leaveSignedOut ab. Die Demo behält ihre Daten (onAuthChange).
  if (import.meta.env.MODE !== "demo") void withinLimit(forgetAccountData, FORGET_LIMIT_MS);
  // Wartendes Löschen von Terminen, solange die Sitzung noch gilt. Nebenher: Hängt es, dürfen
  // Dokumente und Schlüssel trotzdem drankommen.
  const deletions = flushDeletions();
  // Ebenso die Mail, an der gerade jemand schreibt.
  const drafts = flushDrafts();
  await signOutFrame().catch(() => undefined);
  await lockKept();
  await Promise.all([deletions, drafts]);
};

/** Ab dem Stichtag lässt der Server eine Sitzung ohne zweite Stufe nur noch zum Einrichten. */
const onSecondStepRequired = () => {
  // Was sie nicht mehr laden darf, soll auch ohne Netz niemand mehr lesen.
  void withinLimit(deviceCopy.forget, FORGET_LIMIT_MS).then(() => {
    if (!routePath().startsWith("/second-step")) goToSetup();
  });
};
const device = keepsCopy
  ? createDevice(queryClient, { onSignedOut: onUnauthorized, onOtherSession: leaveApp })
  : null;
const makeClient = (session?: Session) =>
  createAppClient(onUnauthorized, onSecondStepRequired, {
    session,
    ...(device ? { fetch: device.fetch } : {}),
  });

// Nach dem Abmelden gilt die Anmeldung als beendet, auch wenn der Server nicht zu erreichen war;
// der nächste Start holt es zuerst nach und zeigt die Anmeldung, bis es gelingt.
const firstAnswer =
  takeSignedOut() || !(await catchUpSignOut())
    ? null
    : await (device ? askSessionAtStart() : askSession());
// Fehlt nur die Antwort, liest die installierte App vom Gerät.
const kept =
  device && firstAnswer === "unknown" && openSignOut() === null
    ? await startFromDevice(queryClient)
    : null;
// Liegt dort nichts, zählt doch der Server, auch wenn er langsam ist.
const session =
  device && firstAnswer === "unknown" && kept === null && openSignOut() === null
    ? await askSession()
    : firstAnswer;
// Inzwischen kann ein anderer Tab abgemeldet haben; seine Nachricht kam hier noch nicht an.
const signedIn = (session === "signed-in" || kept !== null) && openSignOut() === null;
// Eine Kopie, die niemandem mehr gehört, geht spätestens jetzt, auch bei einem Start im Browser-Tab.
void deviceCopy.tidy();
// Die Sitzung war schon beim Start weg (abgelaufen, anderswo abgemeldet, Cookies gelöscht): Auch
// dann endet „bis zur Abmeldung“, sonst öffnete die nächste Anmeldung den Schlüssel ohne Passphrase.
if (!signedIn) void forgetKept();
// Und die anderen Tabs enden mit. Nicht nach dem Abmelden hier, das wissen sie schon, und nicht,
// wenn der Server nur gerade nicht antwortet.
if (session === "signed-out") tellTabs("session-ended");

const routerContext: { client: JmapClient | null; queryClient: QueryClient } = {
  client: signedIn ? makeClient(kept ?? undefined) : null,
  queryClient,
};
if (routerContext.client) void device?.begin(routerContext.client);

/**
 * Öffentliche Seiten (Anmeldung, Einladung, Besprechung) zeigen nichts vom Konto und bleiben, die
 * Demo auch: Ihre Anmeldung gilt nur in ihrem Tab.
 */
const showsAccount = () =>
  import.meta.env.MODE !== "demo" && routerContext.client !== null && opensApp(routePath());

/**
 * Eine öffentliche Seite bleibt stehen. Geht es von ihr in die App, etwa über eine angeklickte
 * Mitteilung, beginnt die Seite neu: Ihr Arbeitsspeicher kennt noch das Konto von vorher.
 */
const restartOnEntry = () => {
  if (import.meta.env.MODE === "demo" || routerContext.client === null) return;
  const stop = router.subscribe("onBeforeLoad", ({ toLocation }) => {
    if (!opensApp(toLocation.pathname)) return;
    stop();
    hideAndLeave(leaveApp);
  });
};

/**
 * Abgemeldet hat ein anderer Tab, und der räumt auch auf. Hier käme es womöglich zu spät: Einen Tab
 * im Hintergrund hält der Browser mittendrin an, und wenn er weitermacht, gehören die Einträge und
 * die Mitteilungen vielleicht schon einer neuen Anmeldung.
 */
const leaveWithOtherTab = () => {
  markSignedOut();
  leaveApp();
};

// Alle Tabs teilen die Sitzung: Endet sie in einem, enden die anderen mit.
onTabsNews((news) => {
  if (showsAccount()) hideAndLeave(news === "signed-out" ? leaveWithOtherTab : leaveApp);
  else restartOnEntry();
});

// „Zurück“ holt eine Seite, die der Browser aufgehoben hat, samt Arbeitsspeicher wieder. Solange sie
// weg war, erreichte sie keine Nachricht der anderen Tabs: Sie beginnt neu und fragt den Server.
window.addEventListener("pageshow", ({ persisted }) => {
  if (!persisted) return;
  if (showsAccount()) hideAndLeave(leaveApp);
  else restartOnEntry();
});

// Die leere Seite nimmt auch keine Tasten an: Die Kürzel hören am Dokument zu, auch wenn nichts zu
// sehen ist. Tasten des Browsers wie das Neuladen gehen weiter.
window.addEventListener(
  "keydown",
  (event) => {
    if (document.body.hidden) event.stopImmediatePropagation();
  },
  { capture: true },
);

const router = createRouter({
  routeTree,
  context: routerContext,
  defaultPreload: "intent",
  defaultErrorComponent: PageError,
  // Ids in the URL stay text, also when they look like numbers (src/lib/search-params.ts).
  parseSearch,
  stringifySearch,
  // The demo is static files under a path of GitHub Pages: the route lives after the "#".
  ...(import.meta.env.MODE === "demo" ? { history: createHashHistory() } : {}),
});

slideScreens(router);

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

/**
 * Bis der Router die erste Seite geladen hat, zeigt er nichts: Zwischen dem Ladebild von oben und der
 * Seite blitzte sonst eine leere auf.
 */
const UntilFirstPage = () => {
  const waits = useRouterState({ router, select: ({ matches }) => matches.length === 0 });
  return waits && opensApp(routePath()) ? <StartScreen tiles={opensStart(routePath())} /> : null;
};

const App = () => {
  const onAuthChange = useCallback((client: JmapClient | null) => {
    // In der Demo leben die Daten in der Seite: Wer die Person wechselt, soll sie wiederfinden.
    if (!client && import.meta.env.MODE !== "demo") {
      tellTabs("signed-out");
      leaveSignedOut();
      return;
    }
    routerContext.client = client;
    // Der Server hat gerade geantwortet; was vom Gerät kam, gehörte zur Sitzung davor.
    readingOffline.set(false);
    queryClient.clear();
    if (client) void device?.begin(client);
    void router.invalidate();
  }, []);
  return (
    <AuthProvider
      initialClient={routerContext.client}
      makeClient={() => makeClient()}
      onChange={onAuthChange}
      beforeSignOut={beforeSignOut}
    >
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <TooltipProvider>
            <ConfirmProvider>
              <UntilFirstPage />
              <RouterProvider router={router} />
            </ConfirmProvider>
          </TooltipProvider>
        </ToastProvider>
      </QueryClientProvider>
    </AuthProvider>
  );
};

root.render(
  <StrictMode>
    <App />
  </StrictMode>,
);
