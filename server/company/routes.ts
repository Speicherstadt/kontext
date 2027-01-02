/**
 * The Firmenverwaltung under /api/company: people and shared mailboxes of the company. Only users
 * with the company role may use it; the server works with its own Stalwart key and allows only
 * what is here (no roles beyond the mark, no other accounts, no server settings).
 */
import { Hono } from "hono";
import { retentionSchema } from "../chat/chat";
import { appIdentityRoutes } from "./app-identity";
import { archiveRoutes } from "./archive-routes";
import { assistantRoutes } from "./assistant";
import { createAudit } from "./audit";
import { auditRoutes } from "./audit-routes";
import { backupRoutes } from "./backup-routes";
import { brandingRoutes } from "./branding";
import { applied, bad, bodyOf, type CompanyDeps, createLoader, type Env } from "./context";
import { deletedAccountRoutes } from "./deleted-accounts";
import { readEdition } from "./edition";
import { employeeRoutes } from "./employees";
import { encryptionGatewayRoutes } from "./encryption-gateway";
import { readExchange } from "./exchange";
import { externalHintRoutes, readExternalHint } from "./external-hint";
import { idleLogoutRoutes, readIdleLogout } from "./idle-logout";
import { legalFooterRoutes, readLegalFooter } from "./legal-footer";
import { readMailboxMembers } from "./mailbox-members";
import { mailboxRoutes } from "./mailboxes";
import { migrationRoutes } from "./migration-routes";
import { readOpenDeadlines } from "./open-deadlines";
import { phishingReportRoutes, readPhishingReport } from "./phishing-report";
import { resourceRoutes } from "./resources";
import { searchIndexStatus } from "./search-index";
import { recheckAfterChange, secondStepCompanyRoutes } from "./second-step";
import { checkDomain, httpsCheck } from "./security";
import { senderLogoRoutes } from "./sender-logos";
import { readSentCopies } from "./sent-copies";
import { serverHealthRoutes } from "./server-health-routes";
import { settingSwitchRoutes } from "./setting-switch";
import { signatureRoutes } from "./signature-routes";
import { authorityRoutes } from "./smime-authorities";
import { spamAiRoutes } from "./spam-ai";
import { ssoRoutes } from "./sso-routes";
import { syncRoutes } from "./sync-routes";
import { readVacationTemplates, vacationTemplateRoutes } from "./vacation-templates";

export type { CompanyDeps };

