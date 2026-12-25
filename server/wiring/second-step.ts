/** Die zweite Stufe als Pflicht (server/second-step-duty): Sperre, Einrichten, Nachprüfen, Firmenverwaltung. */
import type { Hono } from "hono";
import { type StalwartAccount, toCompany } from "../company/accounts";
import type { AuditLog } from "../company/audit-log";
import type { Management } from "../company/management";
import type { StalwartSso } from "../company/sso";
import type { Env } from "../env";
import { createAttempts } from "../mcp/attempts";
import type { createImporter } from "../migration/importer";
import type { SecondStepCompanyDeps } from "../second-step-duty/company";
import { createSecondStepMiddleware } from "../second-step-duty/middleware";
import { createSetupNotice } from "../second-step-duty/notice";
import { createSecondStepRecheck } from "../second-step-duty/recheck";
import { createSecondStepRoutes } from "../second-step-duty/routes";
import { type SignIn, signOutOfDocuments } from "./sign-in";

/** Vor allen Routen; danach registriert gälte die Sperre für sie nicht. */
export const mountSecondStepGate = (app: Hono, { auth, gate }: SignIn) =>
  app.use(
    createSecondStepMiddleware({
      gate,
      sessionOf: async (request) =>
        (await auth.api.getSession({ headers: request.headers }))?.session.id ?? null,
    }),
  );

type SetupNotice = ReturnType<typeof createSetupNotice>;

/** Der eigene Stand und das Einrichten; ohne Firmenverwaltung (`notice` null) auch ohne Meldung. */
export const mountSecondStep = (
  app: Hono,
  env: Env,
  { db, auth, grants, gate }: SignIn,
  notice: SetupNotice | null,
) =>
  app.route(
    "/api/second-step",
    createSecondStepRoutes({
      db,
      gate,
      setupToken: grants.setupToken,
      secondStepOf: grants.secondStep,
      sessionOf: async (request) => {
        const found = await auth.api.getSession({ headers: request.headers });
        return found && { id: found.session.id, userId: found.user.id, email: found.user.email };
      },
      stalwartUrl: env.STALWART_URL,
      mayTryPassword: createAttempts(env.SIGN_IN_PER_MINUTE),
      done: async (...setup) => notice?.(...setup),
    }),
  );

/** Was die Firmenverwaltung dazu braucht, und der Takt, der die Vermerke nachprüft. */
export const createCompanySecondStep = ({
  env,
  signIn: { db, auth, grants, documents },
  management,
  sso,
  audit,
  importer,
}: {
  env: Env;
  signIn: SignIn;
  management: Management;
  sso: Pick<StalwartSso, "read">;
  audit: AuditLog;
  importer: ReturnType<typeof createImporter>;
}): { deps: SecondStepCompanyDeps; notice: SetupNotice } => {
  /** Das Verzeichnis aller Konten oder, mit einer Lizenz, das einer Domain. */
  const externalDirectory = async () =>
    (await management.externalDirectory()) ||
    Boolean((await sso.read())?.domains.some(({ otherDirectory }) => otherDirectory));
  const notice = createSetupNotice({
    audit,
    importer,
    publicUrl: env.BETTER_AUTH_URL,
    employees: async () => {
      const [accounts, roles, domains] = await Promise.all([
        management.listAccounts(),
        management.loadRoles(),
        management.listDomains(),
      ]);
      return toCompany(accounts, roles, domains).employees;
    },
  });
  const run = createSecondStepRecheck({
    db,
    listAccounts: (): Promise<StalwartAccount[]> => management.listAccounts(),
    externalDirectory,
    endDocuments: documents && ((person) => signOutOfDocuments(documents, person)),
    report: notice,
  });
  const recheck = () =>
    run().catch((error: Error) => console.warn(`Zweite Stufe nachprüfen: ${error.message}`));
  void recheck();
  setInterval(() => void recheck(), env.SECOND_STEP_TICK_MS).unref();
  return {
    deps: {
      db,
      secondStepNow: async (request) => {
        const session = await auth.api.getSession({ headers: request.headers });
        return session && grants.secondStep(session.session.id);
      },
      externalDirectory,
      recheck,
    },
    notice: (email, method, locked) => {
      run.reported(email, method);
      return notice(email, method, locked);
    },
  };
};
