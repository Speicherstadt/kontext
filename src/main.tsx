// First: the language choice must be known before any module formats a date.
import "@/lib/locale";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createHashHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { forgetAccountData } from "@/auth/account-data";
import { AuthProvider, askSession, catchUpSignOut, createAppClient } from "@/auth/auth";
import { markSignedOut, onTabsNews, openSignOut, takeSignedOut, tellTabs } from "@/auth/signed-out";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { dropDeletions, flushDeletions } from "@/features/calendar/pending-delete";
import { signOutFrame } from "@/features/documents/frame-store";
import { forgetKept, lockKept } from "@/features/pgp/kept-unlocked";
import type { JmapClient } from "@/jmap/client";
import { flushDrafts } from "@/lib/draft-flush";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { withinLimit } from "@/lib/within-limit";
import { getLocale } from "@/paraglide/runtime";
import { PageError } from "@/shell/page-error";
import { opensApp, StartScreen } from "@/shell/start-screen";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

/** The route's path; the demo's lives after the "#" (see the router below). */
const routePath = () =>
  import.meta.env.MODE === "demo" ? window.location.hash.slice(1) || "/" : window.location.pathname;

// index.html says German; screen readers and hyphenation follow the language in use.
document.documentElement.lang = getLocale();

// The app's shape at once, not a blank while the session is checked (start-screen.tsx); the
// sign-in and the public pages keep the plain background.
const root = createRoot(document.getElementById("root")!);
if (opensApp(routePath())) root.render(<StartScreen />);

// The demo answers /jmap and /api in the page (src/demo); before the first request. Written out,
// not as a shared constant: Vite replaces it, so other builds leave the demo out entirely.
if (import.meta.env.MODE === "demo") await import("@/demo/install");

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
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
  if (routePath().startsWith("/login")) return;
  tellTabs("session-ended");
  void withinLimit(forgetKept, FORGET_LIMIT_MS).then(leaveApp);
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
  if (routePath().startsWith("/second-step")) return;
  const { pathname, search } = window.location;
  const redirect = opensApp(pathname) ? pathname + search : "/";
  window.location.assign(`/second-step?${new URLSearchParams({ redirect })}`);
};
const makeClient = () => createAppClient(onUnauthorized, onSecondStepRequired);

// Nach dem Abmelden gilt die Anmeldung als beendet, auch wenn der Server nicht zu erreichen war;
// der nächste Start holt es zuerst nach und zeigt die Anmeldung, bis es gelingt.
const session = takeSignedOut() || !(await catchUpSignOut()) ? null : await askSession();
// Inzwischen kann ein anderer Tab abgemeldet haben; seine Nachricht kam hier noch nicht an.
const signedIn = session === "signed-in" && openSignOut() === null;
// Die Sitzung war schon beim Start weg (abgelaufen, anderswo abgemeldet, Cookies gelöscht): Auch
// dann endet „bis zur Abmeldung“, sonst öffnete die nächste Anmeldung den Schlüssel ohne Passphrase.
if (!signedIn) void forgetKept();
// Und die anderen Tabs enden mit. Nicht nach dem Abmelden hier, das wissen sie schon, und nicht,
// wenn der Server nur gerade nicht antwortet.
if (session === "signed-out") tellTabs("session-ended");

const routerContext: { client: JmapClient | null; queryClient: QueryClient } = {
  client: signedIn ? makeClient() : null,
  queryClient,
};

/**
 * Öffentliche Seiten (Anmeldung, Einladung, Besprechung) zeigen nichts vom Konto und bleiben, die
 * Demo auch: Ihre Anmeldung gilt nur in ihrem Tab.
 */
const showsAccount = () =>
  import.meta.env.MODE !== "demo" && routerContext.client !== null && opensApp(routePath());

/**
 * Zu sehen und zu bedienen ist sofort nichts mehr. Vorher wird aber fertig, was ein offener Entwurf
 * gerade speichert; das Neuladen bräche es ab.
 */
const hideAndLeave = (leave: () => void) => {
  // Sonst löst die Eingabetaste noch den Knopf aus, der gerade den Fokus hat. Liegt der Fokus in
  // einem Rahmen, ist das hier der Rahmen.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  document.body.hidden = true;
  void flushDrafts().then(leave);
};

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

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const App = () => {
  const onAuthChange = useCallback((client: JmapClient | null) => {
    // In der Demo leben die Daten in der Seite: Wer die Person wechselt, soll sie wiederfinden.
    if (!client && import.meta.env.MODE !== "demo") {
      tellTabs("signed-out");
      leaveSignedOut();
      return;
    }
    routerContext.client = client;
    queryClient.clear();
    void router.invalidate();
  }, []);
  return (
    <AuthProvider
      initialClient={routerContext.client}
      makeClient={makeClient}
      onChange={onAuthChange}
      beforeSignOut={beforeSignOut}
    >
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <TooltipProvider>
            <ConfirmProvider>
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