const mountSignedInRoutes = (app: Hono<Env>, deps: CompanyDeps) => {
  const externalHint = readExternalHint(deps);
  const legalFooter = readLegalFooter(deps);
  const idleLogout = readIdleLogout(deps);
  const vacationTemplates = readVacationTemplates(deps);
  const phishingReport = readPhishingReport(deps);
  const mailboxMembers = readMailboxMembers(deps);
  const sentCopies = readSentCopies(deps);
  const openDeadlines = readOpenDeadlines(deps);
  const edition = readEdition(deps);
  const exchange = readExchange(deps);

  /** Hinweis „Extern“: every signed-in user's mail app marks and asks with it. */
  app.get("/external-hint", async (c) => {
    const hint = await externalHint(c.req.raw);
    return hint ? c.json(hint) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Pflichtangaben: every signed-in user's composer puts them under the mail it sends. */
  app.get("/legal-footer", async (c) => {
    const footer = await legalFooter(c.req.raw);
    return footer ? c.json(footer) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Abmelden nach Inaktivität: every signed-in user's app counts the time without input. */
  app.get("/idle-logout", async (c) => {
    const setting = await idleLogout(c.req.raw);
    return setting ? c.json(setting) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Vorlagen for the out-of-office reply: everyone picks one for their own. */
  app.get("/vacation-templates", async (c) => {
    const templates = await vacationTemplates(c.req.raw);
    return templates ? c.json(templates) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** „Als Phishing melden“: every signed-in user's mail app sends the reported mail there. */
  app.get("/phishing-report", async (c) => {
    const setting = await phishingReport(c.req.raw);
    return setting ? c.json(setting) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** „Zuweisen“: every member of a shared mailbox offers only its members. */
  app.get("/mailbox-members", async (c) => {
    const members = await mailboxMembers(c.req.raw);
    return members ? c.json({ members }) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** „Gesendete Mails ablegen“: every signed-in user's composer sends and files with it. */
  app.get("/sent-copies", async (c) => {
    const copies = await sentCopies(c.req.raw);
    return copies ? c.json(copies) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** „An offene Mails erinnern“: every signed-in user's list marks the overdue ones with it. */
  app.get("/open-deadlines", async (c) => {
    const deadlines = await openDeadlines(c.req.raw);
    return deadlines ? c.json(deadlines) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Stalwart Community or Enterprise: every signed-in user's app shows what the license allows. */
  app.get("/edition", async (c) => {
    const result = await edition(c.req.raw);
    return result ? c.json(result) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Exchange-Status (x:Exchange.enable): Einstellungen → Synchronisieren zeigt die Anleitung nur wenn an. */
  app.get("/exchange", async (c) => {
    const result = await exchange(c.req.raw);
    return result ? c.json(result) : c.json({ error: "Nicht angemeldet" }, 401);
  });

  /** Gelöschte Elemente: everyone their own, the admin everyone's (archive-routes.ts). */
  app.route("/archive", archiveRoutes(deps));
};

/** Wie lange Kontext Chat-Nachrichten aufbewahrt. */
const chatRetentionRoutes = (deps: CompanyDeps) => {
  const app = new Hono<Env>();
  app.get("/", async (c) => c.json({ days: (await deps.chatRetention?.days()) ?? 0 }));
  app.put("/", async (c) => {
    const body = await bodyOf(c, retentionSchema);
    if (!body || !deps.chatRetention) return bad("Angaben unvollständig.");
    await deps.chatRetention.setDays(body.days);
    applied(c);
    return c.json({ days: body.days, removed: (await deps.pruneChat?.()) ?? 0 });
  });
  return app;
};

/** Wie es dem Server geht, soweit die Firmenverwaltung es wissen muss: Suchindex und Mailsicherheit. */
const mountStatus = (app: Hono<Env>, deps: CompanyDeps) => {
  /** How much the search index still has to take in, e.g. after the move to Stalwart 1.0. */
  app.get("/search-index", async (c) => {
    const entries = await deps.management.indexQueue();
    return c.json(
      entries
        ? { ...searchIndexStatus(entries), known: true }
        : { pending: 0, failed: false, known: false },
    );
  });
  /** How safe the company's mail travels: DNS of every domain, and https for Kontext. */
  app.get("/security", async (c) => {
    const security = deps.security;
    if (!security) return c.json({ https: null, domains: [] });
    const fetchPolicy =
      security.fetchPolicy ??
      (async (url: string) => {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        return response.ok ? response.text() : null;
      });
    const domains = c.get("loaded").company.domains.map((domain) => domain.name);
    return c.json({
      https: httpsCheck(security.publicUrl),
      domains: await Promise.all(
        domains.map((domain) => checkDomain(domain, security.resolve, fetchPolicy)),
      ),
    });
  });
};

export const createCompanyRoutes = (deps: CompanyDeps) => {
  const load = createLoader(deps);
  const app = new Hono<Env>();

  // Vor allem anderen: So sieht das Protokoll jede Route darunter, auch die der Telefonie
  // (wiring/calls.ts), und schreibt nur, was gelungen ist.
  app.use("*", createAudit(deps.audit));

  /** Whether to show the Firmenverwaltung at all; asked by every signed-in user. */
  app.get("/me", async (c) => {
    // Ohne Sitzung ist das Recht unbekannt, nicht entzogen.
    if (!(await deps.currentEmail(c.req.raw))) return c.json({ error: "Nicht angemeldet" }, 401);
    return c.json({ admin: Boolean(await load(c.req.raw, { folders: false })) });
  });

  mountSignedInRoutes(app, deps);

  app.use("*", async (c, next) => {
    const loaded = await load(c.req.raw);
    if (!loaded) return c.json({ error: "Keine Berechtigung" }, 403);
    c.set("loaded", loaded);
    await next();
  });

  /** Stalwart Enterprise's license: only for the company's admins, nothing without a license. */
  app.get("/license", async (c) =>
    c.json({
      license:
        deps.license && (await deps.edition?.()) === "enterprise" ? await deps.license() : null,
    }),
  );

  app.get("/", (c) => {
    const { company, selfId } = c.get("loaded");
    return c.json({ ...company, selfId });
  });
  app.route("/audit", auditRoutes(deps.audit));
  if (deps.secondStep)
    for (const path of ["/employees/*", "/sso/*", "/deleted-accounts/*"])
      app.use(path, recheckAfterChange(deps.secondStep));
  app.route("/employees", employeeRoutes(deps));
  app.route("/mailboxes", mailboxRoutes(deps));
  app.route("/signature", signatureRoutes(deps));
  app.route("/external-hint", externalHintRoutes(deps));
  app.route("/sender-logos", senderLogoRoutes(deps));
  app.route("/app", appIdentityRoutes(deps));
  app.route("/legal-footer", legalFooterRoutes(deps));
  app.route("/idle-logout", idleLogoutRoutes(deps));
  app.route("/vacation-templates", vacationTemplateRoutes(deps));
  app.route("/phishing-report", phishingReportRoutes(deps));
  app.route("/assistant", assistantRoutes(deps));
  app.route("/chat-retention", chatRetentionRoutes(deps));
  mountStatus(app, deps);
  if (deps.smimeAuthorities) {
    app.route("/smime-authorities", authorityRoutes(deps.smimeAuthorities));
  }
  if (deps.encryptionGateway) {
    app.route("/encryption-gateway", encryptionGatewayRoutes(deps.encryptionGateway));
  }
  if (deps.exchange) {
    app.route("/exchange", settingSwitchRoutes(deps.exchange));
  }
  if (deps.calendarLinks) {
    app.route("/calendar-links", settingSwitchRoutes(deps.calendarLinks));
  }
  if (deps.resources) app.route("/resources", resourceRoutes(deps.resources));
  if (deps.spamAi) app.route("/spam-ai", spamAiRoutes(deps.spamAi, deps));
  if (deps.backup) app.route("/backup", backupRoutes(deps.backup));
  if (deps.serverHealth) {
    app.route(
      "/server-health",
      serverHealthRoutes({ health: deps.serverHealth, edition: deps.edition }),
    );
  }
  if (deps.branding) app.route("/branding", brandingRoutes(deps.branding, deps));
  if (deps.deletedAccounts) {
    app.route(
      "/deleted-accounts",
      deletedAccountRoutes({
        deleted: deps.deletedAccounts,
        edition: deps.edition,
        updateAccounts: deps.management.updateAccounts,
        random: deps.random,
        mailboxChanged: deps.mailboxChanged,
      }),
    );
  }
  if (deps.secondStep) app.route("/second-step", secondStepCompanyRoutes(deps.secondStep));
  if (deps.sso) app.route("/sso", ssoRoutes(deps.sso, deps.edition));
  app.route("/migrations", migrationRoutes(deps.migrations));
  app.route("/syncs", syncRoutes(deps.syncs));
  return app;
};
