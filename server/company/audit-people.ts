/** Was das Protokoll zu Personen, gemeinsamen Postfächern, Räumen und Umzügen sagt, je Route. */
import type { AuditDetail } from "./audit-actions";
import {
  type Describe,
  detail,
  type Facts,
  nameOf,
  namesOf,
  onAccount,
  orUnchanged,
  partiesOf,
  partyOf,
  renewed,
  setting,
  sizeOf,
  strings,
} from "./audit-facts";
import type { Loaded } from "./context";

const lower = (texts: string[]) => texts.map((address) => address.toLowerCase());
const without = (list: string[], others: string[]) => list.filter((one) => !others.includes(one));

/** Weitere Adressen: nur die neuen und die entfernten. */
const aliasDetails = (before: string[], after: unknown): (AuditDetail | null)[] => {
  if (!Array.isArray(after)) return [];
  const [old, next] = [lower(before), lower(strings(after))];
  return [detail("aliasesAdded", without(next, old)), detail("aliasesRemoved", without(old, next))];
};

const changedText = (before: string, after: unknown) =>
  typeof after === "string" && after.trim() !== before ? after : null;

/** Eine Änderung nennt nur, was anders ist als vorher: Der Dialog schickt immer alle Felder. */
const changePerson: Describe = ({ loaded, id, body }) => {
  const before = loaded.company.employees.find((employee) => employee.id === id);
  if (!before) return null;
  const joined = Array.isArray(body.mailboxIds)
    ? partiesOf(loaded, without(strings(body.mailboxIds), before.mailboxIds))
    : [];
  const left = Array.isArray(body.mailboxIds)
    ? partiesOf(loaded, without(before.mailboxIds, strings(body.mailboxIds)))
    : [];
  const switched = typeof body.active === "boolean" && body.active !== before.active;
  const details = [
    detail("name", changedText(before.fullName, body.fullName)),
    body.admin === before.admin ? null : detail("admin", body.admin),
    ...aliasDetails(before.aliases, body.aliases),
    detail("mailboxesAdded", namesOf(joined)),
    detail("mailboxesRemoved", namesOf(left)),
  ];
  return {
    action: switched ? (body.active ? "access.unlock" : "access.lock") : "people.change",
    targets: [partyOf(loaded, id), ...joined, ...left],
    details: switched ? details : orUnchanged(details),
  };
};

type Access = { memberIds: string[]; readerIds: string[] };

/** Wer nach der Änderung mehr oder weniger darf, je Stufe; wer gleich bleibt, fehlt. */
const accessChange = (loaded: Loaded, before: Access, body: Facts["body"]) => {
  const memberIds = Array.isArray(body.memberIds) ? strings(body.memberIds) : before.memberIds;
  const readerIds = Array.isArray(body.readerIds) ? strings(body.readerIds) : before.readerIds;
  const levelOf = (access: Access, id: string) =>
    access.memberIds.includes(id) ? "full" : access.readerIds.includes(id) ? "read" : "none";
  const touched = new Set([...before.memberIds, ...before.readerIds, ...memberIds, ...readerIds]);
  const now = { memberIds, readerIds };
  const changed = [...touched].filter((id) => levelOf(before, id) !== levelOf(now, id));
  const at = (level: string) =>
    namesOf(
      partiesOf(
        loaded,
        changed.filter((id) => levelOf(now, id) === level),
      ),
    );
  return {
    people: partiesOf(loaded, changed),
    details: [
      detail("accessFull", at("full")),
      detail("accessRead", at("read")),
      detail("accessNone", at("none")),
    ],
  };
};

const createMailbox: Describe = ({ loaded, body, about }) => {
  const access = accessChange(loaded, { memberIds: [], readerIds: [] }, body);
  return {
    action: "mailboxes.create",
    targets: [about.account, ...access.people],
    details: access.details,
  };
};

const changeMailbox: Describe = ({ loaded, id, body, about }) => {
  const before = loaded.company.mailboxes.find((mailbox) => mailbox.id === id);
  if (!before) return null;
  const access = accessChange(loaded, before, body);
  return {
    action: "mailboxes.change",
    targets: [partyOf(loaded, id), ...access.people],
    details: orUnchanged([
      detail("name", changedText(before.description, body.description)),
      ...aliasDetails(before.aliases, body.aliases),
      ...access.details,
      detail("sentCopy", about.sentCopy),
      detail("openDeadline", about.openDeadline),
    ]),
  };
};

