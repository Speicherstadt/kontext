/**
 * Fills a local Stalwart with the "Weber Haustechnik" test data. Idempotent: everything is looked
 * up first (domain, accounts, folders by name, mails by Message-ID, contacts and events by UID), so
 * running it again only adds what is missing.
 *
 *   bun dev/seed.ts                  # against the dev instance on 18080
 *   bun dev/seed.ts --http 28080     # against the e2e instance
 */
import { parseArgs } from "node:util";
import { rolesValue } from "../server/company/accounts";
import { createCalendars } from "../server/company/calendars";
import { createManagement, createRequest } from "../server/company/management";
import { assertSetOk, CAPABILITIES, createJmapClient, type JmapClient } from "../src/jmap/client";
import { DEV_DOMAIN, DEV_PASSWORD, STALWART_ADMIN } from "./config";
import { arrivalTrace, buildMessage } from "./mime";
import { folders, groups, mails, type SeedMail, users } from "./seed-data";
import { calendarEvent, contactCard, groupCard } from "./seed-objects";
import { contactGroups, contacts, events, type SeedEvent } from "./seed-pim";

const ADMIN_USING = [CAPABILITIES.core, CAPABILITIES.stalwart];

// `origin` ist der Stalwart, den `seed()` füllt; jede Funktion hier bekommt ihn übergeben.
const admin = (origin: string) =>
  createJmapClient({
    origin,
    credentials: { username: STALWART_ADMIN.user, password: STALWART_ADMIN.password },
  });

const userClient = (origin: string, name: string): JmapClient =>
  createJmapClient({
    origin,
    credentials: { username: `${name}@${DEV_DOMAIN}`, password: DEV_PASSWORD },
  });

type Named = { id: string; name: string };

const ensureDomain = async (origin: string): Promise<string> => {
  const { list } = await admin(origin).call<{ list: Named[] }>(
    "x:Domain/get",
    { ids: null, properties: ["name"] },
    ADMIN_USING,
  );
  const existing = list.find((domain) => domain.name === DEV_DOMAIN);
  if (existing) return existing.id;
  const result = await admin(origin).call<{ created: Record<string, { id: string }> }>(
    "x:Domain/set",
    { create: { d: { name: DEV_DOMAIN, description: "Weber Haustechnik (Testdaten)" } } },
    ADMIN_USING,
  );
  assertSetOk(result, "Domain");
  return result.created.d!.id;
};

const ensureAccounts = async (origin: string, domainId: string): Promise<void> => {
  const existing = async () =>
    (
      await admin(origin).call<{ list: Named[] }>(
        "x:Account/get",
        { ids: null, properties: ["name"] },
        ADMIN_USING,
      )
    ).list;

  const before = await existing();
  const groupCreates = Object.fromEntries(
    groups
      .filter((group) => !before.some((account) => account.name === group.name))
      .map((group) => [
        group.name,
        { "@type": "Group", name: group.name, domainId, description: group.description },
      ]),
  );
  if (Object.keys(groupCreates).length > 0) {
    assertSetOk(
      await admin(origin).call("x:Account/set", { create: groupCreates }, ADMIN_USING),
      "Gruppen",
    );
  }

  const after = await existing();
  const groupId = (name: string) => after.find((account) => account.name === name)!.id;
  const userCreates = Object.fromEntries(
    users
      .filter((user) => !after.some((account) => account.name === user.name))
      .map((user) => [
        user.name,
        {
          "@type": "User",
          name: user.name,
          domainId,
          description: user.fullName,
          memberGroupIds: Object.fromEntries(user.groups.map((g) => [groupId(g), true])),
          credentials: { "0": { "@type": "Password", secret: DEV_PASSWORD } },
          // A usual plan, so the storage ring around the avatar has something to show.
          quotas: { maxDiskQuota: 5 * 1024 ** 3 },
        },
      ]),
  );
  if (Object.keys(userCreates).length > 0) {
    assertSetOk(
      await admin(origin).call("x:Account/set", { create: userCreates }, ADMIN_USING),
      "Benutzer",
    );
  }
};

