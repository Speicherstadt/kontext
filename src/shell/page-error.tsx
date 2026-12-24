/**
 * Statt einer Seite, die sich nicht zeichnen oder laden lässt (`defaultErrorComponent` in
 * main.tsx). In der App bleiben die Leiste und auf dem Handy die Tabs stehen. Den Fehler selbst
 * schreibt React in die Konsole; hier steht er nicht, er kann Inhalte einer Mail nennen.
 */
import { Link, useRouterState } from "@tanstack/react-router";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { m } from "@/paraglide/messages";
import { opensApp } from "./start-screen";

export const PageError = () => {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <main className="flex h-full min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <div role="alert" className="flex max-w-sm flex-col gap-1.5">
          <h1 className="m-0 text-[18px] font-semibold">{m.page_error_title()}</h1>
          <p className="m-0 text-[14px] text-muted">{m.page_error_hint()}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {/* Dieselbe Seite ohne das, was die Adresse geöffnet hat: die Mail, den Termin. Bei einer
              öffentlichen Seite ist das ihr ganzer Inhalt. */}
          {opensApp(pathname) ? (
            <Button asChild variant="primary">
              <Link to={pathname} search={{}} className="no-underline">
                {m.page_error_back()}
              </Link>
            </Button>
          ) : null}
          <Button onClick={() => window.location.reload()}>{m.pwa_reload()}</Button>
        </div>
      </div>
      <TabBar />
    </main>
  );
};
