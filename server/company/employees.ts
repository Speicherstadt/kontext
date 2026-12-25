/**
 * The company's people: create, change, password and second step, lock, delete,
 * out-of-office reply, mail rules.
 * Only users with the plain user role (see `isCompanyUser`); the caller cannot lock themselves out.
 */
import { Hono } from "hono";
import { z } from "zod";
import { OFFBOARDING_SCRIPT, offboardingScript } from "../rules/offboarding";
import {
  aliasesValue,
  newPassword,
  parseAddress,
  passwordKey,
  permissionsValue,
  type Result,
  rolesValue,
  type StalwartAccount,
  secondStepPatch,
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
  withFollowUp,
} from "./context";
import { createEndingSessions } from "./ending-sessions";
import { addRulesRoutes } from "./rules-routes";
import { FULL_ACCESS, sharePatches } from "./sharing";
import { applySignature } from "./signature-routes";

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

const offboarding = z.object({
  /** Who gets full access to all folders of the mailbox. */
  handoverTo: z.string().max(64).nullable(),
  /** Who gets new mail instead. */
  forwardTo: z.string().max(64).nullable(),
  reply: z.object({ subject: z.string().max(500), text: z.string().max(20_000) }).nullable(),
});

const STILL_SIGNED_IN =
  "Code und Passkeys sind entfernt, aber das Abmelden ist gescheitert. Bitte noch einmal zurücksetzen.";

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

/** The shared mailboxes a person works in, as member or reader. */
const mailboxesOf = (loaded: Loaded, userId: string) =>
  loaded.company.mailboxes
    .filter((mailbox) => mailbox.memberIds.includes(userId) || mailbox.readerIds.includes(userId))
    .map((mailbox) => mailbox.id);

/** The mailboxes whose people a change of membership touches: those joined or left. */
const membershipChanged = (loaded: Loaded, userId: string, wanted: string[]) =>
  loaded.company.mailboxes
    .filter((mailbox) => mailbox.memberIds.includes(userId) !== wanted.includes(mailbox.id))
    .map((mailbox) => mailbox.id);

/**
 * Führt eine Änderung an den Personen dieser Postfächer aus und meldet sie danach: Wer in einem
 * Postfach arbeitet, öffnet dessen Ordner in Dokumente (documents/mailboxes.ts).
 */
const createChanging =
  (mailboxChanged: CompanyDeps["mailboxChanged"]) =>
  <T>(mailboxIds: string[], write: () => Promise<T>) =>
    withFollowUp(write, (answered) => {
      for (const id of new Set(mailboxIds)) mailboxChanged?.(id, answered);
    });

