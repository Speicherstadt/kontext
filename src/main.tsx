// First: the language choice must be known before any module formats a date.
import "@/lib/locale";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createHashHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, createAppClient, hasSession } from "@/auth/auth";
import { ConfirmProvider } from "@/components/ui/confirm";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { signOutFrame } from "@/features/documents/frame-store";
import { forgetKept, lockKept } from "@/features/pgp/kept-unlocked";
import type { JmapClient } from "@/jmap/client";
import { parseSearch, stringifySearch } from "@/lib/search-params";
import { getLocale } from "@/paraglide/runtime";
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
 * Die Sitzung endete auf dem Server (anderswo abgemeldet, abgelaufen): zurück zur Anmeldung. Ein
 * „bis zur Abmeldung“ entsperrt gelassener Schlüssel geht mit (kept-unlocked.ts).
 */
const onUnauthorized = () => {
  if (window.location.pathname.startsWith("/login")) return;
  void forgetKept().finally(() => window.location.assign("/login"));
};

/** Erst Schreibzeug in seinem Frame, solange es noch da ist; dann der behaltene Schlüssel. */
const beforeSignOut = async () => {
  await signOutFrame();
  await lockKept();
};
const makeClient = () => createAppClient(onUnauthorized);

const signedIn = await hasSession();
// Die Sitzung war schon beim Start weg (abgelaufen, anderswo abgemeldet, Cookies gelöscht): Auch
// dann endet „bis zur Abmeldung“, sonst öffnete die nächste Anmeldung den Schlüssel ohne Passphrase.
if (!signedIn) void forgetKept();

const routerContext: { client: JmapClient | null; queryClient: QueryClient } = {
  client: signedIn ? makeClient() : null,
  queryClient,
};

const router = createRouter({
  routeTree,
  context: routerContext,
  defaultPreload: "intent",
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