/** The boss may use the Firmenverwaltung (the role is Kontext's, see server/company). */
const ensureCompanyAdmins = async (origin: string): Promise<void> => {
  const management = createManagement(
    createRequest(origin, `${STALWART_ADMIN.user}:${STALWART_ADMIN.password}`),
  );
  const roles = await management.loadRoles();
  const accounts = await management.listAccounts();
  const patches = Object.fromEntries(
    users
      .filter((user) => user.companyAdmin)
      .flatMap((user) => {
        const account = accounts.find((a) => a.name === user.name);
        return account ? [[account.id, { roles: rolesValue(true, roles) }]] : [];
      }),
  );
  const result = await management.updateAccounts(patches);
  if (!result.ok) throw new Error(`Firmenverwaltung: ${result.error}`);
};

/** Colleagues see each other's free and busy times, as the Firmenverwaltung sets it up. */
const ensureAvailability = async (origin: string): Promise<void> => {
  const request = createRequest(origin, `${STALWART_ADMIN.user}:${STALWART_ADMIN.password}`);
  const accounts = await createManagement(request).listAccounts();
  const ids = users.flatMap((user) => accounts.find((a) => a.name === user.name)?.id ?? []);
  const result = await createCalendars(request).showEveryone(ids);
  if (!result.ok) throw new Error(`Verfügbarkeit: ${result.error}`);
};

/** Mailbox owner ("jonas", "info", …) → JMAP account id, as seen by a user with access. */
const accountIdOf = async (client: JmapClient, owner: string): Promise<string> => {
  const session = await client.getSession();
  const entry = Object.entries(session.accounts).find(
    ([, account]) => account.name === `${owner}@${DEV_DOMAIN}`,
  );
  if (!entry) throw new Error(`Kein Zugriff auf ${owner}@${DEV_DOMAIN}`);
  return entry[0];
};

/** A user who can open the owner's mailbox: the owner, or for groups their first member. */
const clientFor = (origin: string, owner: string): JmapClient => {
  if (users.some((user) => user.name === owner)) return userClient(origin, owner);
  const member = users.find((user) => user.groups.includes(owner));
  if (!member) throw new Error(`Niemand ist Mitglied von ${owner}`);
  return userClient(origin, member.name);
};

type Mailbox = { id: string; name: string; role: string | null; parentId: string | null };

const ROLE_BY_FOLDER: Record<string, string> = { Posteingang: "inbox", Archiv: "archive" };

/**
 * Die Id des Ordners `path` in `mailboxes`, sonst neu angelegt (`created`: die Liste ist dann neu
 * zu laden, bevor der nächste Ordner gesucht wird).
 */
const ensureFolder = async (
  client: JmapClient,
  accountId: string,
  paths: Map<string, string>,
  mailboxes: Mailbox[],
  path: string,
): Promise<{ id: string; created: boolean }> => {
  const parts = path.split("/");
  const name = parts.at(-1)!;
  const parentId = parts.length > 1 ? (paths.get(parts.slice(0, -1).join("/")) ?? null) : null;
  const role = ROLE_BY_FOLDER[path];
  const found = mailboxes.find(
    (m) => (role && m.role === role) || (m.name === name && m.parentId === parentId),
  );
  if (found) return { id: found.id, created: false };
  const result = await client.call<{ created: Record<string, { id: string }> }>("Mailbox/set", {
    accountId,
    create: { m: { name, parentId, ...(role ? { role } : {}) } },
  });
  assertSetOk(result, `Ordner ${path}`);
  return { id: result.created.m!.id, created: true };
};

const ensureFolders = async (origin: string, owner: string): Promise<Map<string, string>> => {
  const client = clientFor(origin, owner);
  const accountId = await accountIdOf(client, owner);
  const load = async () =>
    (
      await client.call<{ list: Mailbox[] }>("Mailbox/get", {
        accountId,
        properties: ["name", "role", "parentId"],
      })
    ).list;

  const mailboxes = await load();
  const paths = new Map<string, string>();
  for (const mailbox of mailboxes)
    if (mailbox.role === "inbox") paths.set("Posteingang", mailbox.id);

  // Nacheinander, denn ein Unterordner braucht die Id seines Elternordners aus `paths`; die
  // Rekursion ist so tief, wie die Testdaten Ordner haben.
  const wanted = folders[owner] ?? [];
  const ensureFrom = async (index: number, current: Mailbox[]): Promise<void> => {
    const path = wanted[index];
    if (path === undefined) return;
    const { id, created } = await ensureFolder(client, accountId, paths, current, path);
    paths.set(path, id);
    return ensureFrom(index + 1, created ? await load() : current);
  };
  await ensureFrom(0, mailboxes);
  return paths;
};

