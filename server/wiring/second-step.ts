/** Die zweite Stufe als Pflicht (server/second-step-duty): Sperre, Einrichten, Nachprüfen, Firmenverwaltung. */
import type { Hono } from "hono";
import { type StalwartAccount, toCompany } from "../company/accounts";
import type { AuditLog } from "../company/audit-log";
import type { Management, StalwartRequest } from "../company/management";
import type { SecondStepCompanyDeps } from "../company/second-step";
import type { StalwartSso } from "../company/sso";
import type { Env } from "../env";
import { createAttempts } from "../mcp/attempts";
import type { createImporter } from "../migration/importer";
import type { ExpiredSetup } from "../second-step-duty/expired-setup";
import { createExpiry } from "../second-step-duty/expiry";
import { createSecondStepMiddleware } from "../second-step-duty/middleware";
import { createNotices } from "../second-step-duty/notice";
import { createSecondStepRecheck } from "../second-step-duty/recheck";
import { createSecondStepRoutes } from "../second-step-duty/routes";
import { readDuty } from "../second-step-gate/policy";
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

type SetupNotice = ReturnType<typeof createNotices>["setup"];
type CompanySetup = { notice: SetupNotice; expired: ExpiredSetup };

/** Ohne Schlüssel bliebe ein abgelaufenes Passwort abgelaufen, auch nach dem Einrichten. */
const warnWithoutKey = async (db: SignIn["db"]) => {
  if (await readDuty(db).catch(() => null))
    console.warn(
      "Die zweite Stufe ist Pflicht, aber STALWART_ADMIN_KEY fehlt: Abgelaufene Passwörter in Stalwart gleicht niemand ab (docs/installation.md).",
    );
};

/** Der eigene Stand und das Einrichten; ohne Firmenverwaltung (`company` null) auch ohne Meldung. */
export const mountSecondStep = (
  app: Hono,
  env: Env,
  { db, auth, grants, gate }: SignIn,
  company: CompanySetup | null,
) => {
  if (!company) void warnWithoutKey(db);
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
      done: async (...setup) => company?.notice(...setup),
      expired: company?.expired ?? null,
    }),
  );
};

/** Was die Firmenverwaltung dazu braucht, und der Takt, der die Vermerke nachprüft. */
export const createCompanySecondStep = ({
  env,
  signIn: { db, auth, grants, documents },
  management,
  request,
  sso,
  audit,
  importer,
}: {
  env: Env;
  signIn: SignIn;
  management: Management;
  request: StalwartRequest;
  sso: Pick<StalwartSso, "read">;
  audit: AuditLog;
  importer: ReturnType<typeof createImporter>;
}): { deps: SecondStepCompanyDeps; setup: CompanySetup } => {
  /** Das Verzeichnis aller Konten oder, mit einer Lizenz, das einer Domain. */
  const externalDirectory = async () =>
    (await management.externalDirectory()) ||
    Boolean((await sso.read())?.domains.some(({ otherDirectory }) => otherDirectory));
  const notices = createNotices({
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
  const expiry = createExpiry({ management });
  const run = createSecondStepRecheck({
    db,
    listAccounts: (): Promise<StalwartAccount[]> => management.listAccounts(),
    externalDirectory,
    endDocuments: documents && ((person) => signOutOfDocuments(documents, person)),
    report: notices.setup,
    reportAppPassword: notices.appPassword,
    expiry,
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
    setup: {
      notice: (email, method, locked) => {
        run.reported(email, method);
        return notices.setup(email, method, locked);
      },
      expired: { expiry, request },
    },
  };
};
