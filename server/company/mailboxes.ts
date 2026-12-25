/**
 * Shared mailboxes: Stalwart groups. Members (in the user's `memberGroupIds`) read, answer and
 * send as the address; readers get every folder shared with `READ_ONLY` instead.
 */
import { Hono } from "hono";
import { z } from "zod";
import { deadlineOf } from "../../src/lib/open-deadline";
import { sentCopyOf } from "../../src/lib/sent-copy";
import { aliasesValue, membershipPatches, parseAddress, type Result } from "./accounts";
import {
  addresses,
  bad,
  bodyOf,
  type CompanyDeps,
  type Ctx,
  type Env,
  ids,
  type Loaded,
  mailboxOf,
  noted,
  notFound,
  userOf,
  usersOf,
  withFollowUp,
} from "./context";
import { openDeadlineSchema } from "./open-deadlines";
import { addRulesRoutes } from "./rules-routes";
import { sentCopySchema } from "./sent-copies";
import { READ_ONLY, sharePatches } from "./sharing";

const newMailbox = z.object({
  email: z.string().trim().max(320),
  description: z.string().trim().max(200).default(""),
  memberIds: ids.default([]),
  readerIds: ids.default([]),
  sentCopy: sentCopySchema.optional(),
  openDeadline: openDeadlineSchema.optional(),
});
const mailboxPatch = z.object({
  description: z.string().trim().max(200).optional(),
  aliases: addresses.optional(),
  memberIds: ids.optional(),
  readerIds: ids.optional(),
  sentCopy: sentCopySchema.optional(),
  openDeadline: openDeadlineSchema.optional(),
});

const knownPeople = (loaded: Loaded, people: string[]) => people.every((id) => userOf(loaded, id));

/** Schreibt, wer ein Postfach hat und wer darin liest. */
const createSetAccess = ({ management, mailstore, mailboxChanged }: CompanyDeps) => {
  const writeAccess = async (
    c: Ctx,
    groupId: string,
    access: { memberIds?: string[]; readerIds?: string[] },
  ): Promise<Result<null>> => {
    const loaded = c.get("loaded");
    if (access.memberIds) {
      // Gleich vermerkt: Antwortet Stalwart danach nicht mehr, haben die Mitglieder schon Zugriff.
      const members = noted(
        c,
        await management.updateAccounts(
          membershipPatches(groupId, access.memberIds, usersOf(loaded)),
        ),
      );
      if (!members.ok) return members;
    }
    if (!access.readerIds) return { ok: true, value: null };
    const memberIds = access.memberIds ?? mailboxOf(loaded, groupId)?.memberIds ?? [];
    const readers = access.readerIds.filter((id) => !memberIds.includes(id));
    // A new group has no folders in the loaded state yet.
    const folders =
      loaded.folders[groupId] ?? (await mailstore.listFolders([groupId]))[groupId] ?? [];
    return noted(
      c,
      await mailstore.updateFolders(groupId, sharePatches(folders, readers, READ_ONLY)),
    );
  };

  /**
   * Mitglieder und Leser eines Postfachs; wer in beiden Listen steht, ist Mitglied. Sein Ordner in
   * Dokumente folgt dem Stand in Stalwart, auch wenn nur ein Teil geschrieben ist.
   */
  return (...change: Parameters<typeof writeAccess>) =>
    withFollowUp(
      () => writeAccess(...change),
      (answered) => mailboxChanged?.(change[1], answered),
    );
};

/** Was Kontext selbst je Postfach speichert; nur eine echte Änderung kommt ins Protokoll. */
const saveChoices = async (
  settings: CompanyDeps["settings"],
  c: Ctx,
  id: string,
  change: Pick<z.infer<typeof mailboxPatch>, "sentCopy" | "openDeadline">,
) => {
  if (change.sentCopy && change.sentCopy !== sentCopyOf(await settings.sentCopies(), id)) {
    await settings.saveSentCopy(id, change.sentCopy);
    c.set("about", { ...c.get("about"), sentCopy: change.sentCopy });
  }
  const { openDeadline } = change;
  if (
    openDeadline !== undefined &&
    openDeadline !== deadlineOf(await settings.openDeadlines(), id)
  ) {
    await settings.saveOpenDeadline(id, openDeadline);
    c.set("about", { ...c.get("about"), openDeadline });
  }
};

export const mailboxRoutes = (deps: CompanyDeps) => {
  const { management, mailstore, categories, settings } = deps;
  const setAccess = createSetAccess(deps);
  const app = new Hono<Env>();

  app.post("/", async (c) => {
    const loaded = c.get("loaded");
    const body = await bodyOf(c, newMailbox);
    if (!body) return bad("Angaben unvollständig.");
    const address = parseAddress(body.email, loaded.company.domains);
    if (!address.ok) return bad(address.error);
    if (!knownPeople(loaded, [...body.memberIds, ...body.readerIds])) {
      return bad("Unbekannte Person.");
    }
    const created = noted(
      c,
      await management.createAccount({
        "@type": "Group",
        ...address.value,
        description: body.description || null,
        locale: "de-DE",
        timeZone: "Europe/Berlin",
      }),
    );
    if (!created.ok) return bad(created.error);
    c.set("about", { account: { id: created.value, name: body.description, email: body.email } });
    const access = await setAccess(c, created.value, body);
    if (!access.ok) return bad(access.error);
    if (body.sentCopy) await settings.saveSentCopy(created.value, body.sentCopy);
    if (body.openDeadline) await settings.saveOpenDeadline(created.value, body.openDeadline);
    return c.json({ id: created.value }, 201);
  });

  app.patch("/:id", async (c) => {
    const loaded = c.get("loaded");
    const id = c.req.param("id");
    if (!mailboxOf(loaded, id)) return notFound();
    const change = await bodyOf(c, mailboxPatch);
    if (!change) return bad("Angaben unvollständig.");
    if (!knownPeople(loaded, [...(change.memberIds ?? []), ...(change.readerIds ?? [])])) {
      return bad("Unbekannte Person.");
    }
    const aliases = change.aliases && aliasesValue(change.aliases, loaded.company.domains);
    if (aliases && !aliases.ok) return bad(aliases.error);
    const patch = {
      ...(change.description !== undefined ? { description: change.description || null } : {}),
      ...(aliases ? { aliases: aliases.value } : {}),
    };
    if (Object.keys(patch).length) {
      const result = noted(c, await management.updateAccounts({ [id]: patch }));
      if (!result.ok) return bad(result.error);
    }
    if (change.memberIds || change.readerIds) {
      const access = await setAccess(c, id, change);
      if (!access.ok) return bad(access.error);
    }
    await saveChoices(settings, c, id, change);
    return c.json({ ok: true });
  });

  /** The mailbox's rules, run by Stalwart when mail for info@ & co. arrives. */
  addRulesRoutes(app, { mailstore, categories }, (loaded, id) => Boolean(mailboxOf(loaded, id)));

  return app;
};