/** Message-IDs already in a mailbox account, so a mail is imported only once. */
const knownMessageIds = async (client: JmapClient, accountId: string): Promise<Set<string>> => {
  const [, get] = await client.request([
    ["Email/query", { accountId, limit: 1000 }, "q"],
    [
      "Email/get",
      {
        accountId,
        "#ids": { resultOf: "q", name: "Email/query", path: "/ids" },
        properties: ["messageId"],
      },
      "g",
    ],
  ]);
  const list = (get![1].list ?? []) as { messageId: string[] | null }[];
  return new Set(list.flatMap((email) => email.messageId ?? []));
};

const importMail = async (
  origin: string,
  mail: SeedMail,
  folderIds: Map<string, string>,
  known: Set<string>,
): Promise<boolean> => {
  if (known.has(mail.id)) return false;
  const client = clientFor(origin, mail.owner);
  const accountId = await accountIdOf(client, mail.owner);

  const date = new Date(Date.now() - mail.hoursAgo * 3_600_000);
  const raw = buildMessage({
    trace: mail.fromOutside ? arrivalTrace(mail.from[1], DEV_DOMAIN, date) : undefined,
    messageId: mail.id,
    inReplyTo: mail.inReplyTo,
    from: mail.from,
    to: mail.to,
    cc: mail.cc,
    subject: mail.subject,
    date,
    text: mail.body,
    html: mail.html,
    attachment: mail.attachment,
  });
  const { blobId } = await client.upload(accountId, raw, "message/rfc822");
  const mailboxId = folderIds.get(mail.folder);
  if (!mailboxId) throw new Error(`Ordner ${mail.folder} fehlt bei ${mail.owner}`);
  const keywords = {
    ...(mail.seen ? { $seen: true } : {}),
    ...(mail.flagged ? { $flagged: true } : {}),
    ...Object.fromEntries((mail.categories ?? []).map((keyword) => [keyword, true])),
  };
  const result = await client.call("Email/import", {
    accountId,
    emails: {
      e: { blobId, mailboxIds: { [mailboxId]: true }, keywords, receivedAt: date.toISOString() },
    },
  });
  assertSetOk(result, `Mail ${mail.subject}`);
  return true;
};

const defaultCollectionId = async (
  client: JmapClient,
  accountId: string,
  type: "AddressBook" | "Calendar",
) => {
  const { list } = await client.call<{ list: { id: string; isDefault: boolean }[] }>(
    `${type}/get`,
    { accountId },
  );
  const found = list.find((item) => item.isDefault) ?? list[0];
  if (!found) throw new Error(`Kein ${type} für ${accountId}`);
  return found.id;
};

/**
 * Ruft `step` für ein Element nach dem anderen auf (Stalwart bekommt eine Anfrage nach der
 * anderen) und zählt die Ergebnisse zusammen; das lokale Array sammelt nur die Zwischenstände.
 */
const sumInSequence = async <T>(
  items: Iterable<T>,
  step: (item: T) => Promise<number>,
): Promise<number> => {
  const counts: number[] = [];
  for (const item of items) counts.push(await step(item));
  return counts.reduce((sum, count) => sum + count, 0);
};

const ensureContacts = (origin: string): Promise<number> =>
  sumInSequence(new Set(contacts.map((c) => c.owner)), async (owner) => {
    const client = clientFor(origin, owner);
    const accountId = await accountIdOf(client, owner);
    const addressBookId = await defaultCollectionId(client, accountId, "AddressBook");
    const { list } = await client.call<{ list: { uid: string }[] }>("ContactCard/get", {
      accountId,
      properties: ["uid"],
    });
    const known = new Set(list.map((card) => card.uid));
    const create: Record<string, Record<string, unknown>> = Object.fromEntries([
      ...contacts
        .filter((c) => c.owner === owner && !known.has(c.uid))
        .map((c) => [c.uid, contactCard(c, addressBookId)]),
      ...contactGroups
        .filter((g) => g.owner === owner && !known.has(g.uid))
        .map((g) => [g.uid, groupCard(g, addressBookId)]),
    ]);
    if (Object.keys(create).length === 0) return 0;
    assertSetOk(await client.call("ContactCard/set", { accountId, create }), "Kontakte");
    return Object.keys(create).length;
  });

