/** Die Logos der Absender (server/logos/): Ablage, Abruf nach Zeitplan und der Schalter dafür. */
import type { SessionAccount } from "../categories/routes";
import type { Db } from "../db";
import type { FetchDeps } from "../internet-get";
import { createFetchLogo } from "../logos/fetch-logo";
import { createLogoRoutes } from "../logos/routes";
import { createLogoRunner } from "../logos/runner";
import { createLogoStore } from "../logos/store";

export const createLogos = ({
  db,
  hasCompany,
  userAgent,
  changed,
  fetchDeps,
}: {
  db: Db;
  /** Ohne Firmenverwaltung könnte sie niemand ausschalten: Dann gibt es keine. */
  hasCompany: boolean;
  userAgent: string;
  /** Die offenen Apps sollen neu fragen. */
  changed: () => void;
  /** Für die Tests: ein erfundenes Internet. */
  fetchDeps?: FetchDeps;
}) => {
  const kept = createLogoStore(db);
  const store = { ...kept, enabled: async () => hasCompany && (await kept.enabled()) };
  const runner = createLogoRunner({
    store,
    fetchLogo: createFetchLogo(userAgent, fetchDeps),
    changed,
  });
  return {
    runner,
    /** Für die Firmenverwaltung (company/sender-logos.ts); wirkt gleich, auf dem Server und in den Apps. */
    senderLogos: {
      enabled: store.enabled,
      setEnabled: async (enabled: boolean) => {
        await kept.setEnabled(enabled);
        if (!enabled) runner.stop();
        changed();
      },
    },
    routes: (accountsOf: (request: Request) => Promise<SessionAccount[] | null>) =>
      createLogoRoutes({ store, runner, accountsOf }),
  };
};

export type Logos = ReturnType<typeof createLogos>;