const offboard: Describe = ({ loaded, id, body }) => {
  const [heir, forward] = [partyOf(loaded, body.handoverTo), partyOf(loaded, body.forwardTo)];
  return {
    action: "people.offboard",
    targets: [partyOf(loaded, id), heir, forward],
    details: [
      detail("handover", nameOf(heir)),
      detail("forward", nameOf(forward)),
      detail("reply", Boolean(body.reply)),
    ],
  };
};

const resource =
  (action: "resources.create" | "resources.change" | "resources.delete"): Describe =>
  ({ loaded, id, body, about }) => {
    const account = loaded.accounts.find((candidate) => candidate.id === id);
    const known = account && {
      id,
      name: account.description ?? "",
      email: account.emailAddress ?? "",
    };
    const managers = partiesOf(loaded, body.delegateIds);
    return {
      action,
      targets: [about.account ?? known, ...managers],
      details: [detail("managers", namesOf(managers))],
    };
  };

const rules = ({ body }: Facts) => [detail("count", sizeOf(body.rules))];
const rulesApplied = ({ answer }: Facts) => [detail("count", answer.changed)];

/** Die Datei selbst heißt oft wie eine Person; ihre Art genügt. */
const SOURCES: Record<string, string> = {
  pst: "Outlook (PST)",
  vcf: "vCard",
  ics: "iCalendar",
};
const fileSource = ({ body }: Facts) => [
  detail("source", SOURCES[strings([body.fileName])[0]?.toLowerCase().split(".").at(-1) ?? ""]),
];

export const PEOPLE: Record<string, Describe> = {
  "POST /employees": ({ loaded, body, about }) => {
    const mailboxes = partiesOf(loaded, body.mailboxIds);
    return {
      action: "people.create",
      targets: [about.account, ...mailboxes],
      details: [
        body.admin ? detail("admin", true) : null,
        detail("mailboxesAdded", namesOf(mailboxes)),
      ],
    };
  },
  "POST /employees/availability": setting("people.availability", ({ answer }) => [
    detail("count", answer.calendars),
  ]),
  "PATCH /employees/:id": changePerson,
  "POST /employees/:id/password": onAccount("access.password"),
  "DELETE /employees/:id/two-factor": onAccount("access.twoFactor"),
  "PUT /employees/:id/vacation": onAccount("people.vacation", ({ body }) => [
    detail("enabled", body.isEnabled),
  ]),
  "POST /employees/:id/offboarding": offboard,
  "DELETE /employees/:id": onAccount("people.delete"),
  "PUT /employees/:id/rules": onAccount("people.rules", rules),
  "POST /employees/:id/rules/apply": onAccount("people.rulesApplied", rulesApplied),
  "POST /deleted-accounts/:id/restore": (facts) =>
    onAccount(facts.about.mailbox ? "mailboxes.restore" : "people.restore")(facts),

  "POST /mailboxes": createMailbox,
  "PATCH /mailboxes/:id": changeMailbox,
  "PUT /mailboxes/:id/rules": onAccount("mailboxes.rules", rules),
  "POST /mailboxes/:id/rules/apply": onAccount("mailboxes.rulesApplied", rulesApplied),

  "POST /resources": resource("resources.create"),
  "PUT /resources/:id": resource("resources.change"),
  "DELETE /resources/:id": resource("resources.delete"),

  "POST /archive/accounts/:id/restore": onAccount("data.itemsRestore", ({ body }) => [
    detail("count", sizeOf(body.ids)),
  ]),
  "POST /archive/accounts/:id/destroy": onAccount("data.itemsDestroy", ({ body }) => [
    detail("count", sizeOf(body.ids)),
  ]),

  "POST /migrations": (facts) => ({
    action: "migration.file",
    targets: [partyOf(facts.loaded, facts.body.accountId)],
    details: fileSource(facts),
  }),
  "POST /migrations/:id/retry": onAccount("migration.fileRetry"),
  "POST /syncs": ({ loaded, body }) => ({
    action: "migration.sync",
    targets: [partyOf(loaded, body.accountId)],
    details: [detail("provider", body.provider), detail("source", body.login)],
  }),
  "POST /syncs/:id/run": onAccount("migration.syncRun"),
  "PUT /syncs/:id/password": onAccount("migration.syncPassword"),
  "POST /syncs/:id/finish": onAccount("migration.syncFinish"),
  "PUT /syncs/m365": setting("migration.m365", ({ body }) => [renewed(body.clientSecret)]),
};