/**
 * In the screenshot runs (SCREENSHOT_LANG) no mail goes to customers: Stalwart writes to them
 * despite `expectReply: false`, their .test domains bounce, and "Failed to deliver message" would
 * be in the inbox of the pictures. So the event is created, and the colleagues invited, without
 * them; they are added afterwards without scheduling messages.
 */
const createEvents = async (
  client: JmapClient,
  accountId: string,
  calendarId: string,
  list: SeedEvent[],
) => {
  const quiet = Boolean(process.env.SCREENSHOT_LANG);
  const colleagues = (e: SeedEvent) => ({
    ...e,
    attendees: e.attendees?.filter((address) => address.endsWith(`@${DEV_DOMAIN}`)),
  });
  const create = Object.fromEntries(
    list.map((e) => [e.uid, calendarEvent(quiet ? colleagues(e) : e, calendarId)]),
  );
  const made = await client.call<{ created?: Record<string, { id: string }> }>(
    "CalendarEvent/set",
    { accountId, create, sendSchedulingMessages: true },
  );
  assertSetOk(made, "Termine");
  if (!quiet) return;
  const update = Object.fromEntries(
    list
      .filter((e) => e.attendees?.some((address) => !address.endsWith(`@${DEV_DOMAIN}`)))
      .map((e) => {
        const { organizerCalendarAddress, participants } = calendarEvent(e, calendarId);
        return [made.created![e.uid]!.id, { organizerCalendarAddress, participants }];
      }),
  );
  assertSetOk(await client.call("CalendarEvent/set", { accountId, update }), "Kunden in Terminen");
};

const ensureEvents = (origin: string): Promise<number> =>
  sumInSequence(new Set(events.map((e) => e.owner)), async (owner) => {
    const client = clientFor(origin, owner);
    const accountId = await accountIdOf(client, owner);
    const calendarId = await defaultCollectionId(client, accountId, "Calendar");
    const { list } = await client.call<{ list: { uid: string }[] }>("CalendarEvent/get", {
      accountId,
      properties: ["uid"],
    });
    const known = new Set(list.map((event) => event.uid));
    const missing = events.filter((e) => e.owner === owner && !known.has(e.uid));
    if (missing.length === 0) return 0;
    await createEvents(client, accountId, calendarId, missing);
    return missing.length;
  });

/** Seeds the server at `serverOrigin`; returns a one-line summary. */
export const seed = async (serverOrigin: string): Promise<string> => {
  const domainId = await ensureDomain(serverOrigin);
  await ensureAccounts(serverOrigin, domainId);
  await ensureCompanyAdmins(serverOrigin);

  const folderIds = new Map<string, Map<string, string>>();
  for (const owner of new Set([...Object.keys(folders), ...mails.map((m) => m.owner)])) {
    folderIds.set(owner, await ensureFolders(serverOrigin, owner));
  }

  const imported = await sumInSequence(new Set(mails.map((m) => m.owner)), async (owner) => {
    const client = clientFor(serverOrigin, owner);
    const known = await knownMessageIds(client, await accountIdOf(client, owner));
    return sumInSequence(
      mails.filter((m) => m.owner === owner),
      async (mail) =>
        (await importMail(serverOrigin, mail, folderIds.get(owner)!, known)) ? 1 : 0,
    );
  });
  const createdContacts = await ensureContacts(serverOrigin);
  const createdEvents = await ensureEvents(serverOrigin);
  await ensureAvailability(serverOrigin);

  return `Testdaten bereit: ${users.length} Benutzer, ${groups.length} gemeinsame Postfächer, ${imported} neue Mails, ${createdContacts} neue Kontakte, ${createdEvents} neue Termine.`;
};

if (import.meta.main) {
  const { values: args } = parseArgs({ options: { http: { type: "string", default: "18080" } } });
  console.log(await seed(`http://127.0.0.1:${args.http}`));
  console.log(`Anmelden als jonas@${DEV_DOMAIN} / ${DEV_PASSWORD}`);
}