export const employeeRoutes = ({
  management,
  mailstore,
  calendars,
  settings,
  endSessions,
  random,
  mailboxChanged,
  categories,
  edition,
}: CompanyDeps) => {
  const changing = createChanging(mailboxChanged);
  const endingSessions = createEndingSessions(endSessions);
  const makePassword = () =>
    newPassword(random ?? ((size) => crypto.getRandomValues(new Uint8Array(size))));
  const app = new Hono<Env>();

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
    const signature = await settings.signature();
    if (signature) await applySignature(mailstore, created.value, signature);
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

  /** Nie für das eigene Konto: Die Abmeldung käme, bevor das neue Passwort zu sehen ist. */
  app.post("/:id/password", async (c) => {
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    const key = user && passwordKey(user);
    if (!user || !key) return notFound();
    if (user.id === loaded.selfId) {
      return bad("Das eigene Passwort ändern Sie unter Einstellungen → Passwort und Sicherheit.");
    }
    const password = makePassword();
    const result = await endingSessions(user.emailAddress ?? "", async () =>
      noted(
        c,
        await management.updateAccounts({
          [user.id]: { [`credentials/${key}/secret`]: password },
        }),
      ),
    );
    if (!result.ok) return bad(result.error);
    return c.json({ password });
  });

  /**
   * Nach einem verlorenen Handy: Code und Passkeys weg, in Kontext überall abgemeldet; danach reicht
   * das Passwort. Ist nichts (mehr) eingerichtet, meldet es nur ab: So holt ein zweiter Versuch das
   * Abmelden nach, wenn es beim ersten scheiterte. Das Konto wird direkt davor noch einmal gelesen: Hat
   * die Person inzwischen selbst etwas entfernt, träfe die alte Nummer sonst etwa ein App-Passwort.
   */
  app.delete("/:id/two-factor", async (c) => {
    const user = userOf(c.get("loaded"), c.req.param("id"));
    if (!user) return notFound();
    const remove = async (): Promise<Result<null>> => {
      const now = (await management.listAccounts([user.id])).find(({ id }) => id === user.id);
      const patch = now ? secondStepPatch(now) : {};
      return Object.keys(patch).length
        ? management.updateAccounts({ [user.id]: patch })
        : { ok: true, value: null };
    };
    const result = await endingSessions(user.emailAddress ?? "", async () =>
      noted(c, await remove()),
    ).catch((error: Error) => {
      if (!c.get("applied")) throw error;
      return null;
    });
    if (!result) return c.json({ error: STILL_SIGNED_IN }, 500);
    if (!result.ok) return bad(result.error);
    return c.json({ ok: true });
  });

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

  /**
   * Someone leaves: access locked, the mailbox handed over, new mail forwarded and answered.
   * Nothing is deleted; the mailbox and its mail stay.
   */
  app.post("/:id/offboarding", async (c) => {
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    if (!user) return notFound();
    if (user.id === loaded.selfId)
      return bad("Das eigene Konto kann sich nicht selbst aussperren.");
    const body = await bodyOf(c, offboarding);
    if (!body) return bad("Angaben unvollständig.");
    const heir = body.handoverTo ? userOf(loaded, body.handoverTo) : null;
    const forward = body.forwardTo ? userOf(loaded, body.forwardTo) : null;
    if ((body.handoverTo && !heir) || (body.forwardTo && !forward)) {
      return bad("Unbekannte Person.");
    }

    const locked = await endingSessions(user.emailAddress ?? "", () =>
      changing(mailboxesOf(loaded, user.id), async () =>
        noted(
          c,
          await management.updateAccounts({
            [user.id]: { permissions: permissionsValue(false, user.permissions) },
          }),
        ),
      ),
    );
    if (!locked.ok) return bad(locked.error);

    if (heir) {
      const folders = (await mailstore.listFolders([user.id]))[user.id] ?? [];
      const shared = await mailstore.updateFolders(
        user.id,
        sharePatches(folders, [heir.id], FULL_ACCESS, []),
      );
      if (!shared.ok) return bad(shared.error);
    }
    const script = offboardingScript({
      forwardTo: forward?.emailAddress ?? null,
      reply: body.reply,
    });
    if (script) {
      const sieve = await mailstore.setSieveScript(user.id, OFFBOARDING_SCRIPT, script);
      if (!sieve.ok) return bad(sieve.error);
    }
    return c.json({ ok: true });
  });

  /**
   * Deletes the person's account, only with Stalwart Enterprise: with a retention it can be
   * recovered for that long (deleted-accounts.ts). Community offers leaving instead (offboarding),
   * so that nothing there is gone for good by one click.
   */
  app.delete("/:id", async (c) => {
    if ((await edition?.()) !== "enterprise") {
      return c.json({ error: "Konten löschen gibt es nur mit Stalwart Enterprise." }, 403);
    }
    const loaded = c.get("loaded");
    const user = userOf(loaded, c.req.param("id"));
    if (!user) return notFound();
    if (user.id === loaded.selfId) return bad("Das eigene Konto lässt sich nicht löschen.");
    const result = await endingSessions(user.emailAddress ?? "", () =>
      changing(mailboxesOf(loaded, user.id), async () =>
        noted(c, await management.destroyAccount(user.id)),
      ),
    );
    if (!result.ok) return bad(result.error);
    return c.json({ ok: true });
  });

  /** The person's own rules, as they see them in their settings. */
  addRulesRoutes(app, { mailstore, categories }, (loaded, id) => Boolean(userOf(loaded, id)));

  return app;
};
