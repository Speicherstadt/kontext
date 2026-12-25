/**
 * The company's people: create, change, lock, out-of-office reply, mail rules. Password and second
 * step are in employee-access.ts, leaving and deleting in employee-leaving.ts.
 * Only users with the plain user role (see `isCompanyUser`); the caller cannot lock themselves out.
 */
import { Hono } from "hono";
import { z } from "zod";
import {
  aliasesValue,
  newPassword,
  parseAddress,
  permissionsValue,
  type Result,
  rolesValue,
  type StalwartAccount,
} from "./accounts";
import {
  addresses,
  bad,
  bodyOf,
  type CompanyDeps,
  type Env,
  fullName,
  ids,
  type Loaded,
  mailboxOf,
  noted,
  notFound,
  userOf,
} from "./context";
import { addAccessRoutes } from "./employee-access";
import { addLeavingRoutes } from "./employee-leaving";
import { createEndingSessions } from "./ending-sessions";
import { createChanging, mailboxesOf, membershipChanged } from "./mailbox-people";
import { addRulesRoutes } from "./rules-routes";
import { applySignature } from "./signature-apply";

const newEmployee = z.object({
  email: z.string().trim().max(320),
  fullName,
  admin: z.boolean().default(false),
  mailboxIds: ids.default([]),
});
const employeePatch = z.object({
  fullName: fullName.optional(),
  aliases: addresses.optional(),
  mailboxIds: ids.optional(),
  admin: z.boolean().optional(),
  active: z.boolean().optional(),
});
const dateTime = z.string().max(40).nullable();
const vacation = z.object({
  isEnabled: z.boolean(),
  fromDate: dateTime,
  toDate: dateTime,
  subject: z.string().max(500).nullable(),
  textBody: z.string().max(20_000).nullable(),
  htmlBody: z.string().max(100_000).nullable(),
});

const knownMailboxes = (loaded: Loaded, wanted: string[]) =>
  wanted.every((id) => mailboxOf(loaded, id));

/** Das neue Konto einer Person, wie Stalwart es anlegt. */
const accountOf = (
  loaded: Loaded,
  { fullName, admin, mailboxIds }: z.infer<typeof newEmployee>,
  address: { name: string; domainId: string },
  password: string,
) => ({
  "@type": "User",
  ...address,
  description: fullName,
  locale: "de-DE",
  timeZone: "Europe/Berlin",
  roles: rolesValue(admin, loaded.roles),
  memberGroupIds: Object.fromEntries(mailboxIds.map((id) => [id, true])),
  credentials: { "0": { "@type": "Password", secret: password } },
});

/** Das Update des Kontos für eine Änderung: nur was sie nennt, oder warum sie nicht geht. */
const patchOf = (
  loaded: Loaded,
  user: StalwartAccount,
  { fullName, admin, active, aliases, mailboxIds }: z.infer<typeof employeePatch>,
): Result<Record<string, unknown>> => {
  const list = aliases && aliasesValue(aliases, loaded.company.domains);
  if (list && !list.ok) return list;
  if (mailboxIds && !knownMailboxes(loaded, mailboxIds)) {
    return { ok: false, error: "Unbekanntes Postfach." };
  }
  const moved = loaded.company.mailboxes.filter(
    ({ id }) => mailboxIds && mailboxIds.includes(id) !== Boolean(user.memberGroupIds?.[id]),
  );
  return {
    ok: true,
    value: {
      ...(fullName !== undefined ? { description: fullName } : {}),
      ...(admin !== undefined ? { roles: rolesValue(admin, loaded.roles) } : {}),
      ...(active !== undefined ? { permissions: permissionsValue(active, user.permissions) } : {}),
      ...(list ? { aliases: list.value } : {}),
      ...Object.fromEntries(
        moved.map(({ id }) => [`memberGroupIds/${id}`, mailboxIds?.includes(id) ? true : null]),
      ),
    },
  };
};

type Changing = ReturnType<typeof createChanging>;
type EndingSessions = ReturnType<typeof createEndingSessions>;

