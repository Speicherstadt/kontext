/**
 * Links für Externe in der Demo (`x:CalendarLink` wie Stalwart 1.4.0, src/jmap/calendar-links.ts):
 * anlegen, neue Adresse, löschen. Die Adressen führen nirgendwohin, `.test` gibt es nicht.
 */
import { DEV_DOMAIN } from "../../dev/config";
import { type Args, changed, getList, type Result, state } from "./methods";
import { newId, type Store } from "./store";

const secretUrl = (id: string) =>
  `https://kontext.${DEV_DOMAIN}/calfeed/${id}-${crypto.randomUUID().replaceAll("-", "")}.ics`;

const linksOf = (store: Store, args: Args) =>
  [...store.calendarLinks.values()].filter((link) => link.accountId === args.accountId);

export const calendarLinkGet = (store: Store, args: Args): Result => ({
  accountId: args.accountId,
  state: state(store),
  ...getList(linksOf(store, args), args, (link) => link),
});

export const calendarLinkSet = (store: Store, args: Args): Result => {
  const accountId = String(args.accountId);
  const wanted = Object.entries((args.create ?? {}) as Record<string, Args>);
  const known = ([, link]: [string, Args]) =>
    store.calendars.get(String(link.calendarId))?.accountId === accountId;
  const created = wanted.filter(known).map(([key, link]) => {
    const id = newId(store, "link");
    const stored = {
      lastUsedAt: null,
      expiresAt: null,
      ...link,
      id,
      accountId,
      createdAt: new Date().toISOString(),
      url: secretUrl(id),
    };
    store.calendarLinks.set(id, stored);
    return [key, stored];
  });
  const notCreated = wanted
    .filter((entry) => !known(entry))
    .map(([key]) => [key, { type: "invalidProperties", properties: ["calendarId"] }]);
  const own = new Map(linksOf(store, args).map((link) => [link.id, link]));
  // Die App ändert nur die Adresse (`regenerate`).
  const updated = Object.keys(args.update ?? {}).flatMap((id) => own.get(id) ?? []);
  for (const link of updated)
    store.calendarLinks.set(link.id, { ...link, url: secretUrl(link.id) });
  const destroyed = ((args.destroy ?? []) as string[]).filter((id) => own.has(id));
  for (const id of destroyed) store.calendarLinks.delete(id);
  changed(store);
  return {
    accountId,
    newState: state(store),
    created: Object.fromEntries(created),
    notCreated: Object.fromEntries(notCreated),
    updated: Object.fromEntries(updated.map(({ id }) => [id, null])),
    destroyed,
  };
};