const addNewRoutes = (
  app: Hono<Env>,
  {
    management,
    mailstore,
    calendars,
    settings,
    changing,
    makePassword,
  }: CompanyDeps & { changing: Changing; makePassword: () => string },
) => {
  app.post("/", async (c) => {
    const loaded = c.get("loaded");
    const body = await bodyOf(c, newEmployee);
    if (!body) return bad("Angaben unvollständig.");
    const address = parseAddress(body.email, loaded.company.domains);
    if (!address.ok) return bad(address.error);
    if (!knownMailboxes(loaded, body.mailboxIds)) return bad("Unbekanntes Postfach.");
    const password = makePassword();
    const created = noted(
      c,
      await changing(body.mailboxIds, () =>
        management.createAccount(accountOf(loaded, body, address.value, password)),
      ),
    );
    if (!created.ok) return bad(created.error);
    c.set("about", { account: { id: created.value, name: body.fullName, email: body.email } });
    // New people start with the company signature; a refusal there does not undo the account.
    const [signature] = (await settings.publishedSignatures()).templates;
    if (signature) await applySignature(mailstore, created.value, signature, {});
    // Colleagues see when they are busy and the other way round, like in Outlook; a refusal
    // there does not undo the account either.
    const shared = await calendars.welcome(created.value, [
      ...loaded.company.employees.map((employee) => employee.id),
      created.value,
    ]);
    if (!shared.ok) console.warn(`Neuer Mitarbeiter ${created.value}: ${shared.error}`);
    return c.json({ id: created.value, password }, 201);
  });

  /** Every colleague sees every calendar's busy times, also where someone took it back. */
  app.post("/availability", async (c) => {
    const { employees } = c.get("loaded").company;
    const result = noted(c, await calendars.showEveryone(employees.map((employee) => employee.id)));
    if (!result.ok) return bad(result.error);
    return c.json({ calendars: result.value });
  });
};

const addChangeRoute = (
  app: Hono<Env>,
  {
    management,
    mailstore,
    changing,
    endingSessions,
  }: CompanyDeps & { changing: Changing; endingSessions: EndingSessions },
) => {
  app.patch("/:id", async (c) => {
    const loaded = c.get("loaded");
    const id = c.req.param("id");
    const user = userOf(loaded, id);
    if (!user) return notFound();
    const change = await bodyOf(c, employeePatch);
    if (!change) return bad("Angaben unvollständig.");
    if (id === loaded.selfId && (change.admin === false || change.active === false)) {
      return bad("Das eigene Konto kann sich nicht selbst aussperren.");
    }
    const patch = patchOf(loaded, user, change);
    if (!patch.ok) return bad(patch.error);
    const touched = [
      ...(change.mailboxIds ? membershipChanged(loaded, id, change.mailboxIds) : []),
      // Locked people are no one's colleagues in a mailbox (documents/company-mailboxes.ts).
      ...(change.active !== undefined ? mailboxesOf(loaded, id) : []),
    ];
    const write = () =>
      changing(touched, async () =>
        noted(c, await management.updateAccounts({ [id]: patch.value })),
      );
    const locking = change.active === false;
    const result = await (locking ? endingSessions(user.emailAddress ?? "", write) : write());
    if (!result.ok) return bad(result.error);
    // Unlocked again after leaving: forwarding and reply of the offboarding stop.
    if (change.active === true) {
      const back = await mailstore.endOffboarding(id);
      if (!back.ok) return bad(back.error);
    }
    return c.json({ ok: true });
  });
};

const addVacationRoutes = (app: Hono<Env>, { mailstore }: CompanyDeps) => {
  /** The out-of-office reply, e.g. when someone falls ill and cannot set it themselves. */
  app.get("/:id/vacation", async (c) => {
    const user = userOf(c.get("loaded"), c.req.param("id"));
    if (!user) return notFound();
    return c.json(await mailstore.getVacation(user.id));
  });

  app.put("/:id/vacation", async (c) => {
    const user = userOf(c.get("loaded"), c.req.param("id"));
    if (!user) return notFound();
    const body = await bodyOf(c, vacation);
    if (!body) return bad("Angaben unvollständig.");
    const result = noted(c, await mailstore.setVacation(user.id, body));
    return result.ok ? c.json({ ok: true }) : bad(result.error);
  });
};

export const employeeRoutes = (company: CompanyDeps) => {
  const { random, mailstore, categories } = company;
  const deps = {
    ...company,
    changing: createChanging(company.mailboxChanged),
    endingSessions: createEndingSessions(company.endSessions),
    makePassword: () =>
      newPassword(random ?? ((size) => crypto.getRandomValues(new Uint8Array(size)))),
  };
  const app = new Hono<Env>();
  addNewRoutes(app, deps);
  addChangeRoute(app, deps);
  addAccessRoutes(app, deps);
  addVacationRoutes(app, deps);
  addLeavingRoutes(app, deps);
  /** The person's own rules, as they see them in their settings. */
  addRulesRoutes(app, { mailstore, categories }, (loaded, id) => Boolean(userOf(loaded, id)));
  return app;
};
